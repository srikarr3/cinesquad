import { useEffect, useMemo, useState } from 'react'
import {
  Clapperboard,
  Copy,
  Dices,
  Flame,
  Globe,
  MessageSquareQuote,
  Popcorn,
  RefreshCw,
  SkipForward,
  Trash2,
  Trophy,
  Zap,
} from 'lucide-react'
import type { SquadLakehouse, UserStat } from '../types'
import { encodeCustomPredShareDetails, type ShareablePredPayload } from '../utils/zipIngest'
import ReviewText from './ReviewText'

interface Props {
  data: SquadLakehouse
  points: number
  streak: number
  unlockedPerks: string[]
  activePerks: string[]
  perkRemaining: Record<string, number>
  justActivatedPerk: string | null
  incomingPred?: ShareablePredPayload | null
  onClearIncomingPred?: () => void
  onResolvePred: (won: boolean, delta: number, message: string) => void
  onAwardPoints: (delta: number, message: string) => void
  onBuyPerk: (id: string, cost: number, label: string) => void
  onTogglePerk: (id: string, label: string) => void
  onShareFallback?: (url: string) => void
}

interface CustomPred {
  id: string
  question: string
  author: string
  side: 'YES' | 'NO'
  stake: number
  status: 'open' | 'won' | 'lost'
}

const CUSTOM_PREDS_KEY = 'cinesquad_custom_preds_v1'

export default function PartyArena({
  data,
  points,
  streak,
  unlockedPerks,
  activePerks,
  perkRemaining,
  justActivatedPerk,
  incomingPred,
  onClearIncomingPred,
  onResolvePred,
  onAwardPoints,
  onBuyPerk,
  onTogglePerk,
  onShareFallback,
}: Props) {
  const [gameMode, setGameMode] = useState<'guess-rating' | 'squad-imdb' | 'review-roast' | 'movie-night' | 'custom-pred'>(
    () => (incomingPred ? 'custom-pred' : 'guess-rating'),
  )

  const [predsTotal, setPredsTotal] = useState(0)
  const [predsWon, setPredsWon] = useState(0)

  const [grIndex, setGrIndex] = useState(0)
  const [stake, setStake] = useState(50)
  const [grResult, setGrResult] = useState<{ won: boolean; text: string } | null>(null)

  const [siIndex, setSiIndex] = useState(0)
  const [siStake, setSiStake] = useState(50)
  const [siResult, setSiResult] = useState<{ won: boolean; text: string } | null>(null)

  const [rrIndex, setRrIndex] = useState(0)
  const [rrResult, setRrResult] = useState<{ won: boolean; text: string } | null>(null)

  const [presentIds, setPresentIds] = useState<string[]>(() => data.user_stats.map((u) => u.user_id))
  const [wheelWinner, setWheelWinner] = useState<string | null>(null)

  const [customAuthor, setCustomAuthor] = useState('')
  const [customQuestion, setCustomQuestion] = useState('')
  const [customSide, setCustomSide] = useState<'YES' | 'NO'>('YES')
  const [customStake, setCustomStake] = useState(50)
  const [customPreds, setCustomPreds] = useState<CustomPred[]>(() => {
    try {
      const raw = localStorage.getItem(CUSTOM_PREDS_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as CustomPred[]
        if (Array.isArray(parsed) && parsed.length > 0) return parsed
      }
    } catch {
      // Ignore invalid localStorage
    }
    return [
      {
        id: 'cp-default',
        question: 'Everyone finishes tonight’s movie pick without checking phones',
        author: 'Squad',
        side: 'YES',
        stake: 50,
        status: 'open',
      },
    ]
  })

  const [vetoedKeys, setVetoedKeys] = useState<string[]>([])

  // Reset squad-dependent game state whenever the active squad/ZIPs change
  useEffect(() => {
    setPresentIds(data.user_stats.map((u) => u.user_id))
    setVetoedKeys([])
    setGrIndex(0)
    setGrResult(null)
    setSiIndex(0)
    setSiResult(null)
    setRrIndex(0)
    setRrResult(null)
    setWheelWinner(null)
  }, [data.meta.generated_at, data.user_stats])

  // Persist custom preds locally
  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_PREDS_KEY, JSON.stringify(customPreds.slice(0, 20)))
    } catch {
      // Ignore quota errors
    }
  }, [customPreds])

  // Merge shared incoming #pred= link
  useEffect(() => {
    if (!incomingPred) return
    setGameMode('custom-pred')
    setCustomPreds((prev) => {
      const duplicate = prev.some((p) => p.question === incomingPred.q && p.status === 'open')
      if (duplicate) return prev
      return [
        {
          id: `shared-${Date.now()}`,
          question: incomingPred.q,
          author: incomingPred.by,
          side: incomingPred.side,
          stake: incomingPred.stake,
          status: 'open',
        },
        ...prev,
      ]
    })
    onClearIncomingPred?.()
  }, [incomingPred, onClearIncomingPred])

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

  // 1. Rate Preds
  const grList = data.games.guess_rating
  const grRound = grList.length ? grList[grIndex % grList.length] : null

  const grOdds = useMemo(() => {
    if (!grRound) return { expected: 3.8, overMult: 1.8, underMult: 1.8, harshHint: '' }
    const u = userMap.get(grRound.user_id)
    const harsh = u?.harshness_index ?? 0
    const hasImdb = grRound.global_rating > 0
    const expected = hasImdb ? Number((grRound.global_rating + harsh).toFixed(2)) : (u?.avg_rating ?? 3.7)
    const probOver = Math.max(0.22, Math.min(0.78, 0.5 + (expected - 3.85) * 0.35))
    const overMult = Number(Math.max(1.3, Math.min(3.2, 0.95 / probOver)).toFixed(1))
    const underMult = Number(Math.max(1.3, Math.min(3.2, 0.95 / (1 - probOver))).toFixed(1))
    const harshHint = !hasImdb
      ? `${u?.display_name} averages ${u?.avg_rating ?? 3.7}★ across ${u?.total_watches ?? 0} logs`
      : harsh <= -0.25
        ? `${u?.display_name} scores ${harsh}★ stricter than IMDb`
        : harsh >= 0.2
          ? `${u?.display_name} scores +${harsh}★ higher than IMDb`
          : `${u?.display_name} tracks close to IMDb (${harsh >= 0 ? '+' : ''}${harsh}★)`
    return { expected, overMult, underMult, harshHint }
  }, [grRound, userMap])

  const effectiveGrStake = points > 0 ? Math.min(stake, points) : 0

  const handleRatingPred = (choice: 'over' | 'under') => {
    if (!grRound || grResult || effectiveGrStake <= 0) return
    const isOver = grRound.actual_rating >= 4.0
    const won = (choice === 'over' && isOver) || (choice === 'under' && !isOver)
    const baseMult = choice === 'over' ? grOdds.overMult : grOdds.underMult
    const streakBonus = Math.min(streak, 4) * 0.15
    const delta = won ? Math.round(effectiveGrStake * (baseMult + streakBonus)) : -effectiveGrStake
    const who = userMap.get(grRound.user_id)?.display_name ?? grRound.user_id
    const msg = won
      ? `Nailed it! ${who} rated “${grRound.title}” ${grRound.actual_rating}★ (+${delta} pts)`
      : `Plot twist! ${who} gave “${grRound.title}” ${grRound.actual_rating}★ (${delta} pts)`
    setGrResult({ won, text: msg })
    recordPred(won, delta, msg)
  }

  // 2. Squad vs IMDb (strictly verified IMDb catalog matches — no guessed scores)
  const squadVsImdbRounds = useMemo(() => {
    const byMovie = new Map<string, { title: string; year: number; director: string; genre: string; global: number; ratings: number[] }>()
    data.all_watches.forEach((w) => {
      if (w.rating === null || w.rating_vs_global === null) return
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
    const all = [...byMovie.entries()].map(([key, item]) => {
      const squadAvg = Number((item.ratings.reduce((a, b) => a + b, 0) / item.ratings.length).toFixed(2))
      const diff = Number((squadAvg - item.global).toFixed(2))
      return { key, ...item, squadAvg, diff }
    })
    const strong = all.filter((r) => Math.abs(r.diff) >= 0.2).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
    if (strong.length >= 3) return strong
    return all.filter((r) => Math.abs(r.diff) > 0).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
  }, [data.all_watches])

  const siRound = squadVsImdbRounds.length ? squadVsImdbRounds[siIndex % squadVsImdbRounds.length] : null
  const effectiveSiStake = points > 0 ? Math.min(siStake, points) : 0

  const handleSquadVsImdb = (guess: 'higher' | 'lower') => {
    if (!siRound || siResult || effectiveSiStake <= 0) return
    const won = (guess === 'higher' && siRound.diff >= 0) || (guess === 'lower' && siRound.diff < 0)
    const delta = won ? Math.round(effectiveSiStake * 1.7) : -effectiveSiStake
    const dirLabel = siRound.diff >= 0 ? 'HIGHER' : 'LOWER'
    const msg = won
      ? `Right call! Rated ${siRound.squadAvg}★ vs IMDb ${siRound.global}★ (+${delta} pts)`
      : `Actually ${dirLabel}! Rated ${siRound.squadAvg}★ vs IMDb ${siRound.global}★ (${delta} pts)`
    setSiResult({ won, text: msg })
    recordPred(won, delta, msg)
  }

  // 3. Review Roast (handles <2 distinct review authors gracefully by switching to rating flashback)
  const distinctReviewAuthors = useMemo(() => {
    return new Set(data.games.review_roast.map((r) => r.actual_user_id)).size
  }, [data.games.review_roast])

  const multiAuthorRoast = data.user_stats.length > 1 && distinctReviewAuthors >= 2
  const rrList = useMemo(() => {
    if (multiAuthorRoast) return data.games.review_roast
    return data.games.review_roast.filter((r) => r.rating !== null)
  }, [data.games.review_roast, multiAuthorRoast])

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
    const who = userMap.get(rrRound.actual_user_id)?.display_name ?? 'They'
    const msg = won
      ? `Good memory! ${who} gave “${rrRound.title}” ${rrRound.rating}★ (+${delta} pts)`
      : `${who} actually gave “${rrRound.title}” ${rrRound.rating}★ (+10 pts)`
    setRrResult({ won, text: msg })
    recordPred(won, delta, msg)
  }

  // 4. Movie Night Picker
  const togglePresent = (uid: string) => {
    setWheelWinner(null)
    setPresentIds((prev) =>
      prev.includes(uid) ? (prev.length > 1 ? prev.filter((id) => id !== uid) : prev) : [...prev, uid],
    )
  }

  const crownActive = unlockedPerks.includes('crown')

  const dynamicPicks = useMemo(() => {
    const validPresent = presentIds.filter((uid) => userMap.has(uid))
    const activeIds = validPresent.length > 0 ? validPresent : data.user_stats.map((u) => u.user_id)
    return [...data.movie_night_picks]
      .filter((p) => !(crownActive && vetoedKeys.includes(p.movie_key)))
      .map((p) => {
        const fits = activeIds.map((uid) => p.per_user_fit[uid] ?? 75)
        const minF = Math.min(...fits)
        const avgF = fits.reduce((a, b) => a + b, 0) / Math.max(fits.length, 1)
        const wlMatches = p.watchlist_users.filter((u) => activeIds.includes(u)).length
        const catalogBonus = p.director !== 'Independent / Uncataloged' ? p.global_rating * 3 : 11
        const score = Number((0.45 * minF + 0.35 * avgF + wlMatches * 6 + catalogBonus).toFixed(1))
        return { ...p, activeIds, dynamicScore: score, dynamicAvgFit: Math.round(avgF) }
      })
      .sort((a, b) => b.dynamicScore - a.dynamicScore)
      .slice(0, 4)
  }, [data.movie_night_picks, data.user_stats, presentIds, userMap, crownActive, vetoedKeys])

  const spinMovieWheel = () => {
    if (!dynamicPicks.length) return
    const pick = dynamicPicks[Math.floor(Math.random() * dynamicPicks.length)]
    setWheelWinner(pick.movie_key)
    onAwardPoints(15, `Wheel picked “${pick.title}” for tonight! +15 hype pts`)
  }

  // 5. Shareable Custom Preds
  const createCustomPred = () => {
    const q = customQuestion.trim().slice(0, 140)
    if (!q) return
    const by = customAuthor.trim() || data.user_stats[0]?.display_name || 'Friend'
    const item: CustomPred = {
      id: `cp-${Date.now()}`,
      question: q,
      author: by,
      side: customSide,
      stake: customStake,
      status: 'open',
    }
    setCustomPreds((prev) => [item, ...prev])
    setCustomQuestion('')
    onAwardPoints(0, `Pred created: “${q}” — click Share Link to challenge friends!`)
  }

  const toggleCustomSide = (id: string, side: 'YES' | 'NO') => {
    setCustomPreds((prev) => prev.map((p) => (p.id === id && p.status === 'open' ? { ...p, side } : p)))
  }

  const shareCustomPred = async (cp: CustomPred) => {
    const res = await encodeCustomPredShareDetails({
      v: 1,
      q: cp.question,
      by: cp.author,
      stake: cp.stake,
      side: cp.side,
    })
    try {
      await navigator.clipboard.writeText(res.url)
      onAwardPoints(0, `Copied short Pred Link! (${res.url.length} chars)`)
    } catch {
      onShareFallback?.(res.url)
      onAwardPoints(0, `Pred Link ready (${res.url.length} chars) — tap Copy!`)
    }
  }

  const resolveCustomPred = (id: string, outcome: 'YES' | 'NO') => {
    const target = customPreds.find((p) => p.id === id)
    if (!target || target.status !== 'open') return
    const needsRefill = points <= 0
    const effectivePts = needsRefill ? 250 : points
    const safeStake = Math.min(target.stake, effectivePts)
    const won = target.side === outcome
    const rawDelta = won ? Math.round(safeStake * 1.9) : -safeStake
    const netDelta = needsRefill ? 250 + rawDelta : rawDelta
    setCustomPreds((prev) => prev.map((p) => (p.id === id ? { ...p, status: won ? 'won' : 'lost' } : p)))
    const prefix = needsRefill ? 'Refilled +250 pts · ' : ''
    recordPred(
      won,
      netDelta,
      won
        ? `${prefix}Custom pred hit (${outcome})! +${rawDelta} pts`
        : `${prefix}Custom pred missed (${outcome}) (${rawDelta} pts)`,
    )
  }

  const deleteCustomPred = (id: string) => {
    setCustomPreds((prev) => prev.filter((p) => p.id !== id))
  }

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
              Odds adapt to each friend’s rating strictness—or share a live Custom Pred link with your group chat.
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
            <Zap size={15} /> Custom Pred (Shareable)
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
                  <span className="badge badge-accent">
                    Round {(grIndex % grList.length) + 1} / {grList.length}
                  </span>
                  <span className="brand-sub">{grRound.hint}</span>
                </div>

                <h3 className="serif" style={{ fontSize: '2.1rem', margin: '6px 0 4px', fontWeight: 400 }}>
                  {grRound.title} ({grRound.year})
                </h3>
                <p style={{ color: 'var(--text-secondary)', marginTop: 0 }}>
                  {grRound.director !== 'Independent / Uncataloged' ? `Dir. ${grRound.director}` : 'From Letterboxd export'}
                  {grRound.global_rating > 0 ? (
                    <> · IMDb Avg: <strong>{grRound.global_rating}★</strong></>
                  ) : null}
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

                  {points <= 0 ? (
                    <div className="empty-state" style={{ padding: 16 }}>
                      <p style={{ margin: '0 0 10px' }}>You’re out of points!</p>
                      <button className="btn btn-sm btn-primary" onClick={() => onAwardPoints(250, 'Free Vibe Refill! +250 pts')}>
                        Claim +250 Free Refill
                      </button>
                    </div>
                  ) : (
                    <>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 14 }}>
                        <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontWeight: 600 }}>Stake:</span>
                        {[25, 50, 100].map((amt) => (
                          <button
                            key={amt}
                            className={`btn btn-sm ${stake === amt ? 'btn-ink' : ''}`}
                            onClick={() => setStake(amt)}
                            disabled={!!grResult || points < amt}
                          >
                            {amt} pts
                          </button>
                        ))}
                        {effectiveGrStake < stake && (
                          <span className="brand-sub">(betting {effectiveGrStake} pts)</span>
                        )}
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                        <button className="btn btn-primary" disabled={!!grResult} onClick={() => handleRatingPred('over')}>
                          ⭐ 4.0★+ ({(grOdds.overMult + Math.min(streak, 4) * 0.15).toFixed(2).replace(/0$/, '')}×)
                        </button>
                        <button className="btn btn-ink" disabled={!!grResult} onClick={() => handleRatingPred('under')}>
                          🍿 Under 4.0★ ({(grOdds.underMult + Math.min(streak, 4) * 0.15).toFixed(2).replace(/0$/, '')}×)
                        </button>
                      </div>

                      {!grResult && grList.length > 1 && (
                        <button
                          className="btn btn-sm"
                          style={{ marginTop: 10 }}
                          onClick={() => setGrIndex((i) => i + 1)}
                        >
                          <SkipForward size={14} /> Skip Film
                        </button>
                      )}
                    </>
                  )}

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
              <div className="empty-state">
                No rated films found in this dataset—try <strong>Movie Night Picker</strong> or <strong>Custom Pred</strong>!
              </div>
            )
          )}

          {gameMode === 'squad-imdb' && (
            siRound ? (
              <div className="card card-ink-border" style={{ borderTop: '5px solid var(--accent)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <span className="badge badge-accent">
                    Round {(siIndex % squadVsImdbRounds.length) + 1} / {squadVsImdbRounds.length}
                  </span>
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
                  {points <= 0 ? (
                    <button className="btn btn-sm btn-primary" onClick={() => onAwardPoints(250, 'Free Vibe Refill! +250 pts')}>
                      Claim +250 Free Refill
                    </button>
                  ) : (
                    <>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 12 }}>
                        <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontWeight: 600 }}>Stake:</span>
                        {[25, 50, 100].map((amt) => (
                          <button
                            key={amt}
                            className={`btn btn-sm ${siStake === amt ? 'btn-ink' : ''}`}
                            onClick={() => setSiStake(amt)}
                            disabled={!!siResult || points < amt}
                          >
                            {amt} pts
                          </button>
                        ))}
                        {effectiveSiStake < siStake && (
                          <span className="brand-sub">(betting {effectiveSiStake} pts)</span>
                        )}
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                        <button className="btn btn-primary" disabled={!!siResult} onClick={() => handleSquadVsImdb('higher')}>
                          📈 Higher (1.7×)
                        </button>
                        <button className="btn btn-ink" disabled={!!siResult} onClick={() => handleSquadVsImdb('lower')}>
                          📉 Lower (1.7×)
                        </button>
                      </div>
                      {!siResult && squadVsImdbRounds.length > 1 && (
                        <button
                          className="btn btn-sm"
                          style={{ marginTop: 10 }}
                          onClick={() => setSiIndex((i) => i + 1)}
                        >
                          <SkipForward size={14} /> Skip Film
                        </button>
                      )}
                    </>
                  )}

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
              <div className="empty-state">
                Rate more films from the catalog to compare against IMDb, or start a <strong>Custom Pred</strong>!
              </div>
            )
          )}

          {gameMode === 'review-roast' && (
            rrRound ? (
              <div className="card card-ink-border" style={{ borderTop: '5px solid var(--accent)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <span className="badge badge-ink">
                    Review {(rrIndex % rrList.length) + 1} / {rrList.length}
                  </span>
                  <span className="star-text">
                    {!multiAuthorRoast ? 'Guess Rating' : rrRound.rating ? `${rrRound.rating}★` : 'Unrated'}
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

                {multiAuthorRoast ? (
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
                      Rating Flashback ({userMap.get(rrRound.actual_user_id)?.display_name}): Was this 4.0★+ or under?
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
              <div className="empty-state">
                No written reviews found in this export—try <strong>Rate Preds</strong> or <strong>Custom Pred</strong>!
              </div>
            )
          )}

          {gameMode === 'movie-night' && (
            <div className="card card-ink-border">
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                <h3 className="card-title" style={{ margin: 0 }}>
                  <Clapperboard size={18} color="var(--accent)" /> Who’s Watching Tonight?
                </h3>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {crownActive && vetoedKeys.length > 0 && (
                    <button className="btn btn-sm" onClick={() => setVetoedKeys([])}>
                      👑 Restore Vetoed ({vetoedKeys.length})
                    </button>
                  )}
                  {dynamicPicks.length > 0 && (
                    <button className="btn btn-sm btn-primary" onClick={spinMovieWheel}>
                      <Dices size={14} /> Spin Night Wheel
                    </button>
                  )}
                </div>
              </div>
              <p className="card-sub">
                Pick who’s in the room to rank the best unwatched films—or spin the wheel to decide fast.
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
                  {dynamicPicks.map((p, idx) => {
                    const isWheelHit = wheelWinner === p.movie_key
                    return (
                      <div
                        key={p.movie_key}
                        style={{
                          padding: 14,
                          borderRadius: 12,
                          background: isWheelHit ? 'var(--accent-soft)' : 'var(--bg-recessed)',
                          border: isWheelHit || idx === 0 ? '2px solid var(--accent)' : '1px solid var(--border-hairline)',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                          <div>
                            <div style={{ fontWeight: 800, fontSize: '1.02rem' }}>
                              {isWheelHit ? '🎯 WHEEL PICK: ' : `#${idx + 1} `}
                              {p.title} <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>({p.year})</span>
                            </div>
                            <div className="brand-sub">
                              {p.director === 'Independent / Uncataloged'
                                ? 'Watchlist export'
                                : `${p.director} · ${p.genres} · ${p.runtime_min}m`}
                            </div>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span className="badge badge-accent">{p.dynamicAvgFit}% Fit</span>
                            {crownActive && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                title="Crown Veto: remove from tonight's shortlist"
                                onClick={() => {
                                  setWheelWinner(null)
                                  setVetoedKeys((prev) => [...prev, p.movie_key])
                                  onAwardPoints(0, `👑 Vetoed “${p.title}” from tonight’s shortlist!`)
                                }}
                              >
                                👑 Veto
                              </button>
                            )}
                          </div>
                        </div>
                        <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: 8 }}>{p.reason}</div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                          {p.activeIds.map((uid) => (
                            <span key={uid} className="badge">
                              {userMap.get(uid)?.avatar} {userMap.get(uid)?.display_name}: {p.per_user_fit[uid] ?? 75}%
                            </span>
                          ))}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {gameMode === 'custom-pred' && (
            <div className="card card-ink-border">
              <h3 className="card-title">
                <Zap size={18} color="var(--accent)" /> Shareable Custom Preds
              </h3>
              <p className="card-sub">
                Create a live Yes/No prediction, copy its challenge link for friends, and settle it together.
              </p>

              <div style={{ display: 'grid', gap: 10, padding: 14, borderRadius: 12, background: 'var(--bg-recessed)', marginBottom: 16 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <input
                    className="input"
                    aria-label="Your name"
                    placeholder="Your name"
                    value={customAuthor}
                    onChange={(e) => setCustomAuthor(e.target.value)}
                    style={{ flex: '1 1 130px' }}
                  />
                  <input
                    className="input"
                    aria-label="Prediction question"
                    maxLength={140}
                    placeholder="e.g. Will someone fall asleep before the twist?"
                    value={customQuestion}
                    onChange={(e) => setCustomQuestion(e.target.value)}
                    style={{ flex: '2 1 240px' }}
                  />
                </div>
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

              {customPreds.length === 0 ? (
                <div className="empty-state">No open predictions yet—create one above and share its link!</div>
              ) : (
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
                        <div>
                          <strong style={{ fontSize: '0.94rem' }}>{cp.question}</strong>
                          <div className="brand-sub">By {cp.author} · Stake: {cp.stake} pts</div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm"
                          aria-label="Delete pred"
                          onClick={() => deleteCustomPred(cp.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>

                      {cp.status === 'open' ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10, alignItems: 'center' }}>
                          <span className="brand-sub">Your pick:</span>
                          <button
                            className={`btn btn-sm ${cp.side === 'YES' ? 'btn-primary' : ''}`}
                            onClick={() => toggleCustomSide(cp.id, 'YES')}
                          >
                            YES
                          </button>
                          <button
                            className={`btn btn-sm ${cp.side === 'NO' ? 'btn-ink' : ''}`}
                            onClick={() => toggleCustomSide(cp.id, 'NO')}
                          >
                            NO
                          </button>
                          <button className="btn btn-sm" onClick={() => void shareCustomPred(cp)}>
                            <Copy size={13} /> Share Link
                          </button>
                          <button className="btn btn-sm btn-primary" onClick={() => resolveCustomPred(cp.id, 'YES')}>
                            Settle YES
                          </button>
                          <button className="btn btn-sm btn-ink" onClick={() => resolveCustomPred(cp.id, 'NO')}>
                            Settle NO
                          </button>
                        </div>
                      ) : (
                        <div className="brand-sub" style={{ marginTop: 8, fontWeight: 700 }}>
                          {cp.status === 'won' ? '✅ Won' : '❌ Missed'} (picked {cp.side})
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Cozy Room Perks */}
        <div className={`card card-ink-border room-perks-card ${justActivatedPerk ? 'perk-burst' : ''}`}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <h3 className="card-title">
              <Popcorn size={18} color="var(--accent)" /> Room Perks
            </h3>
            {activePerks.length > 0 && (
              <span className="badge badge-accent">{activePerks.length} Live Now</span>
            )}
          </div>
          <p className="card-sub">
            Unlock timed 20s full-page cinema atmospheres and permanent Crown Veto power.
          </p>

          <div style={{ display: 'grid', gap: 10 }}>
            {[
              { id: 'campfire', icon: '🔥', title: 'Midnight Campfire', cost: 100, desc: '20s full-page warm ember hearth & drifting sparks.' },
              { id: 'rain', icon: '🌧️', title: 'Rainy Theater Mode', cost: 150, desc: '20s full-page theater dusk & animated rainfall.' },
              { id: 'crown', icon: '👑', title: 'Golden Projector Crown', cost: 250, desc: '20s golden spotlight sweep + permanent Pick Veto.' },
            ].map((perk) => {
              const owned = unlockedPerks.includes(perk.id)
              const secs = perkRemaining[perk.id] ?? 0
              const active = secs > 0
              const bursting = justActivatedPerk === perk.id
              return (
                <div
                  key={perk.id}
                  className={bursting ? 'perk-burst' : undefined}
                  style={{
                    padding: '12px 14px',
                    borderRadius: 12,
                    background: active ? 'var(--accent-soft)' : 'var(--bg-recessed)',
                    border: active ? '1.5px solid var(--accent)' : '1px solid var(--border-hairline)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12,
                    transition: 'all 180ms ease',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                      {perk.icon} {perk.title}
                    </div>
                    <div className="brand-sub">{perk.desc}</div>
                  </div>
                  {owned ? (
                    <button
                      type="button"
                      className={`btn btn-sm ${active ? 'btn-ink' : ''}`}
                      onClick={() => onTogglePerk(perk.id, perk.title)}
                    >
                      {active ? `${secs}s · Stop` : 'Replay 20s'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => onBuyPerk(perk.id, perk.cost, perk.title)}
                    >
                      {perk.cost} pts
                    </button>
                  )}
                </div>
              )
            })}
          </div>

          {activePerks.length > 0 && (
            <div className="campfire-glow-bar" role="status">
              <span>
                {perkRemaining.campfire > 0 && `🔥 Campfire (${perkRemaining.campfire}s) `}
                {perkRemaining.rain > 0 && `🌧️ Rain (${perkRemaining.rain}s) `}
                {perkRemaining.crown > 0 && `👑 Crown (${perkRemaining.crown}s)`}
              </span>
              <span className="brand-sub" style={{ fontWeight: 600 }}>Full-page show active</span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
