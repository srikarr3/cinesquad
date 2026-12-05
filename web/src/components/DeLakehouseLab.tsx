import { useMemo, useState } from 'react'
import { Database, Download, Layers, Search, Shield, Terminal, Upload } from 'lucide-react'
import type { PipelineMetrics, SquadLakehouse } from '../types'

interface Props {
  data: SquadLakehouse
  metrics: PipelineMetrics | null
  onOpenUpload: () => void
}

export default function DeLakehouseLab({ data, metrics, onOpenUpload }: Props) {
  const [userFilter, setUserFilter] = useState<string>('all')
  const [genreFilter, setGenreFilter] = useState<string>('all')
  const [minZ, setMinZ] = useState<number>(-3)
  const [searchQuery, setSearchQuery] = useState<string>('')

  const genres = useMemo(() => {
    const s = new Set<string>()
    data.all_watches.forEach((w) => s.add(w.primary_genre))
    return [...s].sort()
  }, [data.all_watches])

  const queryResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return data.all_watches
      .filter((w) => (userFilter === 'all' ? true : w.user_id === userFilter))
      .filter((w) => (genreFilter === 'all' ? true : w.primary_genre === genreFilter))
      .filter((w) => (w.z_score_rating ?? 0) >= minZ)
      .filter((w) =>
        !q
          ? true
          : w.title.toLowerCase().includes(q) ||
            w.director.toLowerCase().includes(q) ||
            w.review_text.toLowerCase().includes(q),
      )
  }, [data.all_watches, userFilter, genreFilter, minZ, searchQuery])

  const generatedSql = useMemo(() => {
    const clauses = []
    if (userFilter !== 'all') clauses.push(`user_id = '${userFilter}'`)
    if (genreFilter !== 'all') clauses.push(`primary_genre = '${genreFilter}'`)
    if (minZ > -3) clauses.push(`z_score_rating >= ${minZ}`)
    if (searchQuery.trim()) clauses.push(`LOWER(title || ' ' || review_text) LIKE '%${searchQuery.trim().toLowerCase()}%'`)
    const whereSql = clauses.length ? `\nWHERE ${clauses.join('\n  AND ')}` : ''
    return `SELECT watched_date, user_id, title, rating, z_score_rating, rating_vs_global\nFROM read_parquet('data/silver/fact_watches.parquet')${whereSql}\nORDER BY watched_date DESC\nLIMIT 25;`
  }, [userFilter, genreFilter, minZ, searchQuery])

  const clearFilters = () => {
    setUserFilter('all')
    setGenreFilter('all')
    setMinZ(-3)
    setSearchQuery('')
  }

  const downloadCombinedBundle = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'squad_lakehouse.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="section">
      {/* Private Admin Collector Panel */}
      <div className="card card-ink-border" style={{ marginBottom: 18, borderTop: '4px solid var(--accent)' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div>
            <h2 className="card-title" style={{ fontSize: '1.25rem' }}>
              <Shield size={19} color="var(--accent)" /> Private Admin &amp; DE Studio
            </h2>
            <p className="card-sub" style={{ marginBottom: 0 }}>
              Dedicated admin route (<code>admin.html</code> or <code>?admin=1</code>). Combine friends’ ZIPs or <code>.cinesquad.json</code> snapshots and export to <code>web/public/data/squad_lakehouse.json</code>.
            </p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button className="btn btn-sm" onClick={onOpenUpload}>
              <Upload size={14} /> Add Friend ZIPs / Snapshots
            </button>
            <button className="btn btn-sm btn-primary" onClick={downloadCombinedBundle}>
              <Download size={14} /> Export squad_lakehouse.json
            </button>
          </div>
        </div>

        <div className="grid-4" style={{ marginTop: 14 }}>
          <div style={{ padding: 12, borderRadius: 10, background: 'var(--bg-recessed)' }}>
            <div className="brand-sub">Active Mode</div>
            <div style={{ fontWeight: 800, marginTop: 2 }}>{data.meta.mode}</div>
          </div>
          <div style={{ padding: 12, borderRadius: 10, background: 'var(--bg-recessed)' }}>
            <div className="brand-sub">Users Loaded</div>
            <div style={{ fontWeight: 800, marginTop: 2 }}>{data.user_stats.map((u) => u.display_name).join(', ')}</div>
          </div>
          <div style={{ padding: 12, borderRadius: 10, background: 'var(--bg-recessed)' }}>
            <div className="brand-sub">Total Watches</div>
            <div style={{ fontWeight: 800, marginTop: 2 }}>{data.all_watches.length}</div>
          </div>
          <div style={{ padding: 12, borderRadius: 10, background: 'var(--bg-recessed)' }}>
            <div className="brand-sub">Movies Catalog</div>
            <div style={{ fontWeight: 800, marginTop: 2 }}>{data.movies.length}</div>
          </div>
        </div>
      </div>

      {/* Architecture Lineage Banner */}
      <div className="card card-ink-border" style={{ marginBottom: 18 }}>
        <h2 className="card-title" style={{ fontSize: '1.15rem' }}>
          <Layers size={18} color="var(--accent)" /> $0 Medallion Lakehouse Architecture
        </h2>
        <div className="grid-4" style={{ marginTop: 12 }}>
          <div style={{ padding: 14, borderRadius: 12, background: 'var(--bg-recessed)', border: '1px solid var(--border-hairline)' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>1. Bronze (Raw)</div>
            <div style={{ fontSize: '1.1rem', fontWeight: 800, marginTop: 4 }}>Letterboxd CSVs + RSS</div>
            <div className="brand-sub">diary, ratings, watchlist, reviews + catalog</div>
          </div>
          <div style={{ padding: 14, borderRadius: 12, background: 'var(--bg-recessed)', border: '1px solid var(--border-hairline)' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>2. Silver (Parquet)</div>
            <div style={{ fontSize: '1.1rem', fontWeight: 800, marginTop: 4, color: 'var(--accent-text)' }}>
              {metrics?.catalog_match_pct ?? 100}% Match Rate
            </div>
            <div className="brand-sub">Deduplicated, Z-score calibrated, batch-flagged</div>
          </div>
          <div style={{ padding: 14, borderRadius: 12, background: 'var(--bg-recessed)', border: '1px solid var(--border-hairline)' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>3. Gold (Marts)</div>
            <div style={{ fontSize: '1.1rem', fontWeight: 800, marginTop: 4 }}>5 Analytics Marts</div>
            <div className="brand-sub">Similarity, influence graph, spicy spread, picks</div>
          </div>
          <div style={{ padding: 14, borderRadius: 12, background: 'var(--bg-inverse)', color: 'var(--text-inverse)' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', opacity: 0.75 }}>Infra Cost</div>
            <div style={{ fontSize: '1.1rem', fontWeight: 800, marginTop: 4, color: '#F27B4B' }}>$0 / mo</div>
            <div style={{ fontSize: '0.76rem', opacity: 0.8 }}>GitHub Pages + DuckDB + GitHub Actions</div>
          </div>
        </div>
      </div>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="card card-ink-border">
          <h3 className="card-title">
            <Database size={17} color="var(--accent)" /> Lakehouse Parquet Inventory
          </h3>
          <p className="card-sub">
            Tables produced by <code>pipeline/run_medallion.py</code> in <code>data/silver/</code> and <code>data/gold/</code>.
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Layer</th>
                  <th>Table</th>
                  <th>Rows</th>
                  <th>Size (KB)</th>
                </tr>
              </thead>
              <tbody>
                {(metrics?.lakehouse_tables ?? []).map((t) => (
                  <tr key={t.path}>
                    <td>
                      <span className={`badge ${t.layer === 'Gold' ? 'badge-accent' : 'badge-ink'}`}>{t.layer}</span>
                    </td>
                    <td className="mono">{t.table}.parquet</td>
                    <td className="mono">{t.rows}</td>
                    <td className="mono">{t.size_kb} KB</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card card-ink-border">
          <h3 className="card-title">
            <Terminal size={17} color="var(--accent)" /> Core DuckDB SQL Models
          </h3>
          <div style={{ display: 'grid', gap: 14 }}>
            {(metrics?.sql_showcase ?? []).map((item, idx) => (
              <div key={idx}>
                <div style={{ fontWeight: 700, fontSize: '0.9rem', marginBottom: 4 }}>{item.title}</div>
                <div className="brand-sub" style={{ marginBottom: 8 }}>{item.description}</div>
                <div className="code-block">{item.sql}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Interactive Fact Explorer */}
      <div className="card card-ink-border section">
        <h3 className="card-title">
          <Search size={17} color="var(--accent)" /> Interactive <code>silver_fact_watches</code> Explorer
        </h3>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, margin: '12px 0 14px' }}>
          <select aria-label="Filter by friend" value={userFilter} onChange={(e) => setUserFilter(e.target.value)}>
            <option value="all">All Friends</option>
            {data.user_stats.map((u) => (
              <option key={u.user_id} value={u.user_id}>{u.display_name}</option>
            ))}
          </select>

          <select aria-label="Filter by genre" value={genreFilter} onChange={(e) => setGenreFilter(e.target.value)}>
            <option value="all">All Genres</option>
            {genres.map((g) => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>

          <select aria-label="Filter by Z-score" value={minZ} onChange={(e) => setMinZ(Number(e.target.value))}>
            <option value={-3}>Any Z-Score</option>
            <option value={0}>Above Avg (Z ≥ 0.0σ)</option>
            <option value={0.5}>Loved It (Z ≥ +0.5σ)</option>
            <option value={1}>All-Time Favorite (Z ≥ +1.0σ)</option>
          </select>

          <input
            className="input"
            aria-label="Search title, director, or review"
            placeholder="Search title, director, review..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ minWidth: 230, flex: '1 1 220px' }}
          />
        </div>

        <div className="code-block" style={{ marginBottom: 14 }}>{generatedSql}</div>

        {queryResults.length === 0 ? (
          <div className="empty-state">
            <p style={{ margin: '0 0 10px' }}>No rows match those filters.</p>
            <button className="btn btn-sm btn-primary" onClick={clearFilters}>
              Clear All Filters
            </button>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>User</th>
                  <th>Title</th>
                  <th>Genre</th>
                  <th>Rating</th>
                  <th>Z-Score</th>
                  <th>vs World</th>
                </tr>
              </thead>
              <tbody>
                {queryResults.slice(0, 15).map((w, idx) => (
                  <tr key={`${w.user_id}-${w.movie_key}-${idx}`}>
                    <td className="mono">{w.watched_date}</td>
                    <td className="mono">{w.user_id}</td>
                    <td>{w.title} ({w.year})</td>
                    <td>{w.primary_genre}</td>
                    <td className="star-text">{w.rating ?? '—'}★</td>
                    <td className="mono">{w.z_score_rating ?? '—'}σ</td>
                    <td className="mono">{w.rating_vs_global !== null ? `${w.rating_vs_global > 0 ? '+' : ''}${w.rating_vs_global}` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
