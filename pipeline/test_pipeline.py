"""Automated integrity and edge-case tests for CineSquad DuckDB Medallion Lakehouse."""

from __future__ import annotations

import json
from pathlib import Path
import tempfile
import unittest

import duckdb

from pipeline.enrich_imdb import CatalogMatcher, normalize_title, parse_imdb_basics_and_ratings, safe_rating
from pipeline.run_medallion import load_bronze_users

ROOT = Path(__file__).resolve().parent.parent
SILVER = ROOT / "data" / "silver"
GOLD = ROOT / "data" / "gold"
WEB_DATA = ROOT / "web" / "public" / "data"


class TestMedallionLakehouse(unittest.TestCase):
    def setUp(self) -> None:
        self.con = duckdb.connect(database=":memory:")

    def test_silver_parquet_tables_exist_and_populated(self) -> None:
        movies = self.con.execute(f"SELECT COUNT(*) FROM read_parquet('{(SILVER / 'dim_movies.parquet').as_posix()}')").fetchone()[0]
        watches = self.con.execute(f"SELECT COUNT(*) FROM read_parquet('{(SILVER / 'fact_watches.parquet').as_posix()}')").fetchone()[0]
        watchlist = self.con.execute(f"SELECT COUNT(*) FROM read_parquet('{(SILVER / 'fact_watchlist.parquet').as_posix()}')").fetchone()[0]
        self.assertGreaterEqual(movies, 50)
        self.assertGreaterEqual(watches, 100)
        self.assertGreaterEqual(watchlist, 20)

    def test_z_score_normalization_centered_near_zero(self) -> None:
        rows = self.con.execute(
            f"SELECT user_id, ROUND(AVG(z_score_rating), 2) FROM read_parquet('{(SILVER / 'fact_watches.parquet').as_posix()}') GROUP BY user_id"
        ).fetchall()
        self.assertEqual(len(rows), 4)
        for uid, mean_z in rows:
            self.assertAlmostEqual(mean_z, 0.0, delta=0.05, msg=f"Mean z-score off for {uid}")

    def test_batch_logger_detection_and_isolation(self) -> None:
        batch_rows = self.con.execute(
            f"SELECT COUNT(*) FROM read_parquet('{(SILVER / 'fact_watches.parquet').as_posix()}') WHERE user_id = 'kabir' AND watched_date = DATE '2026-11-12' AND is_batch_log"
        ).fetchone()[0]
        self.assertGreaterEqual(batch_rows, 6)

    def test_gold_marts_and_archetypes(self) -> None:
        users = self.con.execute(f"SELECT user_id, archetype FROM read_parquet('{(GOLD / 'user_stats.parquet').as_posix()}')").fetchall()
        self.assertEqual(len(users), 4)
        archetypes = {a for _, a in users}
        self.assertEqual(len(archetypes), 4, f"Expected 4 distinct archetypes, got {users}")

        sim_cnt = self.con.execute(f"SELECT COUNT(*) FROM read_parquet('{(GOLD / 'taste_similarity.parquet').as_posix()}')").fetchone()[0]
        inf_cnt = self.con.execute(f"SELECT COUNT(*) FROM read_parquet('{(GOLD / 'influence_graph.parquet').as_posix()}')").fetchone()[0]
        spicy_cnt = self.con.execute(f"SELECT COUNT(*) FROM read_parquet('{(GOLD / 'spicy_disagreements.parquet').as_posix()}')").fetchone()[0]
        self.assertEqual(sim_cnt, 6)
        self.assertGreater(inf_cnt, 0)
        self.assertGreater(spicy_cnt, 0)

    def test_imdb_matching_and_tsv_edge_cases(self) -> None:
        matcher = CatalogMatcher([
            {"movie_key": "dune part two__2024", "title": "Dune: Part Two", "year": 2024},
            {"movie_key": "parasite__2019", "title": "Parasite", "year": 2019},
            {"movie_key": "oldboy__2003", "title": "Oldboy", "year": 2003},
        ])
        # Punctuation / colon normalization
        self.assertEqual(matcher.match("Dune Part Two", 2024)["title"], "Dune: Part Two")
        # +-1 year premiere vs theatrical fallback
        self.assertEqual(matcher.match("Parasite", 2018)["year"], 2019)
        # Do NOT collide across decade remakes
        self.assertIsNone(matcher.match("Oldboy", 2013))
        # Safe rating & title normalization
        self.assertEqual(normalize_title("Amélie & Friends!"), "amelie and friends")
        self.assertIsNone(safe_rating(r"\N"))
        self.assertIsNone(safe_rating("0"))
        self.assertEqual(safe_rating("4.3"), 4.5)

        with tempfile.TemporaryDirectory() as tmp:
            tdir = Path(tmp)
            basics = tdir / "title.basics.tsv"
            ratings = tdir / "title.ratings.tsv"
            basics.write_text(
                "tconst\ttitleType\tprimaryTitle\toriginalTitle\tisAdult\tstartYear\tendYear\truntimeMinutes\tgenres\n"
                "tt001\tmovie\tParasite\tGisaengchung\t0\t2019\t\\N\t132\tDrama,Thriller\n"
                "tt002\ttvEpisode\tSkip Episode\tSkip Episode\t0\t2019\t\\N\t45\tDrama\n"
                "tt003\tmovie\tAdult Skip\tAdult Skip\t1\t2020\t\\N\t90\tDrama\n"
                "tt004\tmovie\tMissing Runtime\tMissing Runtime\t0\t2021\t\\N\t\\N\t\\N\n",
                encoding="utf-8",
            )
            ratings.write_text(
                "tconst\taverageRating\tnumVotes\n"
                "tt001\t8.5\t900000\n"
                "tt004\t\\N\t0\n",
                encoding="utf-8",
            )
            parsed = parse_imdb_basics_and_ratings(basics, ratings)
            self.assertEqual(len(parsed), 2)
            self.assertEqual(parsed[0]["global_rating"], 4.25)
            self.assertEqual(parsed[1]["runtime_min"], 115)
            self.assertEqual(parsed[1]["genres"], "Drama")

    def test_bom_and_reviews_without_diary_merged(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            bdir = Path(tmp)
            udir = bdir / "users" / "batchfriend"
            udir.mkdir(parents=True)
            # Empty diary, all ratings/reviews dumped directly into reviews.csv & ratings.csv with UTF-8 BOM
            (udir / "reviews.csv").write_text(
                "\ufeffDate,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date\n"
                "2026-10-01,Parasite,2019,https://boxd.it/1,5.0,,Brilliant film.,,\n",
                encoding="utf-8",
            )
            (udir / "ratings.csv").write_text(
                "\ufeffDate,Name,Year,Letterboxd URI,Rating\n"
                "2026-10-01,Arrival,2016,https://boxd.it/2,4.5\n",
                encoding="utf-8",
            )
            matcher = CatalogMatcher([
                {"movie_key": "parasite__2019", "title": "Parasite", "year": 2019},
                {"movie_key": "arrival__2016", "title": "Arrival", "year": 2016},
            ])
            profiles, watches, _ = load_bronze_users(bdir, matcher)
            self.assertEqual(len(profiles), 1)
            self.assertEqual(len(watches), 2)
            by_title = {w["title"]: w for w in watches}
            self.assertEqual(by_title["Parasite"]["review_text"], "Brilliant film.")
            self.assertEqual(by_title["Arrival"]["rating"], 4.5)

    def test_web_json_bundles_valid(self) -> None:
        squad = json.loads((WEB_DATA / "squad_lakehouse.json").read_text(encoding="utf-8"))
        metrics = json.loads((WEB_DATA / "pipeline_metrics.json").read_text(encoding="utf-8"))
        self.assertEqual(len(squad["user_stats"]), 4)
        self.assertGreater(len(squad["games"]["guess_rating"]), 0)
        self.assertGreater(len(squad["games"]["review_roast"]), 0)
        self.assertGreater(len(squad["movie_night_picks"]), 0)
        self.assertEqual(metrics["catalog_match_pct"], 100.0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
