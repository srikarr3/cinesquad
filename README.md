# CineSquad — Letterboxd Medallion Lakehouse, Wrapped & Party Arena

A **\$0-cost Data Engineering + Social Cinema** project built around Letterboxd watch histories. Start with the rich **Demo Squad**, then seamlessly plug in your real friends' Letterboxd exports or public RSS feeds.

## Architecture (Bronze → Silver → Gold at \$0)

- **Bronze (`data/bronze/`)**: Raw Letterboxd CSV exports (`diary.csv`, `ratings.csv`, `watched.csv`, `watchlist.csv`, `reviews.csv`) + public RSS feeds (`pipeline/ingest_rss.py`) + movie catalog metadata.
- **Silver (`data/silver/*.parquet`)**: Deduplicated `dim_movies.parquet`, `fact_watches.parquet` (with per-user **Z-score rating calibration** and lag metrics), and `fact_watchlist.parquet` processed in **DuckDB**.
- **Gold (`data/gold/*.parquet`)**:
  - `user_stats.parquet` — Harshness Index, Runtime Sweet Spot, Secret Darling Director, Archetypes
  - `taste_similarity.parquet` — Z-score cosine similarity matrix between friends
  - `influence_graph.parquet` — Temporal influence detection (who triggers friends to watch a film within 1–21 days)
  - `spicy_disagreements.parquet` — Highest rating spread + side-by-side reviews
  - `monthly_vibe.parquet` — Seasonal watch velocity
- **Frontend (`web/`)**: Vite + React + TypeScript with:
  - **Squad Overview**: Archetypes, Spicy Disagreements, Live Diary Stream
  - **Wrapped**: Interactive swipeable story cards with 1-click **Export PNG**
  - **Taste & Influence**: Taste Twin matrix + SVG Trendsetter Influence Graph
  - **Preds & Games**: *Guess My Rating*, *Who Wrote This Review?*, *Movie Night Picker*, and Room Perks
  - **Developer DE Lab (Separate View)**: Open `?de=1` or `#de` in the browser to inspect Parquet table metrics, DuckDB SQL models, and `silver_fact_watches` (hidden from regular end-users).
  - **In-Browser Real ZIP Upload**: Drop real Letterboxd `.zip` exports directly in the UI with `JSZip` (nothing leaves your browser)

## Quick Start (Demo Mode)

```powershell
# 1. Generate demo Bronze data & run DuckDB Medallion pipeline
.\.venv\Scripts\python pipeline\generate_demo_data.py
.\.venv\Scripts\python pipeline\run_medallion.py --mode demo

# 2. Run the frontend
cd web
npm run dev
```

## Switching to Real Friends' Letterboxd Data

### Option A: Upload Export ZIPs in the Browser UI (GitHub Pages Ready)
Click **Upload ZIPs** in the top navigation bar, enter a friend's name (before or after picking `.zip` files), and upload either **1 ZIP** (Solo vs. IMDb comparison) or **multiple friends' ZIPs** (full Squad mode). Everything runs locally in your browser.

### Deploying to GitHub Pages
1. Push this repo to `main` on GitHub (`srikarr3/tryout-simple`).
2. In GitHub repo **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**.
3. The included `.github/workflows/deploy.yml` builds `web/` (`base: './'`) and publishes it automatically.

### Option B: Run the Full DuckDB Pipeline on Real Data
```powershell
# Pull recent public RSS logs for friend usernames
.\.venv\Scripts\python pipeline\ingest_rss.py friend1 friend2 friend3

# Or place full export ZIPs into data/bronze/real/zips/, then run:
.\.venv\Scripts\python pipeline\run_medallion.py --mode real
```
