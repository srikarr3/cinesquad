"""CineSquad Medallion Lakehouse Pipeline (Bronze -> Silver -> Gold in DuckDB + Parquet).

Usage:
    python pipeline/run_medallion.py --mode demo
    python pipeline/run_medallion.py --mode real
"""

from __future__ import annotations

import argparse
from collections import defaultdict
import csv
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import shutil
import zipfile

import duckdb

try:
    from pipeline.enrich_imdb import CatalogMatcher, normalize_title, safe_int, safe_rating
except ModuleNotFoundError:
    from enrich_imdb import CatalogMatcher, normalize_title, safe_int, safe_rating

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
SILVER_DIR = DATA_DIR / "silver"
GOLD_DIR = DATA_DIR / "gold"
WEB_DATA_DIR = ROOT / "web" / "public" / "data"

USER_META_DEFAULTS = {
    "arjun": {"display_name": "Arjun", "avatar": "🎞️", "color": "#f43f5e", "bio": "35mm purist, Sci-Fi & Neo-Noir snob. Watches first, judges harshly."},
    "maya": {"display_name": "Maya", "avatar": "🌙", "color": "#8b5cf6", "bio": "World cinema explorer & comfort rewatcher. Trust her crying-movie picks."},
    "kabir": {"display_name": "Kabir", "avatar": "🍿", "color": "#f59e0b", "bio": "IMAX hypebeast. If the sound design shakes the floor, it gets 5 stars."},
    "zoya": {"display_name": "Zoya", "avatar": "🕯️", "color": "#10b981", "bio": "Midnight A24 & psychological horror regular. Has 400 unwatched films."},
}

PALETTE = ["#f43f5e", "#8b5cf6", "#f59e0b", "#10b981", "#0ea5e9", "#ec4899"]
AVATARS = ["🎬", "🍿", "🎞️", "🌙", "🕯️", "📽️"]


def unpack_real_zips(real_dir: Path) -> None:
    zips_dir = real_dir / "zips"
    users_dir = real_dir / "users"
    if not zips_dir.exists():
        return
    users_dir.mkdir(parents=True, exist_ok=True)
    for zpath in zips_dir.glob("*.zip"):
        target = users_dir / zpath.stem.lower()
        target.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(zpath, "r") as zf:
            for member in zf.namelist():
                base = Path(member).name
                if base in {"diary.csv", "ratings.csv", "watched.csv", "watchlist.csv", "reviews.csv"}:
                    with zf.open(member) as src, (target / base).open("wb") as dst:
                        shutil.copyfileobj(src, dst)


def load_bronze_users(bronze_dir: Path, matcher: CatalogMatcher) -> tuple[list[dict], list[dict], list[dict]]:
    users_dir = bronze_dir / "users"
    if not users_dir.exists():
        raise FileNotFoundError(f"Missing Bronze users directory: {users_dir}")

    profiles: list[dict] = []
    watch_rows: list[dict] = []
    watchlist_rows: list[dict] = []

    def canonical_movie_key(title: str, year: int) -> tuple[str, str, int]:
        matched = matcher.match(title, year)
        if matched:
            return matched["movie_key"], matched["title"], int(matched["year"])
        return f"{normalize_title(title)}__{year}", title, year

    def clean_date(raw: object) -> str:
        s = str(raw or "").strip()
        if len(s) >= 10 and s[4] == "-" and s[7] == "-":
            return s[:10]
        return "2026-01-01"

    for idx, udir in enumerate(sorted(p for p in users_dir.iterdir() if p.is_dir())):
        uid = udir.name.lower()
        meta = USER_META_DEFAULTS.get(uid, {
            "display_name": uid.capitalize(),
            "avatar": AVATARS[idx % len(AVATARS)],
            "color": PALETTE[idx % len(PALETTE)],
            "bio": "Letterboxd Squad Member",
        })
        profiles.append({"user_id": uid, **meta})

        # Index reviews and ratings by normalized (title, year)
        reviews_by_key: dict[tuple[str, int], dict] = {}
        reviews_csv = udir / "reviews.csv"
        if reviews_csv.exists():
            with reviews_csv.open("r", encoding="utf-8-sig", newline="") as f:
                for row in csv.DictReader(f):
                    title = (row.get("Name") or "").strip()
                    year = safe_int(row.get("Year"))
                    if not title or not year:
                        continue
                    mk, c_title, c_year = canonical_movie_key(title, year)
                    rev = (row.get("Review") or "").strip()
                    reviews_by_key[(normalize_title(c_title), c_year)] = {
                        "movie_key": mk,
                        "title": c_title,
                        "year": c_year,
                        "review": rev,
                        "rating": safe_rating(row.get("Rating")),
                        "watched_date": clean_date(row.get("Watched Date") or row.get("Date")),
                        "rewatch": (row.get("Rewatch") or "").strip().lower() == "yes",
                        "tags": (row.get("Tags") or "").strip(),
                        "uri": (row.get("Letterboxd URI") or "").strip(),
                    }

        ratings_by_key: dict[tuple[str, int], dict] = {}
        ratings_csv = udir / "ratings.csv"
        if ratings_csv.exists():
            with ratings_csv.open("r", encoding="utf-8-sig", newline="") as f:
                for row in csv.DictReader(f):
                    title = (row.get("Name") or "").strip()
                    year = safe_int(row.get("Year"))
                    r_val = safe_rating(row.get("Rating"))
                    if not title or not year:
                        continue
                    mk, c_title, c_year = canonical_movie_key(title, year)
                    ratings_by_key[(normalize_title(c_title), c_year)] = {
                        "movie_key": mk,
                        "title": c_title,
                        "year": c_year,
                        "rating": r_val,
                        "date": clean_date(row.get("Date")),
                        "uri": (row.get("Letterboxd URI") or "").strip(),
                    }

        # Merge diary.csv + reviews.csv + ratings.csv + watched.csv so batch reviewers never lose entries
        user_entries: dict[tuple[str, str], dict] = {}

        def upsert_entry(mk: str, c_title: str, c_year: int, wdate: str, rating: float | None, rewatch: bool, tags: str, review: str, uri: str) -> None:
            dedup = (mk, wdate)
            existing = user_entries.get(dedup)
            if existing:
                if rating is not None and existing["rating"] is None:
                    existing["rating"] = rating
                if review and not existing["review_text"]:
                    existing["review_text"] = review
                if rewatch:
                    existing["rewatch"] = True
                if tags and not existing["tags"]:
                    existing["tags"] = tags
                return
            user_entries[dedup] = {
                "user_id": uid,
                "title": c_title,
                "year": c_year,
                "movie_key": mk,
                "watched_date": wdate,
                "rating": rating,
                "rewatch": rewatch,
                "tags": tags,
                "review_text": review,
                "letterboxd_uri": uri,
            }

        diary_csv = udir / "diary.csv"
        seen_movie_keys: set[str] = set()
        if diary_csv.exists():
            with diary_csv.open("r", encoding="utf-8-sig", newline="") as f:
                for row in csv.DictReader(f):
                    title = (row.get("Name") or "").strip()
                    year = safe_int(row.get("Year"))
                    if not title or not year:
                        continue
                    mk, c_title, c_year = canonical_movie_key(title, year)
                    wdate = clean_date(row.get("Watched Date") or row.get("Date"))
                    k2 = (normalize_title(c_title), c_year)
                    rating = safe_rating(row.get("Rating")) or ratings_by_key.get(k2, {}).get("rating")
                    review = reviews_by_key.get(k2, {}).get("review", "")
                    rewatch = (row.get("Rewatch") or "").strip().lower() == "yes"
                    tags = (row.get("Tags") or "").strip()
                    seen_movie_keys.add(mk)
                    upsert_entry(mk, c_title, c_year, wdate, rating, rewatch, tags, review, (row.get("Letterboxd URI") or "").strip())

        # Include reviews.csv entries not logged in diary.csv
        for k2, r_info in reviews_by_key.items():
            if r_info["movie_key"] not in seen_movie_keys:
                seen_movie_keys.add(r_info["movie_key"])
                rating = r_info["rating"] or ratings_by_key.get(k2, {}).get("rating")
                upsert_entry(r_info["movie_key"], r_info["title"], r_info["year"], r_info["watched_date"], rating, r_info["rewatch"], r_info["tags"], r_info["review"], r_info["uri"])

        # Include ratings.csv entries not yet recorded
        for k2, rat_info in ratings_by_key.items():
            if rat_info["movie_key"] not in seen_movie_keys:
                seen_movie_keys.add(rat_info["movie_key"])
                upsert_entry(rat_info["movie_key"], rat_info["title"], rat_info["year"], rat_info["date"], rat_info["rating"], False, "", "", rat_info["uri"])

        # Include watched.csv entries not yet recorded (unrated watches)
        watched_csv = udir / "watched.csv"
        if watched_csv.exists():
            with watched_csv.open("r", encoding="utf-8-sig", newline="") as f:
                for row in csv.DictReader(f):
                    title = (row.get("Name") or "").strip()
                    year = safe_int(row.get("Year"))
                    if not title or not year:
                        continue
                    mk, c_title, c_year = canonical_movie_key(title, year)
                    if mk not in seen_movie_keys:
                        seen_movie_keys.add(mk)
                        upsert_entry(mk, c_title, c_year, clean_date(row.get("Date")), None, False, "", "", (row.get("Letterboxd URI") or "").strip())

        watch_rows.extend(user_entries.values())

        # Read watchlist.csv
        wl_csv = udir / "watchlist.csv"
        if wl_csv.exists():
            with wl_csv.open("r", encoding="utf-8-sig", newline="") as f:
                for row in csv.DictReader(f):
                    title = (row.get("Name") or "").strip()
                    year = safe_int(row.get("Year"))
                    if not title or not year:
                        continue
                    mk, c_title, c_year = canonical_movie_key(title, year)
                    watchlist_rows.append({
                        "user_id": uid,
                        "title": c_title,
                        "year": c_year,
                        "movie_key": mk,
                        "added_date": clean_date(row.get("Date")),
                    })

    return profiles, watch_rows, watchlist_rows


def load_movie_catalog(bronze_dir: Path) -> list[dict]:
    catalog_csv = bronze_dir / "movies_catalog.csv"
    if not catalog_csv.exists():
        catalog_csv = DATA_DIR / "bronze" / "demo" / "movies_catalog.csv"
    movies: list[dict] = []
    if catalog_csv.exists():
        with catalog_csv.open("r", encoding="utf-8-sig", newline="") as f:
            for row in csv.DictReader(f):
                year = safe_int(row.get("Year"))
                if not year:
                    continue
                genres = (row.get("Genres") or "Drama").strip()
                title = row["Title"].strip()
                movies.append({
                    "movie_key": f"{normalize_title(title)}__{year}",
                    "title": title,
                    "year": year,
                    "decade": f"{(year // 10) * 10}s",
                    "director": (row.get("Director") or "Independent / Unknown").strip(),
                    "genres": genres,
                    "primary_genre": genres.split(",")[0].strip(),
                    "country": (row.get("Country") or "International").strip(),
                    "runtime_min": safe_int(row.get("RuntimeMin")) or 115,
                    "global_rating": safe_rating(row.get("GlobalRating")) or 3.8,
                    "letterboxd_rating": float(row.get("LetterboxdRating") or row.get("GlobalRating") or 3.9),
                    "tagline": (row.get("Tagline") or "Logged by the squad.").strip(),
                    "accent_hex": (row.get("AccentHex") or "#D9541E").strip(),
                })
    return movies


def run_pipeline(mode: str) -> None:
    bronze_dir = DATA_DIR / "bronze" / mode
    if mode == "real":
        unpack_real_zips(bronze_dir)

    catalog_rows = load_movie_catalog(bronze_dir)
    matcher = CatalogMatcher(catalog_rows)
    profiles, watch_rows, watchlist_rows = load_bronze_users(bronze_dir, matcher)

    SILVER_DIR.mkdir(parents=True, exist_ok=True)
    GOLD_DIR.mkdir(parents=True, exist_ok=True)
    WEB_DATA_DIR.mkdir(parents=True, exist_ok=True)

    con = duckdb.connect(database=":memory:")

    # Register Python tables in DuckDB via temporary JSON/CSV or direct relation creation
    def load_dicts(table_name: str, rows: list[dict], schema_sql: str | None = None) -> None:
        if not rows:
            assert schema_sql is not None
            con.execute(f"CREATE OR REPLACE TABLE {table_name} ({schema_sql})")
            return
        tmp = DATA_DIR / f"_tmp_{table_name}.json"
        tmp.write_text(json.dumps(rows), encoding="utf-8")
        con.execute(f"CREATE OR REPLACE TABLE {table_name} AS SELECT * FROM read_json_auto('{tmp.as_posix()}')")
        tmp.unlink()

    load_dicts("bronze_users", profiles)
    load_dicts("bronze_movies", catalog_rows)
    load_dicts("bronze_watches", watch_rows)
    load_dicts("bronze_watchlist", watchlist_rows, "user_id VARCHAR, title VARCHAR, year INTEGER, movie_key VARCHAR, added_date VARCHAR")

    # ---------------- SILVER LAYER ----------------
    # Build canonical dim_movies (also synthesize fallback metadata for uncataloged real movies)
    con.execute("""
        CREATE OR REPLACE TABLE silver_dim_movies AS
        WITH all_keys AS (
            SELECT DISTINCT movie_key, title, year FROM bronze_watches
            UNION
            SELECT DISTINCT movie_key, title, year FROM bronze_watchlist
            UNION
            SELECT DISTINCT movie_key, title, year FROM bronze_movies
        )
        SELECT
            k.movie_key,
            COALESCE(m.title, k.title) AS title,
            COALESCE(m.year, k.year) AS year,
            COALESCE(m.decade, CAST((k.year // 10) * 10 AS VARCHAR) || 's') AS decade,
            COALESCE(m.director, 'Independent / Unknown') AS director,
            COALESCE(m.genres, 'Drama') AS genres,
            COALESCE(m.primary_genre, 'Drama') AS primary_genre,
            COALESCE(m.country, 'International') AS country,
            COALESCE(m.runtime_min, 115) AS runtime_min,
            COALESCE(m.global_rating, 3.8) AS global_rating,
            COALESCE(m.letterboxd_rating, m.global_rating, 3.9) AS letterboxd_rating,
            COALESCE(m.tagline, 'Logged by the squad.') AS tagline,
            COALESCE(m.accent_hex, '#6366f1') AS accent_hex,
            (m.movie_key IS NOT NULL) AS is_catalog_matched
        FROM all_keys k
        LEFT JOIN bronze_movies m ON k.movie_key = m.movie_key
    """)

    # Build silver_fact_watches with Z-score rating normalization & window lag metrics
    con.execute("""
        CREATE OR REPLACE TABLE silver_fact_watches AS
        WITH user_baselines AS (
            SELECT
                user_id,
                AVG(rating) AS user_mean_rating,
                GREATEST(STDDEV_POP(rating), 0.35) AS user_std_rating
            FROM bronze_watches
            WHERE rating IS NOT NULL
            GROUP BY user_id
        ),
        enriched AS (
            SELECT
                w.user_id,
                w.movie_key,
                m.title,
                m.year,
                m.decade,
                m.director,
                m.genres,
                m.primary_genre,
                m.country,
                m.runtime_min,
                m.global_rating,
                m.letterboxd_rating,
                m.tagline,
                m.accent_hex,
                CAST(w.watched_date AS DATE) AS watched_date,
                strftime(CAST(w.watched_date AS DATE), '%Y-%m') AS watch_month,
                w.rating,
                ROUND((w.rating - b.user_mean_rating) / b.user_std_rating, 3) AS z_score_rating,
                ROUND(w.rating - m.global_rating, 2) AS rating_vs_global,
                w.rewatch,
                w.tags,
                w.review_text,
                w.letterboxd_uri,
                (COUNT(*) OVER (PARTITION BY w.user_id, CAST(w.watched_date AS DATE)) >= 6) AS is_batch_log,
                DATE_DIFF(
                    'day',
                    LAG(CAST(w.watched_date AS DATE)) OVER (PARTITION BY w.user_id ORDER BY CAST(w.watched_date AS DATE)),
                    CAST(w.watched_date AS DATE)
                ) AS days_since_prev_watch
            FROM bronze_watches w
            JOIN silver_dim_movies m ON w.movie_key = m.movie_key
            LEFT JOIN user_baselines b ON w.user_id = b.user_id
        )
        SELECT * FROM enriched
    """)

    con.execute("""
        CREATE OR REPLACE TABLE silver_fact_watchlist AS
        SELECT
            wl.user_id,
            wl.movie_key,
            m.title,
            m.year,
            m.decade,
            m.director,
            m.genres,
            m.primary_genre,
            m.country,
            m.runtime_min,
            m.global_rating,
            m.tagline,
            m.accent_hex,
            CAST(wl.added_date AS DATE) AS added_date
        FROM bronze_watchlist wl
        JOIN silver_dim_movies m ON wl.movie_key = m.movie_key
    """)

    # Write Silver Parquet tables
    con.execute(f"COPY silver_dim_movies TO '{(SILVER_DIR / 'dim_movies.parquet').as_posix()}' (FORMAT PARQUET)")
    con.execute(f"COPY silver_fact_watches TO '{(SILVER_DIR / 'fact_watches.parquet').as_posix()}' (FORMAT PARQUET)")
    con.execute(f"COPY silver_fact_watchlist TO '{(SILVER_DIR / 'fact_watchlist.parquet').as_posix()}' (FORMAT PARQUET)")

    # ---------------- GOLD LAYER ----------------
    # 1. User Stats + Harshness Index + Runtime Sweet Spot + Secret Darling Director
    con.execute("""
        CREATE OR REPLACE TABLE gold_user_stats AS
        WITH base AS (
            SELECT
                u.user_id,
                u.display_name,
                u.avatar,
                u.color,
                u.bio,
                COUNT(*) AS total_watches,
                COUNT(DISTINCT w.movie_key) AS unique_films,
                SUM(CASE WHEN w.rewatch THEN 1 ELSE 0 END) AS rewatch_count,
                ROUND(100.0 * SUM(CASE WHEN w.rewatch THEN 1 ELSE 0 END) / GREATEST(COUNT(*), 1), 1) AS rewatch_pct,
                ROUND(AVG(w.rating), 2) AS avg_rating,
                ROUND(AVG(w.rating_vs_global), 2) AS harshness_index,
                ROUND(STDDEV_POP(w.rating), 2) AS rating_stddev,
                SUM(w.runtime_min) AS total_minutes,
                COUNT(DISTINCT w.country) AS countries_count,
                SUM(CASE WHEN w.rating = 5.0 THEN 1 ELSE 0 END) AS five_star_count,
                SUM(CASE WHEN w.review_text <> '' THEN 1 ELSE 0 END) AS review_count
            FROM bronze_users u
            JOIN silver_fact_watches w ON u.user_id = w.user_id
            GROUP BY u.user_id, u.display_name, u.avatar, u.color, u.bio
        ),
        fav_genre AS (
            SELECT user_id, primary_genre AS favorite_genre
            FROM (
                SELECT
                    user_id,
                    primary_genre,
                    AVG(rating) AS avg_g,
                    COUNT(*) AS cnt,
                    ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY COUNT(*) DESC, AVG(rating) DESC) AS rn
                FROM silver_fact_watches
                GROUP BY user_id, primary_genre
            ) t WHERE rn = 1
        ),
        fav_decade AS (
            SELECT user_id, decade AS favorite_decade
            FROM (
                SELECT
                    user_id,
                    decade,
                    COUNT(*) AS cnt,
                    AVG(rating) AS avg_d,
                    ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY COUNT(*) DESC, AVG(rating) DESC) AS rn
                FROM silver_fact_watches
                GROUP BY user_id, decade
            ) t WHERE rn = 1
        ),
        runtime_sweet AS (
            SELECT user_id, runtime_bucket AS runtime_sweet_spot
            FROM (
                SELECT
                    user_id,
                    CASE
                        WHEN runtime_min < 105 THEN 'Snappy (<105m)'
                        WHEN runtime_min <= 135 THEN 'Sweet Spot (105-135m)'
                        ELSE 'Epic (>135m)'
                    END AS runtime_bucket,
                    AVG(rating) AS avg_r,
                    COUNT(*) AS cnt,
                    ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY AVG(rating) DESC, COUNT(*) DESC) AS rn
                FROM silver_fact_watches
                WHERE rating IS NOT NULL
                GROUP BY user_id, runtime_bucket
            ) t WHERE rn = 1
        ),
        darling_dir AS (
            SELECT user_id, director AS secret_darling_director, ROUND(avg_gap, 2) AS darling_gap
            FROM (
                SELECT
                    user_id,
                    director,
                    AVG(rating_vs_global) AS avg_gap,
                    COUNT(*) AS cnt,
                    ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY AVG(rating_vs_global) DESC, COUNT(*) DESC) AS rn
                FROM silver_fact_watches
                WHERE rating IS NOT NULL
                GROUP BY user_id, director
                HAVING COUNT(*) >= 2
            ) t WHERE rn = 1
        )
        SELECT
            b.*,
            fg.favorite_genre,
            fd.favorite_decade,
            rs.runtime_sweet_spot,
            COALESCE(dd.secret_darling_director, 'Bong Joon-ho') AS secret_darling_director,
            COALESCE(dd.darling_gap, 0.25) AS darling_gap,
            CASE
                WHEN b.harshness_index <= -0.35 THEN 'The Velvet Snob'
                WHEN b.harshness_index >= 0.30 THEN 'The IMAX Hypebeast'
                WHEN b.rewatch_pct >= 20.0 THEN 'The Comfort Rewatcher'
                WHEN b.countries_count >= 9 THEN 'The World Explorer'
                ELSE 'The Midnight Auteur'
            END AS archetype
        FROM base b
        LEFT JOIN fav_genre fg ON b.user_id = fg.user_id
        LEFT JOIN fav_decade fd ON b.user_id = fd.user_id
        LEFT JOIN runtime_sweet rs ON b.user_id = rs.user_id
        LEFT JOIN darling_dir dd ON b.user_id = dd.user_id
        ORDER BY b.total_watches DESC
    """)

    # 2. Influence Graph (Who watches first and triggers others within 1..21 days)
    con.execute("""
        CREATE OR REPLACE TABLE gold_influence_graph AS
        SELECT
            a.user_id AS influencer_id,
            b.user_id AS follower_id,
            COUNT(*) AS influenced_count,
            ROUND(AVG(DATE_DIFF('day', a.watched_date, b.watched_date)), 1) AS avg_lag_days,
            STRING_AGG(a.title, ' · ' ORDER BY a.watched_date) AS sample_titles
        FROM silver_fact_watches a
        JOIN silver_fact_watches b
            ON a.movie_key = b.movie_key
            AND a.user_id <> b.user_id
            AND DATE_DIFF('day', a.watched_date, b.watched_date) BETWEEN 1 AND 21
            AND NOT b.rewatch
            AND NOT a.is_batch_log
            AND NOT b.is_batch_log
        GROUP BY a.user_id, b.user_id
        ORDER BY influenced_count DESC, avg_lag_days ASC
    """)

    # 3. Spicy Disagreements (movies with max rating spread across >=2 friends)
    con.execute("""
        CREATE OR REPLACE TABLE gold_spicy_disagreements AS
        WITH spreads AS (
            SELECT
                movie_key,
                title,
                year,
                director,
                primary_genre,
                accent_hex,
                COUNT(*) AS watcher_count,
                ROUND(MAX(rating) - MIN(rating), 1) AS rating_spread,
                ROUND(AVG(rating), 2) AS squad_avg,
                MAX(global_rating) AS global_rating
            FROM silver_fact_watches
            WHERE rating IS NOT NULL
            GROUP BY movie_key, title, year, director, primary_genre, accent_hex
            HAVING COUNT(*) >= 2 AND (MAX(rating) - MIN(rating)) >= 1.5
        )
        SELECT * FROM spreads
        ORDER BY rating_spread DESC, watcher_count DESC
        LIMIT 12
    """)

    # 4. Monthly Vibe Time-Series
    con.execute("""
        CREATE OR REPLACE TABLE gold_monthly_vibe AS
        SELECT
            watch_month,
            user_id,
            COUNT(*) AS watches,
            ROUND(AVG(rating), 2) AS avg_rating
        FROM silver_fact_watches
        GROUP BY watch_month, user_id
        ORDER BY watch_month, user_id
    """)

    # Export DuckDB Gold tables to Parquet
    con.execute(f"COPY gold_user_stats TO '{(GOLD_DIR / 'user_stats.parquet').as_posix()}' (FORMAT PARQUET)")
    con.execute(f"COPY gold_influence_graph TO '{(GOLD_DIR / 'influence_graph.parquet').as_posix()}' (FORMAT PARQUET)")
    con.execute(f"COPY gold_spicy_disagreements TO '{(GOLD_DIR / 'spicy_disagreements.parquet').as_posix()}' (FORMAT PARQUET)")
    con.execute(f"COPY gold_monthly_vibe TO '{(GOLD_DIR / 'monthly_vibe.parquet').as_posix()}' (FORMAT PARQUET)")

    # Fetch tables to Python for Z-Score Taste Similarity Matrix, Movie Night Compromise & Game Bank
    def fetch_dicts(query: str) -> list[dict]:
        cur = con.execute(query)
        cols = [d[0] for d in cur.description]
        result = []
        for row in cur.fetchall():
            item = {}
            for k, v in zip(cols, row):
                if hasattr(v, "isoformat"):
                    item[k] = v.isoformat()
                else:
                    item[k] = v
            result.append(item)
        return result

    user_stats = fetch_dicts("SELECT * FROM gold_user_stats")
    watches = fetch_dicts("SELECT * FROM silver_fact_watches ORDER BY watched_date DESC")
    watchlist = fetch_dicts("SELECT * FROM silver_fact_watchlist")
    movies = fetch_dicts("SELECT * FROM silver_dim_movies")
    influence_edges = fetch_dicts("SELECT * FROM gold_influence_graph")
    disagreements_raw = fetch_dicts("SELECT * FROM gold_spicy_disagreements")
    monthly_vibe = fetch_dicts("SELECT * FROM gold_monthly_vibe")

    # Attach member reactions to spicy disagreements
    watches_by_movie: dict[str, list[dict]] = defaultdict(list)
    for w in watches:
        watches_by_movie[w["movie_key"]].append(w)

    spicy_disagreements = []
    for d in disagreements_raw:
        takes = sorted(watches_by_movie[d["movie_key"]], key=lambda x: x["rating"] or 0, reverse=True)
        d["takes"] = [
            {
                "user_id": t["user_id"],
                "rating": t["rating"],
                "review_text": t["review_text"],
                "watched_date": t["watched_date"],
            }
            for t in takes
        ]
        spicy_disagreements.append(d)

    # 5. Pairwise Z-Score Taste Similarity Matrix
    user_ids = [u["user_id"] for u in user_stats]
    z_by_user: dict[str, dict[str, float]] = defaultdict(dict)
    raw_by_user: dict[str, dict[str, float]] = defaultdict(dict)
    title_by_key = {m["movie_key"]: m["title"] for m in movies}

    for w in watches:
        if w["z_score_rating"] is not None:
            z_by_user[w["user_id"]][w["movie_key"]] = float(w["z_score_rating"])
            raw_by_user[w["user_id"]][w["movie_key"]] = float(w["rating"])

    taste_pairs = []
    for i in range(len(user_ids)):
        for j in range(i + 1, len(user_ids)):
            u1, u2 = user_ids[i], user_ids[j]
            shared = sorted(set(z_by_user[u1]) & set(z_by_user[u2]))
            if not shared:
                continue
            dot = sum(z_by_user[u1][k] * z_by_user[u2][k] for k in shared)
            n1 = math.sqrt(sum(z_by_user[u1][k] ** 2 for k in shared))
            n2 = math.sqrt(sum(z_by_user[u2][k] ** 2 for k in shared))
            raw_cos = dot / (n1 * n2) if n1 > 0 and n2 > 0 else 0.0
            damped_cos = raw_cos * (len(shared) / (len(shared) + 3.0))
            similarity_pct = round(((damped_cos + 1.0) / 2.0) * 100.0, 1)
            diffs = [(abs(raw_by_user[u1][k] - raw_by_user[u2][k]), raw_by_user[u1][k] + raw_by_user[u2][k], k) for k in shared]
            biggest_beef = max(diffs, key=lambda x: x[0])
            biggest_love = min(diffs, key=lambda x: (x[0], -x[1]))
            taste_pairs.append({
                "user_a": u1,
                "user_b": u2,
                "shared_count": len(shared),
                "similarity_pct": similarity_pct,
                "biggest_love_title": title_by_key.get(biggest_love[2], biggest_love[2]),
                "biggest_beef_title": title_by_key.get(biggest_beef[2], biggest_beef[2]),
                "biggest_beef_gap": round(biggest_beef[0], 1),
            })

    taste_pairs.sort(key=lambda x: x["similarity_pct"], reverse=True)

    # Save Gold similarity parquet
    if taste_pairs:
        tmp_sim = DATA_DIR / "_tmp_sim.json"
        tmp_sim.write_text(json.dumps(taste_pairs), encoding="utf-8")
        con.execute(f"COPY (SELECT * FROM read_json_auto('{tmp_sim.as_posix()}')) TO '{(GOLD_DIR / 'taste_similarity.parquet').as_posix()}' (FORMAT PARQUET)")
        tmp_sim.unlink()

    # 6. Movie Night Compromise Picker (Unwatched / Watchlisted Group Score)
    genre_affinity: dict[str, dict[str, float]] = defaultdict(dict)
    for uid in user_ids:
        g_scores: dict[str, list[float]] = defaultdict(list)
        for w in watches:
            if w["user_id"] == uid and w["z_score_rating"] is not None:
                for g in w["genres"].split(","):
                    g_scores[g.strip()].append(float(w["z_score_rating"]))
        for g, vals in g_scores.items():
            genre_affinity[uid][g] = sum(vals) / len(vals)

    wl_by_movie: dict[str, list[str]] = defaultdict(list)
    for row in watchlist:
        wl_by_movie[row["movie_key"]].append(row["user_id"])

    watched_by_movie: dict[str, set[str]] = defaultdict(set)
    for w in watches:
        watched_by_movie[w["movie_key"]].add(w["user_id"])

    movie_night_picks = []
    for m in movies:
        mk = m["movie_key"]
        unwatched_users = [uid for uid in user_ids if uid not in watched_by_movie[mk]]
        if len(unwatched_users) < 2:
            continue
        wl_users = wl_by_movie.get(mk, [])
        m_genres = [g.strip() for g in m["genres"].split(",")]

        per_user_fit = {}
        for uid in user_ids:
            affs = [genre_affinity[uid].get(g, 0.0) for g in m_genres]
            avg_aff = sum(affs) / max(len(affs), 1)
            wl_bonus = 0.45 if uid in wl_users else 0.0
            fit_pct = round(max(45.0, min(99.0, 74.0 + avg_aff * 14.0 + wl_bonus * 25.0)), 1)
            per_user_fit[uid] = fit_pct

        min_fit = min(per_user_fit.values())
        avg_fit = sum(per_user_fit.values()) / len(per_user_fit)
        # Compromise score rewards high minimum happiness + watchlist overlap + global quality
        compromise_score = round(0.45 * min_fit + 0.35 * avg_fit + len(wl_users) * 5.0 + m["global_rating"] * 3.0, 1)

        reasons = []
        if wl_users:
            reasons.append(f"On {len(wl_users)} watchlist(s): {', '.join(u.capitalize() for u in wl_users)}")
        reasons.append(f"{len(unwatched_users)}/{len(user_ids)} haven't logged it yet")
        reasons.append(f"Global {m['global_rating']}★ · {m['runtime_min']}m")

        movie_night_picks.append({
            "movie_key": mk,
            "title": m["title"],
            "year": m["year"],
            "director": m["director"],
            "genres": m["genres"],
            "country": m["country"],
            "runtime_min": m["runtime_min"],
            "global_rating": m["global_rating"],
            "letterboxd_rating": m["letterboxd_rating"],
            "tagline": m["tagline"],
            "accent_hex": m["accent_hex"],
            "watchlist_users": wl_users,
            "unwatched_users": unwatched_users,
            "per_user_fit": per_user_fit,
            "compromise_score": compromise_score,
            "reason": " · ".join(reasons),
        })

    movie_night_picks.sort(key=lambda x: x["compromise_score"], reverse=True)
    movie_night_picks = movie_night_picks[:12]

    # 7. Party Game Bank ("Guess My Rating" + "Who Wrote This Review?" + "Hype vs Squad")
    guess_rating_rounds = []
    for w in watches:
        if w["rating"] is not None and w["review_text"]:
            guess_rating_rounds.append({
                "id": f"gr_{w['user_id']}_{w['movie_key']}",
                "user_id": w["user_id"],
                "title": w["title"],
                "year": w["year"],
                "director": w["director"],
                "genres": w["genres"],
                "runtime_min": w["runtime_min"],
                "global_rating": w["global_rating"],
                "tagline": w["tagline"],
                "accent_hex": w["accent_hex"],
                "actual_rating": w["rating"],
                "hint": f"{w['primary_genre']} · {w['country']} · {w['runtime_min']} min",
            })

    review_roast_rounds = [
        {
            "id": f"rr_{w['user_id']}_{w['movie_key']}",
            "actual_user_id": w["user_id"],
            "title": w["title"],
            "year": w["year"],
            "rating": w["rating"],
            "review_text": w["review_text"],
            "accent_hex": w["accent_hex"],
        }
        for w in watches
        if w["review_text"] and len(w["review_text"]) >= 24
    ]

    # 8. Pipeline & Lakehouse Telemetry (for DE Lab tab)
    parquet_files = sorted(list(SILVER_DIR.glob("*.parquet")) + list(GOLD_DIR.glob("*.parquet")))
    lakehouse_tables = []
    for pf in parquet_files:
        layer = "Silver" if pf.parent.name == "silver" else "Gold"
        row_cnt = con.execute(f"SELECT COUNT(*) FROM read_parquet('{pf.as_posix()}')").fetchone()[0]
        lakehouse_tables.append({
            "layer": layer,
            "table": pf.stem,
            "path": f"data/{pf.parent.name}/{pf.name}",
            "rows": int(row_cnt),
            "size_kb": round(pf.stat().st_size / 1024, 2),
        })

    catalog_matched = con.execute("SELECT COUNT(*) FROM silver_dim_movies WHERE is_catalog_matched").fetchone()[0]
    total_movies = len(movies)

    pipeline_metrics = {
        "mode": mode,
        "generated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "squad_size": len(user_stats),
        "total_watches": len(watches),
        "total_watchlist_items": len(watchlist),
        "total_movies": total_movies,
        "catalog_match_pct": round(100.0 * catalog_matched / max(total_movies, 1), 1),
        "lakehouse_tables": lakehouse_tables,
        "sql_showcase": [
            {
                "title": "Z-Score Rating Calibration (Harshness Normalization)",
                "description": "Normalizes a harsh 2.8★ critic against a generous 4.4★ hypebeast before computing taste similarity.",
                "sql": "SELECT user_id,\n  ROUND((rating - AVG(rating) OVER (PARTITION BY user_id))\n  / GREATEST(STDDEV_POP(rating) OVER (PARTITION BY user_id), 0.35), 3) AS z_score\nFROM silver_fact_watches;",
            },
            {
                "title": "Temporal Influence Graph (Trendsetter Detection)",
                "description": "Self-joins diary timestamps to find who triggers friends to watch the same film within 1–21 days.",
                "sql": "SELECT a.user_id AS influencer, b.user_id AS follower,\n  COUNT(*) AS influenced_count, ROUND(AVG(DATE_DIFF('day', a.watched_date, b.watched_date)), 1) AS avg_lag\nFROM silver_fact_watches a\nJOIN silver_fact_watches b ON a.movie_key = b.movie_key\n  AND DATE_DIFF('day', a.watched_date, b.watched_date) BETWEEN 1 AND 21\nGROUP BY 1, 2 ORDER BY 3 DESC;",
            },
            {
                "title": "Group Compromise Watchlist Scorer",
                "description": "Balances minimum-member happiness, multi-watchlist overlap, and genre Z-score affinity.",
                "sql": "SELECT title, compromise_score, watchlist_users, reason\nFROM gold_movie_night_picks\nORDER BY compromise_score DESC LIMIT 5;",
            },
        ],
    }

    # Crowd benchmark (IMDb vs Letterboxd alignment per user and squad)
    movie_lb_map = {m["movie_key"]: float(m.get("letterboxd_rating") or m["global_rating"]) for m in movies}
    per_user_align = []
    for u in user_stats:
        um = [w for w in watches if w["user_id"] == u["user_id"] and w["rating"] is not None]
        if not um:
            continue
        avg_u = round(sum(float(w["rating"]) for w in um) / len(um), 2)
        avg_i = round(sum(float(w["global_rating"]) for w in um) / len(um), 2)
        avg_l = round(sum(movie_lb_map.get(w["movie_key"], float(w["global_rating"])) for w in um) / len(um), 2)
        i_diff = sum(abs(float(w["rating"]) - float(w["global_rating"])) for w in um) / len(um)
        l_diff = sum(abs(float(w["rating"]) - movie_lb_map.get(w["movie_key"], float(w["global_rating"]))) for w in um) / len(um)
        i_pct = round(max(25.0, min(99.0, (1.0 - i_diff / 2.2) * 100.0)), 1)
        l_pct = round(max(25.0, min(99.0, (1.0 - l_diff / 2.2) * 100.0)), 1)
        leans = "Letterboxd" if l_pct - i_pct >= 1.5 else ("IMDb" if i_pct - l_pct >= 1.5 else "Balanced")
        per_user_align.append({
            "user_id": u["user_id"],
            "display_name": u["display_name"],
            "avatar": u["avatar"],
            "matched_count": len(um),
            "avg_user": avg_u,
            "avg_imdb": avg_i,
            "avg_letterboxd": avg_l,
            "imdb_match_pct": i_pct,
            "letterboxd_match_pct": l_pct,
            "leans_toward": leans,
        })

    rated_watches = [w for w in watches if w["rating"] is not None]
    crowd_benchmark = None
    if rated_watches:
        avg_sq = round(sum(float(w["rating"]) for w in rated_watches) / len(rated_watches), 2)
        avg_i = round(sum(float(w["global_rating"]) for w in rated_watches) / len(rated_watches), 2)
        avg_l = round(sum(movie_lb_map.get(w["movie_key"], float(w["global_rating"])) for w in rated_watches) / len(rated_watches), 2)
        i_diff = sum(abs(float(w["rating"]) - float(w["global_rating"])) for w in rated_watches) / len(rated_watches)
        l_diff = sum(abs(float(w["rating"]) - movie_lb_map.get(w["movie_key"], float(w["global_rating"]))) for w in rated_watches) / len(rated_watches)
        i_pct = round(max(25.0, min(99.0, (1.0 - i_diff / 2.2) * 100.0)), 1)
        l_pct = round(max(25.0, min(99.0, (1.0 - l_diff / 2.2) * 100.0)), 1)
        crowd_benchmark = {
            "matched_count": len(rated_watches),
            "total_rated": len(rated_watches),
            "avg_squad_rating": avg_sq,
            "avg_imdb_rating": avg_i,
            "avg_letterboxd_rating": avg_l,
            "imdb_match_pct": i_pct,
            "letterboxd_match_pct": l_pct,
            "leans_toward": "Letterboxd" if l_pct - i_pct >= 1.5 else ("IMDb" if i_pct - l_pct >= 1.5 else "Balanced"),
            "per_user": per_user_align,
        }

    payload = {
        "meta": {
            "mode": mode,
            "generated_at": pipeline_metrics["generated_at"],
            "squad_name": "Late Night 35mm Club" if mode == "demo" else "Real Letterboxd Squad",
        },
        "user_stats": user_stats,
        "taste_similarity": taste_pairs,
        "influence_graph": influence_edges,
        "spicy_disagreements": spicy_disagreements,
        "movie_night_picks": movie_night_picks,
        "monthly_vibe": monthly_vibe,
        "recent_watches": watches[:60],
        "all_watches": watches,
        "movies": movies,
        "crowd_benchmark": crowd_benchmark,
        "games": {
            "guess_rating": guess_rating_rounds[:24],
            "review_roast": review_roast_rounds[:24],
        },
    }

    (WEB_DATA_DIR / "squad_lakehouse.json").write_text(json.dumps(payload, indent=2), encoding="utf-8")
    (WEB_DATA_DIR / "pipeline_metrics.json").write_text(json.dumps(pipeline_metrics, indent=2), encoding="utf-8")
    (GOLD_DIR / "squad_lakehouse.json").write_text(json.dumps(payload, indent=2), encoding="utf-8")

    print(f"[OK] Medallion pipeline ({mode}) complete:")
    print(f"     - {len(user_stats)} users, {len(watches)} watches, {len(movies)} dim_movies")
    print(f"     - {len(lakehouse_tables)} Silver/Gold Parquet tables written")
    print(f"     - Web bundle written to {WEB_DATA_DIR / 'squad_lakehouse.json'}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Run CineSquad DuckDB Medallion pipeline")
    parser.add_argument("--mode", choices=["demo", "real"], default="demo")
    args = parser.parse_args()
    run_pipeline(args.mode)


if __name__ == "__main__":
    main()
