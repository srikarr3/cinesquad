import { useMemo, useState } from 'react'
import { Clapperboard, Flame, Globe, MessageSquareQuote, Popcorn, RefreshCw, Trophy, Zap } from 'lucide-react'
import type { SquadLakehouse, UserStat } from '../types'
import ReviewText from './ReviewText'

interface Props {
  data: SquadLakehouse
  points: number
  streak: number
  onResolvePred: (won: boolean, delta: number, message: string) => void
  onAwardPoints: (delta: number, message: string) => void
}

interface CustomPred {
  id: string
  question: string
  side: 'YES' | 'NO'
  stake: number
  status: 'open' | 'won' | 'lost'
}

export default function PartyArena({ data, points, streak, onResolvePred, onAwardPoints }: Props) {
  const [gameMode, setGameMode] = useState<'guess-rating' | 'squad-imdb' | 'review-roast' | 'movie-night' | 'custom-pred'>('guess-rating')

  // Live accuracy tracker
  const [predsTotal, setPredsTotal] = useState(0)
  const [predsWon, setPredsWon] = useState(0)

  // Mode 1: Dynamic-odds Rate Preds
  const [grIndex, setGrIndex] = useState(0)
  const [stake, setStake] = useState(50)
  const [grResult, setGrResult] = useState<{ won: boolean; text: string } | null>(null)

  // Mode 2: Squad vs IMDb Hot Take Pred
  const [siIndex, setSiIndex] = useState(0)
  const [siResult, setSiResult] = useState<{ won: boolean; text: string } | null>(null)

  // Mode 3: Who Wrote This Review?
  const [rrIndex, setRrIndex] = useState(0)
  const [rrResult, setRrResult] = useState<{ won: boolean; text: string } | null>(null)

  // Mode 4: Movie Night Compromise
  const [presentIds, setPresentIds] = useState<string[]>(() => data.user_stats.map((u) => u.user_id))

  // Mode 5: Live Custom Hangout Preds
  const [customQuestion, setCustomQuestion] = useState('')
  const [customSide, setCustomSide] = useState<'YES' | 'NO'>('YES')
  const [customStake, setCustomStake] = useState(50)
  const [customPreds, setCustomPreds] = useState<CustomPred[]>([
    { id: 'cp-1', question: 'Everyone finishes tonight’s pick without checking phones', side: 'YES', stake: 50, status: 'open' },
  ])

  // Cozy Room Perks
  const [unlockedPerks, setUnlockedPerks] = useState<string[]>([])

  const userMap = useMemo(() => {
    const m = new Map<string, UserStat>()
    data.user_stats.forEach((u) => m.set(u.user_id, u))
    return m
  }, [data.user_stats])

  const recordPred = (won: boolean, delta: number, msg: string) => {
    setPredsTotal((n) => n + 1)
    if (won) setPredsWon((n) => n + 1)
    onResolvePred(won, delta, msg)
  }

  const grList = data.games.guess_rating
  const grRound = grList.length ? grList[grIndex % grList.length] : null

  // Compute smart odds from friend harshness + global rating
  const grOdds = useMemo(() => {
    if (!grRound) return { expected: 3.8, overMult: 1.8, underMult: 1.8, harshHint: '' }
    const u = userMap.get(grRound.user_id)
    const harsh = u?.harshness_index ?? 0
    const expected = Number((grRound.global_rating + harsh).toFixed(2))
    // Higher expected rating -> Over 4.0 is favorite (lower mult), Under 4.0 is underdog (higher mult)
    const probOver = Math.max(0.22, Math.min(0.78, 0.5 + (expected - 3.85) * 0.35))
    const overMult = Number(Math.max(1.3, Math.min(3.2, 0.95 / probOver)).toFixed(1))
    const underMult = Number(Math.max(1.3, Math.min(3.2, 0.95 / (1 - probOver))).toFixed(1))
    const harshHint =
      harsh <= -0.25
        ? `${u?.display_name} scores ${harsh}★ stricter than IMDb`
        : harsh >= 0.2
          ? `${u?.display_name} scores +${harsh}★ higher than IMDb`
          : `${u?.display_name} tracks close to IMDb (${harsh >= 0 ? '+' : ''}${harsh}★)`
    return { expected, overMult, underMult, harshHint }
  }, [grRound, userMap])

  const handleRatingPred = (choice: 'over' | 'under') => {
    if (!grRound || grResult) return
    const safeStake = Math.min(stake, Math.max(points, 10))
    const isOver = grRound.actual_rating >= 4.0
    const won = (choice === 'over' && isOver) || (choice === 'under' && !isOver)
    const baseMult = choice === 'over' ? grOdds.overMult : grOdds.underMult
    const streakBonus = Math.min(streak, 4) * 0.15
    const delta = won ? Math.round(safeStake * (baseMult + streakBonus)) : -safeStake
    const who = userMap.get(grRound.user_id)?.display_name ?? grRound.user_id
    const msg = won
      ? `Nailed it! ${who} rated “${grRound.title}” ${grRound.actual_rating}★ (+${delta} pts)`
      : `Plot twist! ${who} gave “${grRound.title}” ${grRound.actual_rating}★ (${delta} pts)`
    setGrResult({ won, text: msg })
    recordPred(won, delta, msg)
  }

  // Squad vs IMDb dataset
  const squadVsImdbRounds = useMemo(() => {
    const byMovie = new Map<string, { title: string; year: number; director: string; genre: string; global: number; ratings: number[] }>()
    data.all_watches.forEach((w) => {
      if (w.rating === null) return
      const cur = byMovie.get(w.movie_key) ?? {
        title: w.title,
        year: w.year,
        director: w.director,
        genre: w.primary_genre,
        global: w.global_rating,
        ratings: [],
      }
      cur.ratings.push(w.rating)
      byMovie.set(w.movie_key, cur)
    })
    return [...byMovie.entries()]
      .map(([key, item]) => {
        const squadAvg = Number((item.ratings.reduce((a, b) => a + b, 0) / item.ratings.length).toFixed(2))
        const diff = Number((squadAvg - item.global).toFixed(2))
        return { key, ...item, squadAvg, diff }
      })
      .filter((r) => Math.abs(r.diff) >= 0.2)
      .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
  }, [data.all_watches])

  const siRound = squadVsImdbRounds.length ? squadVsImdbRounds[siIndex % squadVsImdbRounds.length] : null

  const handleSquadVsImdb = (guess: 'higher' | 'lower') => {
    if (!siRound || siResult) return
    const won = (guess === 'higher' && siRound.diff >= 0) || (guess === 'lower' && siRound.diff < 0)
    const delta = won ? 85 : -30
    const dirLabel = siRound.diff >= 0 ? 'HIGHER' : 'LOWER'
    const msg = won
      ? `Right call! Squad rated “${siRound.title}” ${siRound.squadAvg}★ vs IMDb ${siRound.global}★ (+${delta} pts)`
      : `Actually ${dirLabel}! Squad ${siRound.squadAvg}★ vs IMDb ${siRound.global}★ (${delta} pts)`
    setSiResult({ won, text: msg })
    recordPred(won, delta, msg)
  }

  const rrList = data.games.review_roast
  const rrRound = rrList.length ? rrList[rrIndex % rrList.length] : null

  const handleReviewGuess = (guessedUserId: string) => {
    if (!rrRound || rrResult) return
    const won = guessedUserId === rrRound.actual_user_id
    const actualName = userMap.get(rrRound.actual_user_id)?.display_name ?? rrRound.actual_user_id
    const delta = won ? 90 : 15
    const msg = won
      ? `Spot on! ${actualName} wrote that review for “${rrRound.title}” (+${delta} pts)`
      : `${actualName} wrote that one! (+15 participation pts)`
    setRrResult({ won, text: msg })
    recordPred(won, delta, msg)
  }

  const handleSoloReviewRatingGuess = (choice: 'over' | 'under') => {
    if (!rrRound || rrResult || rrRound.rating === null) return
    const won = (choice === 'over' && rrRound.rating >= 4.0) || (choice === 'under' && rrRound.rating < 4.0)
    const delta = won ? 75 : 10
    const msg = won
      ? `Good memory! You gave “${rrRound.title}” ${rrRound.rating}★ (+${delta} pts)`
      : `You actually gave “${rrRound.title}” ${rrRound.rating}★ (+10 pts)`
    setRrResult({ won, text: msg })
    recordPred(won, delta, msg)
  }

  const createCustomPred = () => {
    const q = customQuestion.trim()
    if (!q) return
    const item: CustomPred = {
      id: `cp-${Date.now()}`,
      question: q,
      side: customSide,
      stake: customStake,
      status: 'open',
    }
    setCustomPreds((prev) => [item, ...prev])
    setCustomQuestion('')
    onAwardPoints(0, `Live pred opened: “${q}”`)
  }

  const resolveCustomPred = (id: string, outcome: 'YES' | 'NO') => {
    const target = customPreds.find((p) => p.id === id)
    if (!target || target.status !== 'open') return
    const won = target.side === outcome
    const delta = won ? Math.round(target.stake * 1.9) : -target.stake
    setCustomPreds((prev) => prev.map((p) => (p.id === id ? { ...p, status: won ? 'won' : 'lost' } : p)))
    recordPred(
      won,
      delta,
      won ? `Custom pred hit (${outcome})! +${delta} pts` : `Custom pred missed (${outcome}) (${delta} pts)`,
    )
  }

  const buyPerk = (id: string, cost: number, label: string) => {
    if (unlockedPerks.includes(id)) return
    if (points < cost) {
      onAwardPoints(0, `Need ${cost} pts for ${label} — win a pred or grab a free refill!`)
      return
    }
    setUnlockedPerks((prev) => [...prev, id])
    onAwardPoints(-cost, `Activated ${label} for tonight’s room!`)
  }

  const togglePresent = (uid: string) => {
    setPresentIds((prev) =>
      prev.includes(uid) ? (prev.length > 1 ? prev.filter((id) => id !== uid) : prev) : [...prev, uid],
    )
  }

  const dynamicPicks = useMemo(() => {
    return [...data.movie_night_picks]
      .map((p) => {
        const fits = presentIds.map((uid) => p.per_user_fit[uid] ?? 70)
        const minF = Math.min(...fits)
        const avgF = fits.reduce((a, b) => a + b, 0) / fits.length
        const wlMatches = p.watchlist_users.filter((u) => presentIds.includes(u)).length
        const score = Number((0.45 * minF + 0.35 * avgF + wlMatches * 5 + p.global_rating * 3).toFixed(1))
        return { ...p, dynamicScore: score, dynamicAvgFit: Math.round(avgF) }
      })
      .sort((a, b) => b.dynamicScore - a.dynamicScore)
      .slice(0, 4)
  }, [data.movie_night_picks, presentIds])

  const hitRatePct = predsTotal > 0 ? Math.round((predsWon / predsTotal) * 100) : null

  return (
    <div className="section">
      {/* Mode Header */}
      <div className="card card-ink-border" style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 14 }}>
          <div>
            <h2 className="card-title" style={{ fontSize: '1.25rem' }}>
              <Trophy size={19} color="var(--accent)" /> Preds &amp; Party Games
            </h2>
            <p className="card-sub" style={{ marginBottom: 0 }}>
              Odds adapt to each friend’s rating strictness—build streaks and spend points on room perks.
            </p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <span className="points-pill">✨ {points} pts</span>
            <span className="badge badge-ink">🔥 {streak}× Streak</span>
            {hitRatePct !== null && (
              <span className="badge badge-accent">🎯 {hitRatePct}% Accuracy ({predsWon}/{predsTotal})</span>
            )}
            {points < 100 && (
              <button className="btn btn-sm btn-primary" onClick={() => onAwardPoints(250, 'Free Vibe Refill! +250 pts')}>
                +250 Free Refill
              </button>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
          <button className={`btn btn-sm ${gameMode === 'guess-rating' ? 'btn-primary' : ''}`} onClick={() => setGameMode('guess-rating')}>
            <Flame size={15} /> Rate Preds
          </button>
          <button className={`btn btn-sm ${gameMode === 'squad-imdb' ? 'btn-primary' : ''}`} onClick={() => setGameMode('squad-imdb')}>
            <Globe size={15} /> Squad vs. IMDb
          </button>
          <button className={`btn btn-sm ${gameMode === 'review-roast' ? 'btn-primary' : ''}`} onClick={() => setGameMode('review-roast')}>
            <MessageSquareQuote size={15} /> Review Roast
          </button>
          <button className={`btn btn-sm ${gameMode === 'movie-night' ? 'btn-primary' : ''}`} onClick={() => setGameMode('movie-night')}>
            <Clapperboard size={15} /> Movie Night Picker
          </button>
          <button className={`btn btn-sm ${gameMode === 'custom-pred' ? 'btn-primary' : ''}`} onClick={() => setGameMode('custom-pred')}>
            <Zap size={15} /> Custom Pred
          </button>
        </div>
      </div>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        {/* Main Game Stage */}
        <div>
          {gameMode === 'guess-rating' && (
            grRound ? (
              <div className="card card-ink-border" style={{ borderTop: '5px solid var(--accent)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <span className="badge badge-accent">Rate Pred #{grIndex + 1}</span>
                  <span className="brand-sub">{grRound.hint}</span>
                </div>

                <h3 className="serif" style={{ fontSize: '2.1rem', margin: '6px 0 4px', fontWeight: 400 }}>
                  {grRound.title} ({grRound.year})
                </h3>
                <p style={{ color: 'var(--text-secondary)', marginTop: 0 }}>
                  Dir. {grRound.director} · IMDb Avg: <strong>{grRound.global_rating}★</strong>
                </p>
                <div className="review-quote" style={{ marginBottom: 16 }}>
                  “{grRound.tagline}”
                </div>

                <div style={{ padding: 16, borderRadius: 14, background: 'var(--bg-recessed)', border: '1px solid var(--border-hairline)' }}>
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>
                    What did{' '}
                    <span style={{ color: 'var(--accent-text)' }}>
                      {userMap.get(grRound.user_id)?.avatar} {userMap.get(grRound.user_id)?.display_name}
                    </span>{' '}
                    rate this film?
                  </div>
                  <div className="brand-sub" style={{ marginBottom: 12 }}>
                    Scout note: {grOdds.harshHint}
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 14 }}>
                    <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontWeight: 600 }}>Stake:</span>
                    {[25, 50, 100].map((amt) => (
                      <button
                        key={amt}
                        className={`btn btn-sm ${stake === amt ? 'btn-ink' : ''}`}
                        onClick={() => setStake(amt)}
                        disabled={!!grResult}
                      >
                        {amt} pts
                      </button>
                    ))}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <button className="btn btn-primary" disabled={!!grResult} onClick={() => handleRatingPred('over')}>
                      ⭐ 4.0★+ ({grOdds.overMult}×)
                    </button>
                    <button className="btn btn-ink" disabled={!!grResult} onClick={() => handleRatingPred('under')}>
                      🍿 Under 4.0★ ({grOdds.underMult}×)
                    </button>
                  </div>

                  {grResult && (
                    <div className={`feedback-banner ${grResult.won ? 'feedback-win' : 'feedback-loss'}`}>
                      <span>{grResult.text}</span>
                      <button
                        className="btn btn-sm"
                        onClick={() => {
                          setGrResult(null)
                          setGrIndex((i) => i + 1)
                        }}
                      >
                        <RefreshCw size={14} /> Next
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="empty-state">No rated films available for prediction rounds yet.</div>
            )
          )}

          {gameMode === 'squad-imdb' && (
            siRound ? (
              <div className="card card-ink-border" style={{ borderTop: '5px solid var(--accent)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <span className="badge badge-accent">Hot Take #{siIndex + 1}</span>
                  <span className="brand-sub">{siRound.genre} · {siRound.ratings.length} log(s)</span>
                </div>
                <h3 className="serif" style={{ fontSize: '2.1rem', margin: '6px 0 4px', fontWeight: 400 }}>
                  {siRound.title} ({siRound.year})
                </h3>
                <p style={{ color: 'var(--text-secondary)', marginTop: 0 }}>
                  Dir. {siRound.director} · IMDb / Global Rating: <strong>{siRound.global}★</strong>
                </p>

                <div style={{ padding: 16, borderRadius: 14, background: 'var(--bg-recessed)', border: '1px solid var(--border-hairline)', marginTop: 14 }}>
                  <div style={{ fontWeight: 700, marginBottom: 12 }}>
                    Did {data.user_stats.length === 1 ? data.user_stats[0].display_name : 'the Squad'} rate this HIGHER or LOWER than IMDb’s {siRound.global}★?
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <button className="btn btn-primary" disabled={!!siResult} onClick={() => handleSquadVsImdb('higher')}>
                      📈 Higher (+85 pts)
                    </button>
                    <button className="btn btn-ink" disabled={!!siResult} onClick={() => handleSquadVsImdb('lower')}>
                      📉 Lower (+85 pts)
                    </button>
                  </div>

                  {siResult && (
                    <div className={`feedback-banner ${siResult.won ? 'feedback-win' : 'feedback-loss'}`}>
                      <span>{siResult.text}</span>
                      <button
                        className="btn btn-sm"
                        onClick={() => {
                          setSiResult(null)
                          setSiIndex((i) => i + 1)
                        }}
                      >
                        <RefreshCw size={14} /> Next
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="empty-state">Rate more catalog films to unlock Squad vs. IMDb hot-take rounds.</div>
            )
          )}

          {gameMode === 'review-roast' && (
            rrRound ? (
              <div className="card card-ink-border" style={{ borderTop: '5px solid var(--accent)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <span className="badge badge-ink">Review #{rrIndex + 1}</span>
                  <span className="star-text">
                    {data.user_stats.length === 1 ? 'Guess Rating' : rrRound.rating ? `${rrRound.rating}★` : 'Unrated'}
                  </span>
                </div>
                <h3 className="serif" style={{ fontSize: '1.9rem', margin: '6px 0 12px', fontWeight: 400 }}>
                  {rrRound.title} ({rrRound.year})
                </h3>
                <div
                  style={{
                    padding: '18px 20px',
                    borderRadius: 14,
                    background: 'var(--bg-recessed)',
                    border: '1.5px solid var(--border-strong)',
                    fontSize: '1.02rem',
                    lineHeight: 1.55,
                    fontStyle: 'italic',
                    marginBottom: 16,
                  }}
                >
                  <ReviewText text={rrRound.review_text} limit={220} />
                </div>

                {data.user_stats.length > 1 ? (
                  <>
                    <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginBottom: 10 }}>
                      Who wrote this review? (+90 pts if right)
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10 }}>
                      {data.user_stats.map((u) => (
                        <button
                          key={u.user_id}
                          className="btn"
                          disabled={!!rrResult}
                          onClick={() => handleReviewGuess(u.user_id)}
                        >
                          {u.avatar} {u.display_name}
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <>
                    <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginBottom: 10 }}>
                      Solo Flashback: What star rating did you give this review?
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <button className="btn btn-primary" disabled={!!rrResult} onClick={() => handleSoloReviewRatingGuess('over')}>
                        ⭐ 4.0★ or Higher
                      </button>
                      <button className="btn btn-ink" disabled={!!rrResult} onClick={() => handleSoloReviewRatingGuess('under')}>
                        🍿 Under 4.0★
                      </button>
                    </div>
                  </>
                )}

                {rrResult && (
                  <div className={`feedback-banner ${rrResult.won ? 'feedback-win' : 'feedback-loss'}`}>
                    <span>{rrResult.text}</span>
                    <button
                      className="btn btn-sm"
                      onClick={() => {
                        setRrResult(null)
                        setRrIndex((i) => i + 1)
                      }}
                    >
                      <RefreshCw size={14} /> Next
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="empty-state">No written reviews found in the current dataset.</div>
            )
          )}

          {gameMode === 'movie-night' && (
            <div className="card card-ink-border">
              <h3 className="card-title">
                <Clapperboard size={18} color="var(--accent)" /> Who’s Watching Tonight?
              </h3>
              <p className="card-sub">
                Pick who’s in the room to rank the best unwatched films for everyone.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
                {data.user_stats.map((u) => {
                  const active = presentIds.includes(u.user_id)
                  return (
                    <button
                      key={u.user_id}
                      className={`btn btn-sm ${active ? 'btn-primary' : ''}`}
                      onClick={() => togglePresent(u.user_id)}
                    >
                      {u.avatar} {u.display_name}
                    </button>
                  )
                })}
              </div>

              {dynamicPicks.length === 0 ? (
                <div className="empty-state">No overlapping unwatched recommendations found.</div>
              ) : (
                <div style={{ display: 'grid', gap: 12 }}>
                  {dynamicPicks.map((p, idx) => (
                    <div
                      key={p.movie_key}
                      style={{
                        padding: 14,
                        borderRadius: 12,
                        background: 'var(--bg-recessed)',
                        border: idx === 0 ? '2px solid var(--accent)' : '1px solid var(--border-hairline)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                        <div>
                          <div style={{ fontWeight: 800, fontSize: '1.02rem' }}>
                            #{idx + 1} {p.title} <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>({p.year})</span>
                          </div>
                          <div className="brand-sub">
                            {p.director} · {p.genres} · {p.runtime_min}m
                          </div>
                        </div>
                        <span className="badge badge-accent">{p.dynamicAvgFit}% Fit</span>
                      </div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: 8 }}>{p.reason}</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                        {presentIds.map((uid) => (
                          <span key={uid} className="badge">
                            {userMap.get(uid)?.avatar} {userMap.get(uid)?.display_name}: {p.per_user_fit[uid] ?? 75}%
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {gameMode === 'custom-pred' && (
            <div className="card card-ink-border">
              <h3 className="card-title">
                <Zap size={18} color="var(--accent)" /> Live Hangout Preds
              </h3>
              <p className="card-sub">
                Create a live Yes/No prediction while hanging out and settle it once it happens.
              </p>

              <div style={{ display: 'grid', gap: 10, padding: 14, borderRadius: 12, background: 'var(--bg-recessed)', marginBottom: 16 }}>
                <input
                  className="input"
                  placeholder="e.g. Will someone fall asleep before the twist?"
                  value={customQuestion}
                  onChange={(e) => setCustomQuestion(e.target.value)}
                />
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                  <button type="button" className={`btn btn-sm ${customSide === 'YES' ? 'btn-primary' : ''}`} onClick={() => setCustomSide('YES')}>
                    Pick YES
                  </button>
                  <button type="button" className={`btn btn-sm ${customSide === 'NO' ? 'btn-ink' : ''}`} onClick={() => setCustomSide('NO')}>
                    Pick NO
                  </button>
                  <select aria-label="Custom pred stake" value={customStake} onChange={(e) => setCustomStake(Number(e.target.value))}>
                    <option value={25}>25 pts</option>
                    <option value={50}>50 pts</option>
                    <option value={100}>100 pts</option>
                  </select>
                  <button type="button" className="btn btn-sm btn-primary" onClick={createCustomPred} disabled={!customQuestion.trim()}>
                    Open Pred
                  </button>
                </div>
              </div>

              <div style={{ display: 'grid', gap: 10 }}>
                {customPreds.map((cp) => (
                  <div
                    key={cp.id}
                    style={{
                      padding: 12,
                      borderRadius: 12,
                      background: 'var(--bg-recessed)',
                      border: '1px solid var(--border-hairline)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <strong style={{ fontSize: '0.92rem' }}>{cp.question}</strong>
                      <span className="badge badge-accent">{cp.side} · {cp.stake} pts</span>
                    </div>
                    {cp.status === 'open' ? (
                      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                        <button className="btn btn-sm btn-primary" onClick={() => resolveCustomPred(cp.id, 'YES')}>
                          Settle YES
                        </button>
                        <button className="btn btn-sm btn-ink" onClick={() => resolveCustomPred(cp.id, 'NO')}>
                          Settle NO
                        </button>
                      </div>
                    ) : (
                      <div className="brand-sub" style={{ marginTop: 8, fontWeight: 700 }}>
                        {cp.status === 'won' ? '✅ Won' : '❌ Missed'}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Cozy Room Perks */}
        <div className="card card-ink-border">
          <h3 className="card-title">
            <Popcorn size={18} color="var(--accent)" /> Room Perks
          </h3>
          <p className="card-sub">
            Spend points from preds and games on fun badges for tonight.
          </p>

          <div style={{ display: 'grid', gap: 10 }}>
            {[
              { id: 'campfire', icon: '🔥', title: 'Midnight Campfire', cost: 100, desc: 'Lights up the cozy room badge.' },
              { id: 'rain', icon: '🌧️', title: 'Rainy Theater Mode', cost: 150, desc: 'Sets late-night double-feature vibes.' },
              { id: 'crown', icon: '👑', title: 'Golden Projector Crown', cost: 250, desc: 'Grants veto power on tonight’s pick.' },
            ].map((perk) => {
              const owned = unlockedPerks.includes(perk.id)
              return (
                <div
                  key={perk.id}
                  style={{
                    padding: '12px 14px',
                    borderRadius: 12,
                    background: owned ? 'var(--accent-soft)' : 'var(--bg-recessed)',
                    border: owned ? '1.5px solid var(--accent)' : '1px solid var(--border-hairline)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                      {perk.icon} {perk.title}
                    </div>
                    <div className="brand-sub">{perk.desc}</div>
                  </div>
                  <button
                    className={`btn btn-sm ${owned ? 'btn-ink' : 'btn-primary'}`}
                    disabled={owned}
                    onClick={() => buyPerk(perk.id, perk.cost, perk.title)}
                  >
                    {owned ? 'Active ✓' : `${perk.cost} pts`}
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
