# CineSquad

Live App: **https://srikarr3.github.io/cinesquad/**

Letterboxd squad analytics, expanded Cinema Wrapped posters, Relation Map graphs, and party prediction games—built with React + TypeScript and a DuckDB + Parquet pipeline for **$0** on GitHub Pages.

## Features
- **Squad**: Friend profiles, rating strictness, disagreements, clean HTML-decoded diary/reviews (`Read more`, `Show all`, `Batch` tags with bulk logs included), and IMDb + Letterboxd splits.
- **Wrapped**: Up to 11 personal & 9 squad story slides (rating DNA, era span, binge clock, crowd splits, watchlist queue) with `1080×1080` PNG export.
- **Taste & Relations**: Taste Twins (hiding duplicate `0★` splits), constraint-based SVG **Relation Map** (including bulk-log & co-watch overlaps), IMDb vs. Letterboxd benchmark, and monthly activity.
- **Preds & Games**: *Rate Preds*, *Squad vs. IMDb*, *Review Roast*, *Movie Night Picker* (watchlist fit + wheel spin), shareable *Custom Preds* (`#p=`), per-member *Kudos* limit, and 20s full-page *Room Perks* (`Campfire`, `Rain`, `Crown Veto`).
- **Uploads & Short Links**: In-browser Letterboxd `.zip`, `.cinesquad.json`, and RSS XML import; Compare vs. Critics; auto-shortened `is.gd` (~20-char) / `#u=` / `#sq=` / `#p=` share links.
- **Theme**: Cream (`#F3EEE3`), Ink Black (`#111111`), and Burnt Orange (`#D9541E`) defaulting to system light/dark preference.

## Pipeline (`pipeline/`)
- `generate_demo_data.py`: Demo exports for 4 profiles (`arjun`, `maya`, `kabir`, `zoya`) and a 152-film IMDb + Letterboxd catalog.
- `enrich_imdb.py`: IMDb TSV parsing (`\N` nulls, `isAdult` filter, accent/punctuation normalization, `±1` year matching).
- `ingest_rss.py`: Fetches recent public Letterboxd RSS logs (`letterboxd.com/<username>/rss/`).
- `run_medallion.py`: DuckDB Bronze → Silver → Gold pipeline outputting 8 Parquet tables (`data/silver/`, `data/gold/`) and `web/public/data/squad_lakehouse.json` with batch-log flagging and BOM-safe CSV merging.
- `test_pipeline.py`: Unit tests for Parquet tables, Z-scores, batch flagging, and IMDb/BOM edge cases.

## Run Locally

```powershell
# Frontend (Node.js 20+)
cd web
npm install
npm run dev
```

```powershell
# Optional: regenerate demo data, run DuckDB pipeline & tests (Python + DuckDB)
.\.venv\Scripts\python pipeline\generate_demo_data.py
.\.venv\Scripts\python pipeline\run_medallion.py --mode demo
.\.venv\Scripts\python -m unittest pipeline\test_pipeline.py -v
```

## Deploy
- GitHub Actions (`.github/workflows/deploy.yml`) builds `web/` and deploys to GitHub Pages on push to `main`.
