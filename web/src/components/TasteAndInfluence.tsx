import { useMemo, useState } from 'react'
import { BarChart3, Calendar, GitBranch, HeartHandshake, Upload } from 'lucide-react'
import type { SquadLakehouse, UserStat } from '../types'

interface Props {
  data: SquadLakehouse
  onOpenUpload: () => void
  onCompareWithCritics?: () => void
}

export default function TasteAndInfluence({ data, onOpenUpload, onCompareWithCritics }: Props) {
  const [crowdSource, setCrowdSource] = useState<'imdb' | 'letterboxd'>('imdb')
  const [monthWindow, setMonthWindow] = useState<'recent' | 'all'>('recent')

  const userMap = useMemo(() => {
    const m = new Map<string, UserStat>()
    data.user_stats.forEach((u) => m.set(u.user_id, u))
    return m
  }, [data.user_stats])

  const relationEdges = useMemo(() => {
    if (data.user_stats.length < 2) return []
    const userMovies = new Map<string, Set<string>>()
    const userBatchMovies = new Map<string, Set<string>>()
    data.user_stats.forEach((u) => {
      userMovies.set(u.user_id, new Set())
      userBatchMovies.set(u.user_id, new Set())
    })
    data.all_watches.forEach((w) => {
      userMovies.get(w.user_id)?.add(w.movie_key)
      if (w.is_batch_log) userBatchMovies.get(w.user_id)?.add(w.movie_key)
    })

    const edges: {
      userA: string
      userB: string
      sharedFilms: number
      wlHits: number
      similarityPct: number | null
      maxGap: number
      followOns: number
      tier: string
      tierKey: 'soulmates' | 'rivals' | 'buddies' | 'casual'
      color: string
      dashed: boolean
      note: string
    }[] = []

    for (let i = 0; i < data.user_stats.length; i++) {
      for (let j = i + 1; j < data.user_stats.length; j++) {
        const ua = data.user_stats[i].user_id
        const ub = data.user_stats[j].user_id
        const setA = userMovies.get(ua) ?? new Set<string>()
        const setB = userMovies.get(ub) ?? new Set<string>()
        const batchA = userBatchMovies.get(ua) ?? new Set<string>()
        const batchB = userBatchMovies.get(ub) ?? new Set<string>()
        let sharedFilms = 0
        let bulkShared = 0
        setA.forEach((mk) => {
          if (setB.has(mk)) {
            sharedFilms++
            if (batchA.has(mk) || batchB.has(mk)) bulkShared++
          }
        })
        const wlHits = data.movie_night_picks.filter(
          (p) => p.watchlist_users.includes(ua) && p.watchlist_users.includes(ub),
        ).length
        const twin = data.taste_similarity.find(
          (t) => (t.user_a === ua && t.user_b === ub) || (t.user_a === ub && t.user_b === ua),
        )
        const relInf = data.influence_graph.filter(
          (e) =>
            (e.influencer_id === ua && e.follower_id === ub) ||
            (e.influencer_id === ub && e.follower_id === ua),
        )
        const followOns = relInf.reduce((s, e) => s + e.influenced_count, 0)

        // Constraint: connect pairs sharing >=1 watch (including bulk logs), watchlist hit, or co-watch window
        if (sharedFilms === 0 && wlHits === 0 && followOns === 0) continue

        const similarityPct = twin ? twin.similarity_pct : null
        const maxGap = twin ? twin.biggest_beef_gap : 0

        let tier = '✨ Crossing Paths'
        let tierKey: 'soulmates' | 'rivals' | 'buddies' | 'casual' = 'casual'
        let color = '#A69F93'
        let dashed = false

        if (sharedFilms >= 3 && (similarityPct ?? 0) >= 68) {
          tier = '🔥 Cinema Soulmates'
          tierKey = 'soulmates'
          color = '#D9541E'
        } else if (sharedFilms >= 2 && maxGap >= 1.5) {
          tier = '⚡ Friendly Rivals'
          tierKey = 'rivals'
          color = '#F4C95D'
          dashed = true
        } else if (sharedFilms >= 2 || followOns >= 2) {
          tier = '🍿 Watch Buddies'
          tierKey = 'buddies'
          color = '#D9541E'
        }

        const parts = [`${sharedFilms} shared`]
        if (similarityPct !== null) parts.push(`${similarityPct}% match`)
        if (followOns > 0) parts.push(`${followOns}× co-watch`)
        if (bulkShared > 0) parts.push(`${bulkShared} bulk`)
        if (wlHits > 0) parts.push(`${wlHits} WL sync`)

        edges.push({
          userA: ua,
          userB: ub,
          sharedFilms,
          wlHits,
          similarityPct,
          maxGap,
          followOns,
          tier,
          tierKey,
          color,
          dashed,
          note: parts.join(' · '),
        })
      }
    }

    return edges.sort(
      (a, b) =>
        b.sharedFilms - a.sharedFilms ||
        (b.similarityPct ?? 0) - (a.similarityPct ?? 0),
    )
  }, [data.all_watches, data.influence_graph, data.movie_night_picks, data.taste_similarity, data.user_stats])

  const cx = 240
  const cy = 170
  const nodePositions = useMemo(() => {
    const users = data.user_stats
    const r = 104
    const map = new Map<string, { x: number; y: number; user: UserStat }>()
    users.forEach((u, idx) => {
      const angle = (idx / Math.max(users.length, 1)) * Math.PI * 2 - Math.PI / 2
      map.set(u.user_id, {
        x: cx + r * Math.cos(angle),
        y: cy + r * Math.sin(angle),
        user: u,
      })
    })
    return map
  }, [data.user_stats])

  const monthlyTotals = useMemo(() => {
    const m = new Map<string, number>()
    data.monthly_vibe.forEach((row) => {
      m.set(row.watch_month, (m.get(row.watch_month) ?? 0) + row.watches)
    })
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [data.monthly_vibe])

  const multiYear = useMemo(() => {
    const years = new Set(monthlyTotals.map(([m]) => m.slice(0, 4)))
    return years.size > 1
  }, [monthlyTotals])

  const visibleMonths = useMemo(() => {
    if (monthWindow === 'all' || monthlyTotals.length <= 14) return monthlyTotals
    return monthlyTotals.slice(-12)
  }, [monthlyTotals, monthWindow])

  const maxMonthWatches = Math.max(...visibleMonths.map((m) => m[1]), 1)
  const soloImdb = data.solo_imdb
  const activeSplits =
    crowdSource === 'letterboxd' && soloImdb?.letterboxd_splits
      ? soloImdb.letterboxd_splits
      : soloImdb?.splits ?? []

  return (
    <div className="section">
      <div className="grid-2">
        {/* Taste Compatibility Matrix OR Solo vs IMDb + Letterboxd */}
        <div className="card card-ink-border">
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <h2 className="card-title" style={{ margin: 0 }}>
              <HeartHandshake size={18} color="var(--accent)" />{' '}
              {soloImdb ? 'You vs. IMDb & Letterboxd' : 'Taste Twins'}
            </h2>
            {soloImdb && soloImdb.matched_count > 0 && (
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  className={`btn btn-sm ${crowdSource === 'imdb' ? 'btn-primary' : ''}`}
                  onClick={() => setCrowdSource('imdb')}
                >
                  IMDb
                </button>
                <button
                  className={`btn btn-sm ${crowdSource === 'letterboxd' ? 'btn-primary' : ''}`}
                  onClick={() => setCrowdSource('letterboxd')}
                >
                  Letterboxd
                </button>
              </div>
            )}
          </div>
          <p className="card-sub">
            {soloImdb
              ? 'How closely your ratings align with IMDb and Letterboxd community scores.'
              : 'Sample-weighted taste match adjusted for strict vs. generous raters.'}
          </p>

          {soloImdb ? (
            soloImdb.matched_count === 0 ? (
              <div className="empty-state">
                <p style={{ margin: '0 0 10px' }}>
                  None of these titles matched our 170-film IMDb/Letterboxd reference catalog yet.
                </p>
                {onCompareWithCritics && (
                  <button className="btn btn-sm btn-primary" onClick={onCompareWithCritics}>
                    🎭 Compare vs. Built-In Critics
                  </button>
                )}
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 12 }}>
                <div
                  style={{
                    padding: '14px 16px',
                    borderRadius: 12,
                    background: 'var(--bg-recessed)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <strong>
                      {data.user_stats[0]?.display_name} &amp;{' '}
                      {crowdSource === 'letterboxd' ? '🟢 Letterboxd' : '🌐 IMDb'}
                    </strong>
                    <span style={{ fontWeight: 800, color: 'var(--accent-text)' }}>
                      {crowdSource === 'letterboxd'
                        ? (soloImdb.letterboxd_agreement_pct ?? soloImdb.agreement_pct)
                        : soloImdb.agreement_pct}
                      %
                    </span>
                  </div>
                  <div className="bar-track">
                    <div
                      className="bar-fill"
                      style={{
                        width: `${
                          crowdSource === 'letterboxd'
                            ? (soloImdb.letterboxd_agreement_pct ?? soloImdb.agreement_pct)
                            : soloImdb.agreement_pct
                        }%`,
                        background: 'var(--accent)',
                      }}
                    />
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, marginTop: 10, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    <span>Your avg: <strong style={{ color: 'var(--text-primary)' }}>{soloImdb.avg_user_rating}★</strong></span>
                    <span>IMDb: <strong style={{ color: 'var(--text-primary)' }}>{soloImdb.avg_imdb_rating}★</strong></span>
                    <span>Letterboxd: <strong style={{ color: 'var(--text-primary)' }}>{soloImdb.avg_letterboxd_rating ?? soloImdb.avg_imdb_rating}★</strong></span>
                    <span>Matched: <strong style={{ color: 'var(--text-primary)' }}>{soloImdb.matched_count}</strong></span>
                  </div>
                </div>
                {activeSplits.slice(0, 3).map((s) => (
                  <div className="stat-row" key={s.movie_key}>
                    <span><strong>{s.title}</strong> ({s.year})</span>
                    <span className="star-text">
                      You {s.user_rating}★ vs {crowdSource === 'letterboxd' ? 'LB' : 'IMDb'} {s.global_rating}★
                    </span>
                  </div>
                ))}
              </div>
            )
          ) : data.taste_similarity.length === 0 ? (
            <div className="empty-state">
              No overlapping rated films between friends yet—check Movie Night Picker for shared picks!
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 12 }}>
              {data.taste_similarity.map((pair) => {
                const ua = userMap.get(pair.user_a)
                const ub = userMap.get(pair.user_b)
                const barColor = pair.similarity_pct >= 60 ? 'var(--accent)' : 'var(--bg-inverse)'
                return (
                  <div
                    key={`${pair.user_a}-${pair.user_b}`}
                    style={{
                      padding: '12px 14px',
                      borderRadius: 12,
                      background: 'var(--bg-recessed)',
                      border: '1px solid var(--border-hairline)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <span style={{ fontWeight: 700 }}>
                        {ua?.avatar} {ua?.display_name} &amp; {ub?.avatar} {ub?.display_name}
                        <span style={{ color: 'var(--text-muted)', fontWeight: 400, marginLeft: 8, fontSize: '0.8rem' }}>
                          ({pair.shared_count} shared{pair.shared_count < 3 ? ' · low overlap' : ''})
                        </span>
                      </span>
                      <span style={{ fontWeight: 800, color: pair.similarity_pct >= 60 ? 'var(--accent-text)' : 'var(--text-primary)' }}>
                        {pair.similarity_pct}%
                      </span>
                    </div>
                    <div className="bar-track">
                      <div className="bar-fill" style={{ width: `${pair.similarity_pct}%`, background: barColor }} />
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, marginTop: 8, fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      <span>Shared Love: <strong style={{ color: 'var(--text-primary)' }}>{pair.biggest_love_title}</strong></span>
                      {pair.biggest_beef_gap > 0 && pair.biggest_beef_title && pair.biggest_beef_title !== pair.biggest_love_title ? (
                        <span>Split: <strong style={{ color: 'var(--accent-text)' }}>{pair.biggest_beef_title} ({pair.biggest_beef_gap}★)</strong></span>
                      ) : (
                        <span>Sync: <strong style={{ color: 'var(--accent-text)' }}>Full Agreement</strong></span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Squad Relation Map (constraints: shared films, taste match, debate gap & watchlist sync) */}
        <div className="card card-ink-border">
          <h2 className="card-title">
            <GitBranch size={18} color="var(--accent)" /> Relation Map
          </h2>
          <p className="card-sub">
            Includes all diary, rating &amp; bulk logs—connecting friends with ≥1 shared watch, watchlist hit, or co-watch bond.
          </p>

          {soloImdb ? (
            <div className="empty-state" style={{ padding: '42px 20px' }}>
              <p style={{ margin: '0 0 12px', fontWeight: 600 }}>
                Add a friend’s ZIP—or compare against IMDb/Letterboxd critics right now.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 10 }}>
                <button className="btn btn-primary" onClick={onOpenUpload}>
                  <Upload size={15} /> Add Friend ZIP
                </button>
                {onCompareWithCritics && (
                  <button className="btn" onClick={onCompareWithCritics}>
                    🎭 Compare vs. Critics
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'center',
                  background: '#111111',
                  borderRadius: 14,
                  border: '1.5px solid var(--border-strong)',
                  padding: 8,
                }}
              >
                <svg width="480" height="340" viewBox="0 0 480 340" style={{ maxWidth: '100%', height: 'auto' }}>
                  {relationEdges.map((edge, idx) => {
                    const from = nodePositions.get(edge.userA)
                    const to = nodePositions.get(edge.userB)
                    if (!from || !to) return null
                    const t = idx % 2 === 0 ? 0.44 : 0.56
                    const mx = from.x + (to.x - from.x) * t
                    const my = from.y + (to.y - from.y) * t
                    const label = edge.similarityPct !== null ? `${edge.similarityPct}% · ${edge.sharedFilms}×` : `${edge.sharedFilms}×`
                    const pillW = Math.max(48, label.length * 6.4 + 10)
                    return (
                      <g key={`${edge.userA}-${edge.userB}`}>
                        <line
                          x1={from.x}
                          y1={from.y}
                          x2={to.x}
                          y2={to.y}
                          stroke={edge.color}
                          strokeOpacity={edge.tierKey === 'casual' ? 0.55 : 0.88}
                          strokeWidth={Math.min(5, 1.6 + edge.sharedFilms * 0.42 + edge.wlHits * 0.4)}
                          strokeDasharray={edge.dashed ? '6 5' : undefined}
                        />
                        <rect
                          x={mx - pillW / 2}
                          y={my - 10}
                          width={pillW}
                          height={20}
                          rx={10}
                          fill="#111111"
                          stroke={edge.color}
                          strokeWidth="1.2"
                        />
                        <text
                          x={mx}
                          y={my + 4}
                          textAnchor="middle"
                          fill="#F3EEE3"
                          fontSize="10"
                          fontWeight="700"
                        >
                          {label}
                        </text>
                      </g>
                    )
                  })}

                  {[...nodePositions.values()].map(({ x, y, user }) => {
                    const labelAbove = y < cy - 25
                    const labelSideOffset = x < cx - 55 ? -8 : x > cx + 55 ? 8 : 0
                    return (
                      <g key={user.user_id} transform={`translate(${x}, ${y})`}>
                        <circle r="24" fill="#F3EEE3" stroke="#D9541E" strokeWidth="3" />
                        <text textAnchor="middle" dy="6" fontSize="18">
                          {user.avatar}
                        </text>
                        <text
                          textAnchor="middle"
                          x={labelSideOffset}
                          y={labelAbove ? -33 : 40}
                          fill="#F3EEE3"
                          fontSize="12"
                          fontWeight="700"
                        >
                          {user.display_name}
                        </text>
                      </g>
                    )
                  })}
                </svg>
              </div>

              {relationEdges.length === 0 ? (
                <div className="empty-state" style={{ marginTop: 14 }}>
                  No overlapping watched films or watchlist matches between friends yet.
                </div>
              ) : (
                <div style={{ marginTop: 14, display: 'grid', gap: 6 }}>
                  {relationEdges.slice(0, 6).map((e) => (
                    <div className="stat-row" key={`${e.userA}-${e.userB}`}>
                      <span>
                        <strong>{userMap.get(e.userA)?.display_name}</strong> ↔{' '}
                        <strong>{userMap.get(e.userB)?.display_name}</strong>
                        <span style={{ color: 'var(--text-muted)', marginLeft: 8, fontSize: '0.78rem' }}>
                          ({e.note})
                        </span>
                      </span>
                      <span className={`badge ${e.tierKey === 'casual' ? '' : 'badge-accent'}`}>
                        {e.tier}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* IMDb vs. Letterboxd Crowd Benchmark (shown across Solo, Compare vs Critics, and Multi-Friend Squads) */}
      {data.crowd_benchmark && data.crowd_benchmark.matched_count > 0 && (
        <div className="card card-ink-border section">
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 6 }}>
            <h2 className="card-title" style={{ margin: 0 }}>
              <BarChart3 size={18} color="var(--accent)" /> IMDb vs. Letterboxd Benchmark
            </h2>
            <span className="badge badge-accent">
              {data.crowd_benchmark.leans_toward === 'Balanced'
                ? 'Balanced Taste'
                : `Team ${data.crowd_benchmark.leans_toward}`}
            </span>
          </div>
          <p className="card-sub">
            Squad avg <strong>{data.crowd_benchmark.avg_squad_rating}★</strong> vs. IMDb{' '}
            <strong>{data.crowd_benchmark.avg_imdb_rating}★</strong> ({data.crowd_benchmark.imdb_match_pct}% match) and Letterboxd{' '}
            <strong>{data.crowd_benchmark.avg_letterboxd_rating}★</strong> ({data.crowd_benchmark.letterboxd_match_pct}% match) across{' '}
            {data.crowd_benchmark.matched_count} catalog-matched ratings.
          </p>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Avg</th>
                  <th>IMDb Match</th>
                  <th>Letterboxd Match</th>
                  <th>Leans Toward</th>
                </tr>
              </thead>
              <tbody>
                {data.crowd_benchmark.per_user.map((row) => (
                  <tr key={row.user_id}>
                    <td style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                      {row.avatar} {row.display_name}
                    </td>
                    <td className="star-text">{row.avg_user}★</td>
                    <td className="mono">{row.matched_count > 0 ? `${row.imdb_match_pct}%` : '—'}</td>
                    <td className="mono">{row.matched_count > 0 ? `${row.letterboxd_match_pct}%` : '—'}</td>
                    <td>
                      <span className={`badge ${row.leans_toward === 'Balanced' ? '' : 'badge-accent'}`}>
                        {row.leans_toward}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Monthly Watch Rhythm */}
      <div className="card card-ink-border section">
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <h2 className="card-title">
              <Calendar size={18} color="var(--accent)" /> Monthly Activity
            </h2>
            <p className="card-sub" style={{ marginBottom: 8 }}>
              Total films logged by month{visibleMonths.length < monthlyTotals.length ? ` (showing latest ${visibleMonths.length} of ${monthlyTotals.length})` : ''}.
            </p>
          </div>
          {monthlyTotals.length > 14 && (
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                className={`btn btn-sm ${monthWindow === 'recent' ? 'btn-primary' : ''}`}
                onClick={() => setMonthWindow('recent')}
              >
                Recent 12
              </button>
              <button
                className={`btn btn-sm ${monthWindow === 'all' ? 'btn-primary' : ''}`}
                onClick={() => setMonthWindow('all')}
              >
                All ({monthlyTotals.length})
              </button>
            </div>
          )}
        </div>

        {visibleMonths.length === 0 ? (
          <div className="empty-state">No dated watch logs available yet.</div>
        ) : (
          <div style={{ width: '100%', overflowX: 'auto' }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: `repeat(${visibleMonths.length}, minmax(26px, 1fr))`,
                gap: 6,
                alignItems: 'end',
                height: 185,
                paddingTop: 18,
              }}
            >
              {visibleMonths.map(([month, count]) => {
                const pct = Math.round((count / maxMonthWatches) * 100)
                const label = multiYear ? month.slice(2) : month.slice(5)
                return (
                  <div key={month} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, height: '100%', justifyContent: 'flex-end' }}>
                    <span className="mono" style={{ fontSize: '0.76rem', color: 'var(--accent-text)', fontWeight: 700 }}>{count}</span>
                    <div
                      style={{
                        width: '100%',
                        maxWidth: 44,
                        height: `${Math.max(12, pct)}%`,
                        borderRadius: '8px 8px 3px 3px',
                        background: pct >= 75 ? 'var(--accent)' : 'var(--bg-inverse)',
                        border: '1px solid var(--border-strong)',
                      }}
                    />
                    <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{label}</span>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
