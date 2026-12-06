import { useEffect, useMemo, useState } from 'react'
import { Flame, Film, Share2, Sparkles, Upload } from 'lucide-react'
import type { SquadLakehouse, UserStat } from '../types'
import ReviewText from './ReviewText'

interface Props {
  data: SquadLakehouse
  kudosRemaining: number
  kudosLimit: number
  onSendKudos: () => void
  onOpenGames: () => void
  onOpenUpload: () => void
  onCompareWithCritics?: () => void
  onShareSquad?: () => void
}

export function renderStars(rating: number | null): string {
  if (rating === null || Number.isNaN(rating)) return '—'
  const full = Math.floor(rating)
  const half = rating - full >= 0.5 ? '½' : ''
  return '★'.repeat(full) + half
}

export default function SquadOverview({
  data,
  kudosRemaining,
  kudosLimit,
  onSendKudos,
  onOpenGames,
  onOpenUpload,
  onCompareWithCritics,
  onShareSquad,
}: Props) {
  const [selectedUser, setSelectedUser] = useState<string>('all')
  const [showAllDiary, setShowAllDiary] = useState(false)

  useEffect(() => {
    setSelectedUser('all')
    setShowAllDiary(false)
  }, [data.meta.generated_at, data.user_stats])

  const userMap = useMemo(() => {
    const m = new Map<string, UserStat>()
    data.user_stats.forEach((u) => m.set(u.user_id, u))
    return m
  }, [data.user_stats])

  const totalHours = Math.round(
    data.user_stats.reduce((acc, u) => acc + u.total_minutes, 0) / 60,
  )

  const uniqueWatchedCount = useMemo(
    () => new Set(data.all_watches.map((w) => w.movie_key)).size,
    [data.all_watches],
  )

  const topTrendsetter = useMemo(() => {
    const counts = new Map<string, number>()
    data.influence_graph.forEach((e) => {
      counts.set(e.influencer_id, (counts.get(e.influencer_id) ?? 0) + e.influenced_count)
    })
    const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]
    if (!best) return null
    return {
      user: userMap.get(best[0]),
      count: best[1],
    }
  }, [data.influence_graph, userMap])

  const topDisagreement = data.spicy_disagreements[0]
  const topTwin = data.taste_similarity[0]
  const soloImdb = data.solo_imdb
  const topSoloSplit = soloImdb?.splits[0]

  const allFilteredWatches = useMemo(() => {
    if (selectedUser === 'all') return data.all_watches
    return data.all_watches.filter((w) => w.user_id === selectedUser)
  }, [data.all_watches, selectedUser])

  const filteredWatches = useMemo(
    () => (showAllDiary ? allFilteredWatches.slice(0, 200) : allFilteredWatches.slice(0, 18)),
    [allFilteredWatches, showAllDiary],
  )

  return (
    <div>
      {/* Editorial Opener */}
      <section className="editorial-opener section">
        <div className="masthead-card">
          <div>
            <span className="badge badge-accent">
              <Sparkles size={12} />{' '}
              {data.meta.mode === 'demo'
                ? 'Demo Squad'
                : soloImdb
                  ? 'Solo vs. IMDb Mode'
                  : 'Your Squad'}
            </span>
            <h1 className="hero-title serif">
              {data.meta.squad_name}:{' '}
              <span style={{ color: 'var(--accent)', fontStyle: 'italic' }}>Taste</span> &amp; Highlights.
            </h1>
            <p className="hero-desc">
              {soloImdb
                ? 'Compare your ratings against global IMDb scores, export your Wrapped, or add a friend’s ZIP anytime.'
                : 'See each friend’s rating style, compare your biggest disagreements, and play quick games from your watch history.'}
            </p>
          </div>

          <div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 20 }}>
              <button className="btn btn-primary" onClick={onOpenGames}>
                <Flame size={15} /> Play Preds &amp; Games
              </button>
              <button className="btn" onClick={onOpenUpload}>
                <Upload size={15} /> {soloImdb ? 'Add Friend ZIP' : 'Upload ZIPs'}
              </button>
              {onShareSquad && (
                <button className="btn" onClick={onShareSquad}>
                  <Share2 size={15} /> Share Link
                </button>
              )}
              {soloImdb && onCompareWithCritics && (
                <button className="btn" onClick={onCompareWithCritics}>
                  🎭 Compare vs. Critics
                </button>
              )}
              <button
                className="btn btn-ink"
                disabled={kudosRemaining <= 0}
                onClick={onSendKudos}
              >
                {kudosRemaining > 0
                  ? `🍿 Send Kudos (+25 · ${kudosRemaining}/${kudosLimit})`
                  : `🍿 Kudos Sent (${kudosLimit}/${kudosLimit})`}
              </button>
            </div>

            <div className="pulse-strip">
              <span className="pulse-item">
                <strong>{data.all_watches.length}</strong> logs
              </span>
              <span className="pulse-item">
                <strong>{totalHours}</strong> hrs
              </span>
              <span className="pulse-item">
                <strong>{uniqueWatchedCount}</strong> unique films
              </span>
              <span className="pulse-item">
                <strong>
                  {soloImdb
                    ? (soloImdb.matched_count > 0 ? `${soloImdb.agreement_pct}%` : '—')
                    : topTwin
                      ? `${topTwin.similarity_pct}%`
                      : '—'}
                </strong>{' '}
                {soloImdb ? 'IMDb match' : 'top match'}
              </span>
              {soloImdb && soloImdb.matched_count > 0 && (
                <span className="pulse-item">
                  <strong>{soloImdb.letterboxd_agreement_pct ?? soloImdb.agreement_pct}%</strong> Letterboxd match
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Spotlight Card */}
        <aside className="spotlight-card" aria-label="Squad highlight">
          <div>
            <span
              className="badge"
              style={{
                background: 'rgba(217, 84, 30, 0.22)',
                color: '#F68D61',
                borderColor: 'rgba(217, 84, 30, 0.5)',
              }}
            >
              {soloImdb ? 'Biggest Split vs. IMDb' : 'Biggest Split'}
            </span>

            <h2 className="serif" style={{ fontSize: '2rem', margin: '12px 0 8px', lineHeight: 1.08, fontWeight: 400 }}>
              {soloImdb && topSoloSplit
                ? `“${topSoloSplit.title}” (${topSoloSplit.gap}★ gap vs. IMDb)`
                : topDisagreement
                  ? `“${topDisagreement.title}” (${topDisagreement.rating_spread}★ gap)`
                  : 'Your squad agrees on everything so far.'}
            </h2>

            {soloImdb && topSoloSplit ? (
              <div style={{ display: 'grid', gap: 8, marginTop: 14 }}>
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'rgba(243, 238, 227, 0.08)',
                    border: '1px solid rgba(243, 238, 227, 0.16)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', fontWeight: 700 }}>
                    <span>{data.user_stats[0]?.avatar} {data.user_stats[0]?.display_name}</span>
                    <span style={{ color: '#F68D61' }}>{renderStars(topSoloSplit.user_rating)} ({topSoloSplit.user_rating}★)</span>
                  </div>
                  {topSoloSplit.review_text && (
                    <div style={{ fontSize: '0.8rem', opacity: 0.88, marginTop: 4, fontStyle: 'italic' }}>
                      <ReviewText text={topSoloSplit.review_text} limit={120} inverted />
                    </div>
                  )}
                </div>
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'rgba(243, 238, 227, 0.08)',
                    border: '1px solid rgba(243, 238, 227, 0.16)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '0.84rem',
                    fontWeight: 700,
                  }}
                >
                  <span>🌐 IMDb / World Avg</span>
                  <span style={{ color: '#F68D61' }}>{renderStars(topSoloSplit.global_rating)} ({topSoloSplit.global_rating}★)</span>
                </div>
              </div>
            ) : (
              topDisagreement && (
                <div style={{ display: 'grid', gap: 8, marginTop: 14 }}>
                  {topDisagreement.takes.slice(0, 2).map((t) => {
                    const u = userMap.get(t.user_id)
                    return (
                      <div
                        key={t.user_id}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 10,
                          background: 'rgba(243, 238, 227, 0.08)',
                          border: '1px solid rgba(243, 238, 227, 0.16)',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', fontWeight: 700 }}>
                          <span>{u?.avatar} {u?.display_name ?? t.user_id}</span>
                          <span style={{ color: '#F68D61' }}>{renderStars(t.rating)} ({t.rating}★)</span>
                        </div>
                        {t.review_text && (
                          <div style={{ fontSize: '0.8rem', opacity: 0.88, marginTop: 4, fontStyle: 'italic' }}>
                            <ReviewText text={t.review_text} limit={120} inverted />
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )
            )}
          </div>

          <div style={{ marginTop: 16, paddingTop: 12, borderTop: '1px solid rgba(243, 238, 227, 0.18)', fontSize: '0.82rem', opacity: 0.9 }}>
            {soloImdb ? (
              soloImdb.matched_count > 0 ? (
                <>
                  Your Avg: <strong style={{ color: '#F68D61' }}>{soloImdb.avg_user_rating}★</strong> · IMDb{' '}
                  <strong>{soloImdb.avg_imdb_rating}★</strong> · Letterboxd{' '}
                  <strong>{soloImdb.avg_letterboxd_rating ?? soloImdb.avg_imdb_rating}★</strong>
                </>
              ) : (
                <>Upload more classics or click Compare vs. Critics to unlock splits.</>
              )
            ) : (
              <>
                Top Trendsetter:{' '}
                <strong style={{ color: '#F68D61' }}>
                  {topTrendsetter?.user ? `${topTrendsetter.user.avatar} ${topTrendsetter.user.display_name}` : '—'}
                </strong>
                {topTrendsetter ? ` (${topTrendsetter.count} follow-on watches)` : ''}
              </>
            )}
          </div>
        </aside>
      </section>

      {/* Friend Archetype Cards */}
      <section className="section">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h2 style={{ margin: 0, fontSize: '1.2rem' }}>
            {data.user_stats.length === 1 ? 'Your Cinema Profile' : 'Friend Profiles'}
          </h2>
        </div>
        <div
          className={data.user_stats.length <= 2 ? 'grid-2' : 'grid-4'}
          style={data.user_stats.length === 1 ? { gridTemplateColumns: 'minmax(280px, 440px)' } : undefined}
        >
          {data.user_stats.map((u) => {
            const harshLabel =
              u.harshness_index <= -0.25
                ? `Strict (${u.harshness_index}★)`
                : u.harshness_index >= 0.2
                  ? `Generous (+${u.harshness_index}★)`
                  : `Balanced (${u.harshness_index >= 0 ? '+' : ''}${u.harshness_index}★)`
            return (
              <article className="card card-ink-border" key={u.user_id} style={{ borderTop: '4px solid var(--accent)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  <div>
                    <div style={{ fontSize: '1.12rem', fontWeight: 800 }}>
                      {u.avatar} {u.display_name}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--accent-text)', fontWeight: 700, marginTop: 2 }}>
                      {u.archetype}
                    </div>
                  </div>
                  <span className="badge">{u.total_watches} films</span>
                </div>
                <p className="card-sub" style={{ marginTop: 10, marginBottom: 12 }}>
                  {u.bio}
                </p>
                <div className="stat-row">
                  <span style={{ color: 'var(--text-muted)' }}>Avg Rating</span>
                  <span className="star-text">{u.avg_rating}★</span>
                </div>
                <div className="stat-row">
                  <span style={{ color: 'var(--text-muted)' }}>Style</span>
                  <span>{harshLabel}</span>
                </div>
                <div className="stat-row">
                  <span style={{ color: 'var(--text-muted)' }}>Top Pick</span>
                  <span>{u.favorite_genre} · {u.favorite_decade}</span>
                </div>
                <div className="stat-row">
                  <span style={{ color: 'var(--text-muted)' }}>
                    {u.secret_darling_director === 'Custom Mix' ? 'Five-Star Picks' : 'Favorite Dir.'}
                  </span>
                  <span style={{ fontWeight: 700 }}>
                    {u.secret_darling_director === 'Custom Mix'
                      ? `${u.five_star_count} films`
                      : u.secret_darling_director}
                  </span>
                </div>
              </article>
            )
          })}
        </div>
      </section>

      {/* Spicy Disagreements OR Solo vs IMDb Splits */}
      <section className="section">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h2 style={{ margin: 0, fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Flame size={18} color="var(--accent)" />{' '}
            {soloImdb ? 'Your Biggest Splits vs. IMDb' : 'Biggest Disagreements'}
          </h2>
        </div>
        {soloImdb ? (
          <div className="grid-2">
            {soloImdb.splits.slice(0, 4).map((s) => (
              <div className="card card-ink-border" key={s.movie_key}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.08rem' }}>
                      {s.title} <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>({s.year})</span>
                    </h3>
                    <div className="brand-sub">
                      {s.director === 'Independent / Uncataloged' ? `Letterboxd export · ${s.year}` : `${s.director} · ${s.primary_genre}`}
                    </div>
                  </div>
                  <span className="badge badge-accent">{s.gap}★ gap</span>
                </div>
                <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
                  <div className="stat-row">
                    <strong>{data.user_stats[0]?.display_name}</strong>
                    <span className="star-text">{renderStars(s.user_rating)} ({s.user_rating}★)</span>
                  </div>
                  <div className="stat-row">
                    <span>IMDb / World</span>
                    <span className="star-text">{renderStars(s.global_rating)} ({s.global_rating}★)</span>
                  </div>
                </div>
                {s.review_text && (
                  <div className="review-quote">
                    <ReviewText text={s.review_text} limit={140} />
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : data.spicy_disagreements.length === 0 ? (
          <div className="empty-state">
            Add another friend’s ZIP with shared films to compare disagreements.
          </div>
        ) : (
          <div className="grid-2">
            {data.spicy_disagreements.slice(0, 4).map((d) => (
              <div className="card card-ink-border" key={d.movie_key}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.08rem' }}>
                      {d.title} <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>({d.year})</span>
                    </h3>
                    <div className="brand-sub">
                      {d.director === 'Independent / Uncataloged'
                        ? `Letterboxd export · ${d.year}`
                        : `${d.director} · ${d.primary_genre}`}
                    </div>
                  </div>
                  <span className="badge badge-accent">{d.rating_spread}★ gap</span>
                </div>

                <div style={{ marginTop: 14, display: 'grid', gap: 10 }}>
                  {d.takes.map((t) => {
                    const u = userMap.get(t.user_id)
                    return (
                      <div
                        key={t.user_id}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 10,
                          background: 'var(--bg-recessed)',
                          border: '1px solid var(--border-hairline)',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontWeight: 700, fontSize: '0.86rem' }}>
                            {u?.avatar} {u?.display_name ?? t.user_id}
                          </span>
                          <span className="star-text">
                            {renderStars(t.rating)} ({t.rating}★)
                          </span>
                        </div>
                        {t.review_text && (
                          <div className="review-quote">
                            <ReviewText text={t.review_text} limit={140} />
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Squad Diary Stream */}
      <section className="section">
        <div className="card card-ink-border">
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 14 }}>
            <h2 className="card-title">
              <Film size={17} color="var(--accent)" /> Recent Diary &amp; Reviews
            </h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
              {data.user_stats.length > 1 && (
                <>
                  <button
                    className={`btn btn-sm ${selectedUser === 'all' ? 'btn-primary' : ''}`}
                    onClick={() => setSelectedUser('all')}
                  >
                    All Friends
                  </button>
                  {data.user_stats.map((u) => (
                    <button
                      key={u.user_id}
                      className={`btn btn-sm ${selectedUser === u.user_id ? 'btn-primary' : ''}`}
                      onClick={() => setSelectedUser(u.user_id)}
                    >
                      {u.avatar} {u.display_name}
                    </button>
                  ))}
                </>
              )}
              {allFilteredWatches.length > 18 && (
                <button
                  className={`btn btn-sm ${showAllDiary ? 'btn-ink' : ''}`}
                  onClick={() => setShowAllDiary((v) => !v)}
                >
                  {showAllDiary ? 'Show latest 18' : `Show all (${allFilteredWatches.length})`}
                </button>
              )}
            </div>
          </div>

          {filteredWatches.length === 0 ? (
            <div className="empty-state">
              <p style={{ margin: '0 0 10px' }}>No diary entries found for this filter.</p>
              <button className="btn btn-sm btn-primary" onClick={() => setSelectedUser('all')}>
                Show All Friends
              </button>
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Friend</th>
                    <th>Film</th>
                    <th>Rating</th>
                    <th>Review</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredWatches.map((w, idx) => {
                    const u = userMap.get(w.user_id)
                    return (
                      <tr key={`${w.user_id}-${w.movie_key}-${idx}`}>
                        <td className="mono" style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                          {w.watched_date}
                        </td>
                        <td style={{ whiteSpace: 'nowrap', fontWeight: 700 }}>
                          {u?.avatar} {u?.display_name ?? w.user_id}
                        </td>
                        <td>
                          <div style={{ fontWeight: 700 }}>
                            {w.title} <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>({w.year})</span>
                            {w.rewatch && <span className="badge" style={{ marginLeft: 8 }}>Rewatch</span>}
                            {w.is_batch_log && <span className="badge" style={{ marginLeft: 6 }}>Batch</span>}
                          </div>
                          <div className="brand-sub">
                            {w.director === 'Independent / Uncataloged'
                              ? `Letterboxd export · ${w.decade}`
                              : `${w.director} · ${w.country} · ${w.runtime_min}m`}
                          </div>
                        </td>
                        <td className="star-text" style={{ whiteSpace: 'nowrap' }}>
                          {renderStars(w.rating)} {w.rating ? `(${w.rating})` : ''}
                        </td>
                        <td style={{ maxWidth: 360, color: 'var(--text-secondary)' }}>
                          {w.review_text ? (
                            <ReviewText text={w.review_text} limit={130} />
                          ) : (
                            <span style={{ color: 'var(--text-muted)' }}>—</span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
