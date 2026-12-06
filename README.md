# CineSquad

Live App: **https://srikarr3.github.io/cinesquad/**

Letterboxd squad analytics, 6-slide Cinema Wrapped posters, Taste & Influence graphs, and prediction games—built with React + TypeScript and a DuckDB + Parquet Medallion pipeline for **$0** on GitHub Pages.

## Features
- **Squad**: Friend profiles, rating strictness, biggest disagreements, diary/review stream (`Read more` clamping, `Batch` tags), and IMDb + Letterboxd solo splits.
- **Wrapped**: 6-slide squad and personal story decks (genre/peak-month DNA, IMDb vs. Letterboxd allegiance, hot takes, comfort rewatches) with `1080×1080` PNG export.
- **Taste & Relations**: Confidence-weighted Taste Twins, constraint-based SVG Relation Map (Soulmates / Watch Buddies / Friendly Rivals / Crossing Paths), IMDb vs. Letterboxd benchmark, and monthly watch activity.
- **Preds & Games**: *Rate Preds* (dynamic harshness odds), *Squad vs. IMDb*, *Review Roast*, *Movie Night Picker* (with wheel spin), and shareable *Custom Preds* (`#p=`).
- **In-Browser Uploads & Short Links**: 3-step Letterboxd export guide, name before/after upload, Solo vs. IMDb/Letterboxd + Compare vs. Critics, RSS XML paste, and auto-shortened `is.gd` (~20-char) / compact `#u=` / `#sq=` / `#p=` links.
- **Theme**: Cream (`#F3EEE3`), Ink Black (`#111111`), and Burnt Orange (`#D9541E`) defaulting to system light/dark preference.

## Pipeline (`pipeline/`)
- `generate_demo_data.py`: Demo exports for 4 profiles (`arjun`, `maya`, `kabir`, `zoya`) and a 152-film IMDb + Letterboxd catalog.
- `enrich_imdb.py`: IMDb TSV parsing (`\N` nulls, `isAdult` filter, accent/punctuation normalization, `±1` year matching).
- `ingest_rss.py`: Fetches recent public Letterboxd RSS logs (`letterboxd.com/<username>/rss/`).
- `run_medallion.py`: DuckDB Bronze → Silver → Gold pipeline outputting 8 Parquet tables (`data/silver/`, `data/gold/`) and `web/public/data/squad_lakehouse.json` with batch-logger isolation and BOM-safe CSV merging.
- `test_pipeline.py`: Unit tests for Parquet tables, Z-scores, batch isolation, and IMDb/BOM edge cases.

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
