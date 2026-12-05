"""IMDb TSV & title-matching utilities with edge-case handling.

Handles:
- Unicode accent folding, punctuation stripping, '&' -> 'and' normalization
- IMDb '\\N' null sentinels, isAdult filtering, primaryTitle + originalTitle lookup
- Safe +-1 year fallback matching (festival premiere vs theatrical release) without
  colliding remakes across decades (e.g. Oldboy 2003 vs 2013).
"""

from __future__ import annotations

import csv
import gzip
from pathlib import Path
import re
import unicodedata


def normalize_title(title: str) -> str:
    text = unicodedata.normalize("NFKD", title or "")
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    text = text.lower().replace("&", " and ")
    text = re.sub(r"['’`\".,:;!?()\[\]\-–—/]", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def safe_int(raw: object) -> int | None:
    if raw is None:
        return None
    s = str(raw).strip()
    if not s or s == r"\N":
        return None
    try:
        return int(float(s))
    except ValueError:
        return None


def safe_rating(raw: object) -> float | None:
    if raw is None:
        return None
    s = str(raw).strip()
    if not s or s in {r"\N", "N/A", "-"}:
        return None
    try:
        val = float(s)
    except ValueError:
        return None
    if val <= 0 or val > 5.0:
        return None
    return round(val * 2) / 2


class CatalogMatcher:
    """Matches Letterboxd (Name, Year) to movie catalog entries with +-1 year fallback."""

    def __init__(self, catalog_rows: list[dict]) -> None:
        self.exact: dict[tuple[str, int], dict] = {}
        self.by_title: dict[str, list[dict]] = {}
        for row in catalog_rows:
            norm = normalize_title(row["title"])
            year = int(row["year"])
            self.exact[(norm, year)] = row
            self.by_title.setdefault(norm, []).append(row)

    def match(self, title: str, year: int) -> dict | None:
        norm = normalize_title(title)
        hit = self.exact.get((norm, year))
        if hit:
            return hit
        # +-1 year fallback only when unique within +-1 year (handles premiere vs wide release)
        candidates = [c for c in self.by_title.get(norm, []) if abs(int(c["year"]) - year) <= 1]
        if len(candidates) == 1:
            return candidates[0]
        return None


def parse_imdb_basics_and_ratings(
    basics_path: Path,
    ratings_path: Path | None = None,
    needed_titles: set[str] | None = None,
) -> list[dict]:
    """Read official IMDb title.basics.tsv(.gz) + title.ratings.tsv(.gz) safely."""
    def open_tsv(path: Path):
        if path.suffix == ".gz":
            return gzip.open(path, "rt", encoding="utf-8", errors="replace")
        return path.open("r", encoding="utf-8", errors="replace")

    ratings_by_tconst: dict[str, tuple[float, int]] = {}
    if ratings_path and ratings_path.exists():
        with open_tsv(ratings_path) as f:
            reader = csv.DictReader(f, delimiter="\t")
            for row in reader:
                tconst = row.get("tconst", "")
                if not tconst or row.get("averageRating") in {None, r"\N"}:
                    continue
                try:
                    # Convert IMDb 0-10 scale to Letterboxd 0-5 scale
                    avg_5 = round((float(row["averageRating"]) / 2.0), 2)
                    votes = int(row.get("numVotes") or 0)
                    ratings_by_tconst[tconst] = (avg_5, votes)
                except ValueError:
                    continue

    results: list[dict] = []
    with open_tsv(basics_path) as f:
        reader = csv.DictReader(f, delimiter="\t")
        for row in reader:
            if row.get("titleType") not in {"movie", "tvMovie"}:
                continue
            if row.get("isAdult") == "1":
                continue
            year = safe_int(row.get("startYear"))
            if not year:
                continue
            primary = (row.get("primaryTitle") or "").strip()
            original = (row.get("originalTitle") or "").strip()
            if not primary:
                continue
            if needed_titles is not None:
                if normalize_title(primary) not in needed_titles and normalize_title(original) not in needed_titles:
                    continue
            genres_raw = row.get("genres", r"\N")
            genres = "Drama" if not genres_raw or genres_raw == r"\N" else genres_raw
            runtime = safe_int(row.get("runtimeMinutes")) or 115
            tconst = row.get("tconst", "")
            g_rating, _ = ratings_by_tconst.get(tconst, (3.8, 0))
            results.append({
                "tconst": tconst,
                "title": primary,
                "original_title": original,
                "year": year,
                "genres": genres,
                "runtime_min": runtime,
                "global_rating": g_rating,
            })
    return results
