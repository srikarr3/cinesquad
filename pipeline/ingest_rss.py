"""Ingest real public Letterboxd user RSS feeds into Bronze CSV files.

Usage:
    python pipeline/ingest_rss.py <username1> <username2> ...
"""

from __future__ import annotations

import csv
from datetime import datetime
from email.utils import parsedate_to_datetime
import html
from pathlib import Path
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent.parent
REAL_USERS_DIR = ROOT / "data" / "bronze" / "real" / "users"

NS = {
    "letterboxd": "https://letterboxd.com",
    "tmdb": "https://themoviedb.org",
}


def strip_html(raw: str) -> str:
    text = re.sub(r"<[^>]+>", " ", raw or "")
    text = html.unescape(text)
    return re.sub(r"\s+", " ", text).strip()


def fetch_user_rss(username: str) -> list[dict]:
    url = f"https://letterboxd.com/{username}/rss/"
    req = urllib.request.Request(url, headers={"User-Agent": "CineSquad-DE-Pipeline/1.0"})
    with urllib.request.urlopen(req, timeout=15) as resp:
        xml_bytes = resp.read()

    root = ET.fromstring(xml_bytes)
    rows: list[dict] = []
    for item in root.findall("./channel/item"):
        film_title = item.findtext("letterboxd:filmTitle", default="", namespaces=NS)
        if not film_title:
            continue
        film_year = item.findtext("letterboxd:filmYear", default="", namespaces=NS)
        rating = item.findtext("letterboxd:memberRating", default="", namespaces=NS)
        rewatch = item.findtext("letterboxd:rewatch", default="No", namespaces=NS)
        watched_date = item.findtext("letterboxd:watchedDate", default="", namespaces=NS)
        link = item.findtext("link", default="")
        pub_raw = item.findtext("pubDate", default="")
        if pub_raw:
            try:
                pub_date = parsedate_to_datetime(pub_raw).date().isoformat()
            except Exception:
                pub_date = datetime.utcnow().date().isoformat()
        else:
            pub_date = watched_date or datetime.utcnow().date().isoformat()

        desc = strip_html(item.findtext("description", default=""))
        # Skip boilerplate RSS descriptions like "Watched on ..." when no review text exists
        if desc.lower().startswith("watched on "):
            desc = ""

        rows.append({
            "Date": pub_date,
            "Name": film_title,
            "Year": film_year,
            "Letterboxd URI": link,
            "Rating": rating,
            "Rewatch": "Yes" if rewatch.lower() == "yes" else "",
            "Tags": "rss-ingest",
            "Watched Date": watched_date or pub_date,
            "Review": desc,
        })
    return rows


def write_user_csvs(username: str, rows: list[dict]) -> Path:
    udir = REAL_USERS_DIR / username
    udir.mkdir(parents=True, exist_ok=True)

    with (udir / "diary.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["Date", "Name", "Year", "Letterboxd URI", "Rating", "Rewatch", "Tags", "Watched Date"])
        for r in rows:
            w.writerow([r["Date"], r["Name"], r["Year"], r["Letterboxd URI"], r["Rating"], r["Rewatch"], r["Tags"], r["Watched Date"]])

    with (udir / "ratings.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["Date", "Name", "Year", "Letterboxd URI", "Rating"])
        for r in rows:
            if r["Rating"]:
                w.writerow([r["Date"], r["Name"], r["Year"], r["Letterboxd URI"], r["Rating"]])

    with (udir / "watched.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["Date", "Name", "Year", "Letterboxd URI"])
        for r in rows:
            w.writerow([r["Date"], r["Name"], r["Year"], r["Letterboxd URI"]])

    with (udir / "reviews.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["Date", "Name", "Year", "Letterboxd URI", "Rating", "Rewatch", "Review", "Tags", "Watched Date"])
        for r in rows:
            if r["Review"]:
                w.writerow([r["Date"], r["Name"], r["Year"], r["Letterboxd URI"], r["Rating"], r["Rewatch"], r["Review"], r["Tags"], r["Watched Date"]])

    with (udir / "watchlist.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["Date", "Name", "Year", "Letterboxd URI"])

    return udir


def main() -> None:
    usernames = [u.strip().lstrip("@") for u in sys.argv[1:] if u.strip()]
    if not usernames:
        print("Usage: python pipeline/ingest_rss.py <username1> <username2> ...")
        sys.exit(1)

    for username in usernames:
        try:
            rows = fetch_user_rss(username)
            out_dir = write_user_csvs(username, rows)
            print(f"[OK] @{username}: ingested {len(rows)} RSS entries -> {out_dir}")
        except Exception as exc:
            print(f"[WARN] @{username}: failed to fetch RSS ({exc})")


if __name__ == "__main__":
    main()
