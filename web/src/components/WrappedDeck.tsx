import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, Sparkles } from 'lucide-react'
import type { SquadLakehouse } from '../types'

interface Props {
  data: SquadLakehouse
  onAwardPoints: (delta: number, message: string) => void
}

interface WrappedSlide {
  eyebrow: string
  headline: string
  statBig: string
  subtext: string
  footer: string
  variant: 'ink' | 'cream' | 'orange'
}

export default function WrappedDeck({ data, onAwardPoints }: Props) {
  const [scope, setScope] = useState<string>('squad')
  const [slideIdx, setSlideIdx] = useState(0)

  const effectiveScope = data.user_stats.length === 1 ? data.user_stats[0].user_id : scope

  const slides: WrappedSlide[] = useMemo(() => {
    if (effectiveScope === 'squad') {
      const totalMinutes = data.user_stats.reduce((s, u) => s + u.total_minutes, 0)
      const totalHours = Math.round(totalMinutes / 60)
      const topTwin = data.taste_similarity[0]
      const spicy = data.spicy_disagreements[0]
      const influenceTop = data.influence_graph[0]
      const findName = (id?: string) => data.user_stats.find((u) => u.user_id === id)?.display_name ?? id ?? 'Friend'
      const harshLeader = [...data.user_stats].sort((a, b) => a.harshness_index - b.harshness_index)[0]
      const hypeLeader = [...data.user_stats].sort((a, b) => b.harshness_index - a.harshness_index)[0]

      return [
        {
          eyebrow: `${data.meta.squad_name} · Wrapped`,
          headline: 'Your squad lived inside the theater.',
          statBig: `${totalHours} hrs`,
          subtext: `${data.all_watches.length} logged watches across ${data.movies.length} films—${(totalHours / 24).toFixed(1)} straight days of cinema.`,
          footer: `${data.user_stats.length} friends`,
          variant: 'ink',
        },
        {
          eyebrow: 'Group Trendsetter',
          headline: influenceTop
            ? `${findName(influenceTop.influencer_id)} sets the watchlist first.`
            : 'Everyone picks on their own timeline.',
          statBig: influenceTop ? `${influenceTop.influenced_count}×` : '100%',
          subtext: influenceTop
            ? `${findName(influenceTop.follower_id)} followed ${findName(influenceTop.influencer_id)}’s picks within ~${influenceTop.avg_lag_days} days (${influenceTop.sample_titles}).`
            : 'Watch more shared films to reveal trendsetter links.',
          footer: 'Excludes bulk backlog days',
          variant: 'cream',
        },
        {
          eyebrow: 'Strictest vs. Most Generous',
          headline: `${harshLeader?.display_name ?? 'Critic'} vs. ${hypeLeader?.display_name ?? 'Hypebeast'}`,
          statBig: `${harshLeader?.harshness_index ?? 0}★ / +${hypeLeader?.harshness_index ?? 0}★`,
          subtext: `${harshLeader?.display_name} (${harshLeader?.archetype}) keeps the bar high while ${hypeLeader?.display_name} (${hypeLeader?.archetype}) hands out five stars.`,
          footer: 'Squad rating spread',
          variant: 'orange',
        },
        {
          eyebrow: 'Biggest Squad Argument',
          headline: spicy ? `We need to talk about ${spicy.title}.` : 'Rare group harmony.',
          statBig: spicy ? `${spicy.rating_spread}★ gap` : '0★ gap',
          subtext: spicy
            ? `${findName(spicy.takes[0]?.user_id)} gave it ${spicy.takes[0]?.rating}★ while ${findName(spicy.takes[spicy.takes.length - 1]?.user_id)} gave it ${spicy.takes[spicy.takes.length - 1]?.rating}★.`
            : 'No major disagreements yet.',
          footer: 'Hall of Fame Split',
          variant: 'ink',
        },
        {
          eyebrow: 'Cinema Soulmates',
          headline: topTwin
            ? `${findName(topTwin.user_a)} & ${findName(topTwin.user_b)} share a brain.`
            : 'Add another friend to compare tastes.',
          statBig: topTwin ? `${topTwin.similarity_pct}%` : '—',
          subtext: topTwin
            ? `Across ${topTwin.shared_count} shared films, they agreed most on “${topTwin.biggest_love_title}”.`
            : 'Drop 2+ exports to compare.',
          footer: 'CineSquad Match',
          variant: 'cream',
        },
      ]
    }

    const user = data.user_stats.find((u) => u.user_id === effectiveScope) ?? data.user_stats[0]
    const userWatches = data.all_watches.filter((w) => w.user_id === user.user_id)
    const favMovie = [...userWatches].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))[0]
    const hotTake = [...userWatches].sort((a, b) => Math.abs(b.rating_vs_global ?? 0) - Math.abs(a.rating_vs_global ?? 0))[0]
    const hotTakeClip =
      hotTake?.review_text && hotTake.review_text.length > 140
        ? `${hotTake.review_text.slice(0, 140).trimEnd()}…`
        : hotTake?.review_text

    const personalSlides: WrappedSlide[] = [
      {
        eyebrow: `${user.avatar} ${user.display_name} · Wrapped`,
        headline: `You are “${user.archetype}”.`,
        statBig: `${user.total_watches} films`,
        subtext: `${Math.round(user.total_minutes / 60)} hours across ${user.countries_count} countries, with ${user.five_star_count} five-star picks.`,
        footer: `${user.favorite_decade} · ${user.favorite_genre}`,
        variant: 'ink',
      },
      {
        eyebrow: 'Favorite Director',
        headline: `You rate ${user.secret_darling_director} above everyone else.`,
        statBig: `+${user.darling_gap}★`,
        subtext: `Sweet spot runtime: ${user.runtime_sweet_spot}.`,
        footer: favMovie ? `Top film: ${favMovie.title} (${favMovie.rating}★)` : 'Personal Highlights',
        variant: 'cream',
      },
      {
        eyebrow: 'Spiciest Hot Take',
        headline: hotTake ? `${hotTake.title} (${hotTake.year})` : 'Balanced Taste',
        statBig: hotTake ? `${hotTake.rating ?? '—'}★ vs ${hotTake.global_rating}★` : `${user.avg_rating}★`,
        subtext: hotTakeClip
          ? `“${hotTakeClip}”`
          : `Average rating: ${user.avg_rating}★ · Rewatch rate: ${user.rewatch_pct}%.`,
        footer: 'Export this poster to share',
        variant: 'orange',
      },
    ]
    if (data.solo_imdb) {
      return [
        ...personalSlides,
        {
          eyebrow: 'You vs. IMDb Crowd',
          headline: `${data.solo_imdb.agreement_pct}% match with global IMDb taste.`,
          statBig: `${data.solo_imdb.avg_user_rating}★ vs ${data.solo_imdb.avg_imdb_rating}★`,
          subtext: data.solo_imdb.splits[0]
            ? `Biggest hot take: “${data.solo_imdb.splits[0].title}” — you gave ${data.solo_imdb.splits[0].user_rating}★ vs IMDb’s ${data.solo_imdb.splits[0].global_rating}★.`
            : 'Add a friend’s ZIP anytime to compare side-by-side.',
          footer: 'Export this poster to share',
          variant: 'ink' as const,
        },
      ]
    }
    return personalSlides
  }, [data, effectiveScope])

  const safeIdx = Math.min(slideIdx, slides.length - 1)
  const current = slides[safeIdx]

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') setSlideIdx((i) => Math.max(0, i - 1))
      if (e.key === 'ArrowRight') setSlideIdx((i) => Math.min(slides.length - 1, i + 1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [slides.length])

  const downloadCardPng = () => {
    const canvas = document.createElement('canvas')
    canvas.width = 1080
    canvas.height = 1080
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const bgHex = current.variant === 'ink' ? '#111111' : current.variant === 'orange' ? '#D9541E' : '#F3EEE3'
    const fgHex = current.variant === 'ink' ? '#F3EEE3' : '#111111'
    const accentHex = current.variant === 'orange' ? '#111111' : '#D9541E'
    const mutedHex = current.variant === 'ink' ? '#C9C2B4' : '#3E3A34'

    ctx.fillStyle = bgHex
    ctx.fillRect(0, 0, 1080, 1080)

    ctx.strokeStyle = fgHex
    ctx.lineWidth = 6
    ctx.strokeRect(48, 48, 984, 984)

    ctx.fillStyle = accentHex
    ctx.font = 'bold 28px Inter, sans-serif'
    ctx.fillText(current.eyebrow.toUpperCase(), 96, 145)

    ctx.fillStyle = fgHex
    ctx.font = 'bold 58px Georgia, serif'
    wrapCanvasText(ctx, current.headline, 96, 250, 880, 70)

    ctx.fillStyle = accentHex
    ctx.font = 'bold 124px Inter, sans-serif'
    ctx.fillText(current.statBig, 96, 560)

    ctx.fillStyle = mutedHex
    ctx.font = '34px Inter, sans-serif'
    wrapCanvasText(ctx, current.subtext, 96, 655, 880, 48)

    ctx.fillStyle = fgHex
    ctx.font = 'bold 26px Inter, sans-serif'
    ctx.fillText(`CineSquad · ${current.footer}`, 96, 975)

    const link = document.createElement('a')
    link.download = `cinesquad-wrapped-${effectiveScope}-${safeIdx + 1}.png`
    link.href = canvas.toDataURL('image/png')
    link.click()
    onAwardPoints(30, 'Exported Wrapped poster! +30 pts')
  }

  return (
    <div className="section">
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 22 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.35rem', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={19} color="var(--accent)" /> Cinema Wrapped
          </h2>
          <p className="card-sub" style={{ marginBottom: 0 }}>
            Browse squad or personal highlight cards and export any slide as a poster.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {data.user_stats.length > 1 && (
            <button
              className={`btn btn-sm ${effectiveScope === 'squad' ? 'btn-primary' : ''}`}
              onClick={() => {
                setScope('squad')
                setSlideIdx(0)
              }}
            >
              🎬 Full Squad
            </button>
          )}
          {data.user_stats.map((u) => (
            <button
              key={u.user_id}
              className={`btn btn-sm ${effectiveScope === u.user_id ? 'btn-primary' : ''}`}
              onClick={() => {
                setScope(u.user_id)
                setSlideIdx(0)
              }}
            >
              {u.avatar} {u.display_name}
            </button>
          ))}
        </div>
      </div>

      <div className="wrapped-stage">
        <div className={`wrapped-card variant-${current.variant}`}>
          <div>
            <div
              className="progress-bars"
              style={{ gridTemplateColumns: `repeat(${slides.length}, 1fr)` }}
            >
              {slides.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  aria-label={`Go to slide ${idx + 1}`}
                  className={`progress-seg ${idx < safeIdx ? 'done' : idx === safeIdx ? 'active' : ''}`}
                  onClick={() => setSlideIdx(idx)}
                />
              ))}
            </div>

            <div
              style={{
                fontSize: '0.8rem',
                textTransform: 'uppercase',
                letterSpacing: '0.1em',
                color: current.variant === 'orange' ? '#111111' : 'var(--accent)',
                fontWeight: 800,
              }}
            >
              {current.eyebrow}
            </div>
            <h3 className="serif" style={{ fontSize: 'clamp(1.9rem, 3.6vw, 2.7rem)', margin: '10px 0 18px', fontWeight: 400, lineHeight: 1.08 }}>
              {current.headline}
            </h3>
          </div>

          <div>
            <div
              style={{
                fontSize: 'clamp(2.5rem, 5vw, 3.7rem)',
                fontWeight: 900,
                color: current.variant === 'ink' ? '#D9541E' : '#111111',
                letterSpacing: '-0.03em',
              }}
            >
              {current.statBig}
            </div>
            <p style={{ fontSize: '1.02rem', lineHeight: 1.55, maxWidth: 620, margin: '10px 0 22px', opacity: 0.92 }}>
              {current.subtext}
            </p>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                paddingTop: 14,
                borderTop: '1px solid currentColor',
                borderColor: current.variant === 'ink' ? 'rgba(243,238,227,0.2)' : 'rgba(17,17,17,0.2)',
              }}
            >
              <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>{current.footer}</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button
                  className="btn btn-sm"
                  disabled={safeIdx === 0}
                  onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
                >
                  <ChevronLeft size={16} /> Prev
                </button>
                <button
                  className="btn btn-sm"
                  disabled={safeIdx === slides.length - 1}
                  onClick={() => setSlideIdx((i) => Math.min(slides.length - 1, i + 1))}
                >
                  Next <ChevronRight size={16} />
                </button>
                <button className="btn btn-sm btn-primary" onClick={downloadCardPng}>
                  <Download size={15} /> Export PNG
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
) {
  const words = text.split(' ')
  let line = ''
  let currY = y
  for (let n = 0; n < words.length; n++) {
    const testLine = line + words[n] + ' '
    if (ctx.measureText(testLine).width > maxWidth && n > 0) {
      ctx.fillText(line, x, currY)
      line = words[n] + ' '
      currY += lineHeight
    } else {
      line = testLine
    }
  }
  ctx.fillText(line, x, currY)
}
