# CineSquad — Letterboxd Squad Analytics, Wrapped & Predictions

Live App: **https://srikarr3.github.io/cinesquad/**  
Private Admin & DE Studio: **https://srikarr3.github.io/cinesquad/admin.html**

CineSquad turns Letterboxd watch histories into a friend-group cinema universe: **Z-score calibrated archetypes**, **Taste Twins**, **Trendsetter Influence Graphs**, **shareable Wrapped posters**, and **data-driven prediction games**—hosted for **$0** on GitHub Pages with a **DuckDB + Parquet Medallion Lakehouse**.

---

## What Was Built

### 1. End-User Web App (`web/`)
- **Squad Overview**: Friend cinema profiles, rating strictness vs. IMDb, **Biggest Disagreements** hall of fame, and filterable **Recent Diary & Reviews** with expandable long reviews (`Read more / Show less`) and `Batch` badges.
- **Cinema Wrapped**: Swipeable story cards for the full squad or individual friends with one-click `1080×1080` **Export PNG** posters.
- **Taste & Influence**: Z-score cosine **Taste Twins** similarity matrix, interactive SVG **Trendsetter Map** (excluding bulk backlog days), and monthly watch velocity chart.
- **Preds & Games**:
  - **Rate Preds**: Dynamic payout multipliers calculated from each friend's harshness index + IMDb baseline, with live **Accuracy %** and streak tracking.
  - **Squad vs. IMDb**: Guess whether the squad rated a film higher or lower than IMDb.
  - **Review Roast**: Match masked reviews to the friend who wrote them (or Solo Flashback rating quiz).
  - **Movie Night Picker**: Toggle who is watching tonight to rank unwatched/watchlisted films by group fit.
  - **Custom Pred**: Open and settle live `YES / NO` hangout predictions.
- **Zero-Backend Real Data Uploader**:
  - Built-in **3-step Letterboxd ZIP export guide**.
  - Name friends **before or after** selecting `.zip` or `.cinesquad.json` snapshots.
  - **Solo vs. IMDb Mode** (for 1 ZIP) + **Compare vs. Built-In Critics** workaround.
  - **1-Click Share Link (`#share=...`)**, **Download Snapshot (`.cinesquad.json`)**, and **Username RSS XML Paste**.
- **Design System**: Editorial Cream (`#F3EEE3`), Ink Black (`#111111`), and Burnt Orange (`#D9541E`) palette with Light / Dark / System theme toggle.

### 2. Separate Admin & DE Studio (`web/admin.html`)
- Dedicated URL (`/cinesquad/admin.html` or `?admin=1`) hidden from regular users' navigation bar.
- Combine collected friends' `.zip` or `.cinesquad.json` files and click **Export `squad_lakehouse.json`** to update the site's default squad bundle.
- Inspect the **$0 Medallion Lakehouse** Parquet inventory, DuckDB SQL models, and interactive `silver_fact_watches` explorer.

### 3. Data Engineering Pipeline (`pipeline/`)
- **`pipeline/generate_demo_data.py`**: Generates Bronze Letterboxd CSV exports for 4 demo personas (`arjun`, `maya`, `kabir`, `zoya`) plus an 85-film enriched catalog (`movies_catalog.csv`).
- **`pipeline/enrich_imdb.py`**: Handles IMDb TSV `\N` nulls, `isAdult` filtering, Unicode accent/punctuation normalization, and `±1` year premiere-vs-theatrical matching without colliding across remakes.
- **`pipeline/ingest_rss.py`**: Pulls recent public Letterboxd RSS logs (`https://letterboxd.com/<username>/rss/`) into Bronze CSVs.
- **`pipeline/run_medallion.py`**: DuckDB Bronze → Silver → Gold pipeline outputting 8 `.parquet` tables (`dim_movies`, `fact_watches`, `fact_watchlist`, `user_stats`, `taste_similarity`, `influence_graph`, `spicy_disagreements`, `monthly_vibe`) with **batch-logger isolation** (`>= 6` logs on one date excluded from trendsetter influence edges) and UTF-8 BOM + diary-less review/rating merging.
- **`pipeline/test_pipeline.py`**: Automated unit tests covering Parquet invariants, Z-score centering, batch-logger isolation, IMDb TSV edge cases, and BOM CSV merging.

---

## What's Needed to Run Locally

- **Frontend:** Node.js 20+ (`npm`)
- **DE Pipeline (optional — only needed to regenerate Parquet/JSON):** Python 3.11+ with `duckdb`

```powershell
# 1. Run Python pipeline & unit tests (optional)
python -m venv .venv
.\.venv\Scripts\python -m pip install duckdb
.\.venv\Scripts\python pipeline\generate_demo_data.py
.\.venv\Scripts\python pipeline\run_medallion.py --mode demo
.\.venv\Scripts\python -m unittest pipeline\test_pipeline.py -v

# 2. Run the frontend locally
cd web
npm install
npm run dev
```

### Switching to Real Friends Locally
```powershell
# Pull recent public RSS logs for friend usernames
.\.venv\Scripts\python pipeline\ingest_rss.py friend1 friend2 friend3
.\.venv\Scripts\python pipeline\run_medallion.py --mode real

# Or place Letterboxd Export ZIPs into data/bronze/real/zips/, then run:
.\.venv\Scripts\python pipeline\run_medallion.py --mode real
```

### GitHub Pages Deployment
- Configured via `.github/workflows/deploy.yml` and `web/vite.config.ts` (`base: './'`, multi-entry `index.html` + `admin.html`).
- Pushing to `main` automatically builds `web/` and deploys to `https://srikarr3.github.io/cinesquad/`.
