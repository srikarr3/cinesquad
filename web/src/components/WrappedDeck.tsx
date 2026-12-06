import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, Sparkles } from 'lucide-react'
import type { SquadLakehouse } from '../types'
import { cleanReviewText, clipAtWord } from '../utils/zipIngest'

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

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export default function WrappedDeck({ data, onAwardPoints }: Props) {
  const [scope, setScope] = useState<string>('squad')
  const [slideIdx, setSlideIdx] = useState(0)

  useEffect(() => {
    setScope('squad')
    setSlideIdx(0)
  }, [data.meta.generated_at, data.user_stats])

  const effectiveScope = data.user_stats.length === 1 ? data.user_stats[0].user_id : scope

  const slides: WrappedSlide[] = useMemo(() => {
    const crowd = data.crowd_benchmark

    if (effectiveScope === 'squad') {
      const totalMinutes = data.user_stats.reduce((s, u) => s + u.total_minutes, 0)
      const totalHours = Math.round(totalMinutes / 60)
      const allCountries = new Set(
        data.all_watches.map((w) => w.country).filter((c) => c && c !== 'International'),
      ).size
      const topTwin = data.taste_similarity[0]
      const spicy = data.spicy_disagreements[0]
      const influenceTop = data.influence_graph[0]
      const findName = (id?: string) => data.user_stats.find((u) => u.user_id === id)?.display_name ?? id ?? 'Friend'
      const harshLeader = [...data.user_stats].sort((a, b) => a.harshness_index - b.harshness_index)[0]
      const hypeLeader = [...data.user_stats].sort((a, b) => b.harshness_index - a.harshness_index)[0]

      const squadMonths = new Map<string, number>()
      const squadDays = new Map<number, number>()
      const years = data.all_watches.map((w) => w.year).filter((y) => y > 1880)
      const uniqueSquadTitles = new Set(data.all_watches.map((w) => w.movie_key)).size
      const bySharedMovie = new Map<string, { title: string; year: number; ratings: number[] }>()
      data.all_watches.forEach((w) => {
        squadMonths.set(w.watch_month, (squadMonths.get(w.watch_month) ?? 0) + 1)
        const dt = new Date(`${w.watched_date}T00:00:00Z`)
        if (!Number.isNaN(dt.getTime())) {
          squadDays.set(dt.getUTCDay(), (squadDays.get(dt.getUTCDay()) ?? 0) + 1)
        }
        if (w.rating !== null) {
          const cur = bySharedMovie.get(w.movie_key) ?? { title: w.title, year: w.year, ratings: [] }
          cur.ratings.push(w.rating)
          bySharedMovie.set(w.movie_key, cur)
        }
      })
      const peakSquadMonth = [...squadMonths.entries()].sort((a, b) => b[1] - a[1])[0]
      const topWeekday = [...squadDays.entries()].sort((a, b) => b[1] - a[1])[0]
      const squadCrowdPleaser = [...bySharedMovie.values()]
        .filter((m) => m.ratings.length >= 2)
        .map((m) => ({
          ...m,
          avg: Number((m.ratings.reduce((a, b) => a + b, 0) / m.ratings.length).toFixed(2)),
        }))
        .sort((a, b) => b.avg - a.avg || b.ratings.length - a.ratings.length)[0]
      const topNightPick = data.movie_night_picks[0]
      const totalFiveStars = data.user_stats.reduce((s, u) => s + u.five_star_count, 0)
      const totalRewatches = data.user_stats.reduce((s, u) => s + u.rewatch_count, 0)

      const squadSlides: WrappedSlide[] = [
        {
          eyebrow: `${data.meta.squad_name} · Wrapped`,
          headline: 'Your squad lived inside the theater.',
          statBig: `${data.all_watches.length} logs`,
          subtext: `~${totalHours} hours across ${uniqueSquadTitles} unique films${years.length ? ` (${Math.min(...years)}–${Math.max(...years)})` : ''}${allCountries > 0 ? ` and ${allCountries} verified countries` : ''}.`,
          footer: `${data.user_stats.length} friends`,
          variant: 'ink',
        },
        {
          eyebrow: 'Strictest vs. Most Generous',
          headline: `${harshLeader?.display_name ?? 'Critic'} vs. ${hypeLeader?.display_name ?? 'Hypebeast'}`,
          statBig: `${harshLeader?.avg_rating ?? 0}★ / ${hypeLeader?.avg_rating ?? 0}★`,
          subtext: `${harshLeader?.display_name} (${harshLeader?.archetype}) keeps the bar tight while ${hypeLeader?.display_name} (${hypeLeader?.archetype}) spreads love. Combined ${totalFiveStars} five-stars & ${totalRewatches} rewatches.`,
          footer: 'Squad rating spread',
          variant: 'cream',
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
          footer: 'Confidence-weighted taste match',
          variant: 'orange',
        },
        ...(squadCrowdPleaser
          ? [
              {
                eyebrow: 'Mutual Obsession',
                headline: `The squad crowned “${squadCrowdPleaser.title}” (${squadCrowdPleaser.year}).`,
                statBig: `${squadCrowdPleaser.avg}★ avg`,
                subtext: `Watched and loved by ${squadCrowdPleaser.ratings.length} friends across all uploaded logs—higher than any other shared film.`,
                footer: 'Shared Squad Favorite',
                variant: 'ink' as const,
              },
            ]
          : []),
        {
          eyebrow: 'Biggest Squad Argument',
          headline: spicy ? `We need to talk about ${spicy.title}.` : 'Rare group harmony.',
          statBig: spicy ? `${spicy.rating_spread}★ gap` : '0★ gap',
          subtext: spicy
            ? `${findName(spicy.takes[0]?.user_id)} gave it ${spicy.takes[0]?.rating}★ while ${findName(spicy.takes[spicy.takes.length - 1]?.user_id)} gave it ${spicy.takes[spicy.takes.length - 1]?.rating}★.`
            : 'No overlapping rating splits yet.',
          footer: 'Hall of Fame Split',
          variant: 'cream',
        },
        {
          eyebrow: 'Squad Watch Bond',
          headline: influenceTop
            ? `${findName(influenceTop.influencer_id)} & ${findName(influenceTop.follower_id)} sync watchlists.`
            : topTwin
              ? `${findName(topTwin.user_a)} & ${findName(topTwin.user_b)} anchor the Relation Map.`
              : 'Every friend explores on their own orbit.',
          statBig: influenceTop ? `${influenceTop.influenced_count}× sync` : topTwin ? `${topTwin.shared_count} shared` : 'Independent',
          subtext: influenceTop
            ? `${findName(influenceTop.follower_id)} followed ${findName(influenceTop.influencer_id)}’s picks within ~${influenceTop.avg_lag_days} days (${influenceTop.sample_titles}).`
            : 'Open the Relation Map to inspect all taste bonds, shared picks, and watchlists.',
          footer: 'Includes all diary & bulk watches',
          variant: 'orange',
        },
        {
          eyebrow: 'Squad Watch Clock',
          headline: peakSquadMonth ? `${peakSquadMonth[0]} was your biggest cinema month.` : 'Consistent screening pace.',
          statBig: topWeekday ? `${WEEKDAYS[topWeekday[0]]}s` : `${totalHours} hrs`,
          subtext: `${peakSquadMonth ? `${peakSquadMonth[1]} combined films logged in ${peakSquadMonth[0]}. ` : ''}${topWeekday ? `${WEEKDAYS[topWeekday[0]]} is the squad’s busiest screening day (${topWeekday[1]} logs).` : ''}`,
          footer: 'Calendar & weekday rhythm',
          variant: 'ink',
        },
        ...(topNightPick
          ? [
              {
                eyebrow: 'Next Movie Night Collision',
                headline: `Queue up “${topNightPick.title}” (${topNightPick.year}).`,
                statBig: `${topNightPick.watchlist_users.length} WL hits`,
                subtext: `${topNightPick.unwatched_users.length}/${data.user_stats.length} friends still haven’t logged it yet—your top compromise pick in Movie Night Picker.`,
                footer: 'Watchlist & unwatched sync',
                variant: 'cream' as const,
              },
            ]
          : []),
        ...(crowd && crowd.matched_count > 0
          ? [
              {
                eyebrow: 'IMDb vs. Letterboxd Allegiance',
                headline:
                  crowd.leans_toward === 'Balanced'
                    ? 'Your squad splits the vote between IMDb and Letterboxd.'
                    : `Your squad leans Team ${crowd.leans_toward}.`,
                statBig: `${crowd.letterboxd_match_pct}% LB · ${crowd.imdb_match_pct}% IMDb`,
                subtext: `Squad avg ${crowd.avg_squad_rating}★ vs. IMDb ${crowd.avg_imdb_rating}★ and Letterboxd ${crowd.avg_letterboxd_rating}★ across ${crowd.matched_count} verified catalog ratings.`,
                footer: 'Verified Crowd Benchmark',
                variant: 'orange' as const,
              },
            ]
          : []),
      ]
      return squadSlides
    }

    const user = data.user_stats.find((u) => u.user_id === effectiveScope) ?? data.user_stats[0]
    const userWatches = data.all_watches.filter((w) => w.user_id === user.user_id)
    const ratedWatches = userWatches.filter((w) => w.rating !== null)
    const favList = [...ratedWatches].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.watched_date.localeCompare(a.watched_date))
    const lowList = [...ratedWatches].sort((a, b) => (a.rating ?? 0) - (b.rating ?? 0) || b.watched_date.localeCompare(a.watched_date))
    const favMovie = favList[0]
    const lowMovie = lowList[0]
    const verifiedHotTake = [...userWatches]
      .filter((w) => w.rating_vs_global !== null)
      .sort((a, b) => Math.abs(b.rating_vs_global ?? 0) - Math.abs(a.rating_vs_global ?? 0))[0]
    const hotTakeClip = verifiedHotTake?.review_text
      ? clipAtWord(cleanReviewText(verifiedHotTake.review_text), 130)
      : ''

    const genreCounts = new Map<string, number>()
    const monthCounts = new Map<string, number>()
    const yearLoggedCounts = new Map<string, number>()
    const decadeCounts = new Map<string, number>()
    const weekdayCounts = new Map<number, number>()
    const starCounts = new Map<number, number>()
    const titleCounts = new Map<string, { title: string; count: number }>()
    const intlCountries = new Map<string, number>()

    userWatches.forEach((w) => {
      monthCounts.set(w.watch_month, (monthCounts.get(w.watch_month) ?? 0) + 1)
      const logYr = w.watched_date.slice(0, 4)
      if (/^\d{4}$/.test(logYr)) yearLoggedCounts.set(logYr, (yearLoggedCounts.get(logYr) ?? 0) + 1)
      decadeCounts.set(w.decade, (decadeCounts.get(w.decade) ?? 0) + 1)
      const dt = new Date(`${w.watched_date}T00:00:00Z`)
      if (!Number.isNaN(dt.getTime())) weekdayCounts.set(dt.getUTCDay(), (weekdayCounts.get(dt.getUTCDay()) ?? 0) + 1)
      if (w.rating !== null) starCounts.set(w.rating, (starCounts.get(w.rating) ?? 0) + 1)
      const tc = titleCounts.get(w.movie_key) ?? { title: w.title, count: 0 }
      tc.count += w.rewatch ? 2 : 1
      titleCounts.set(w.movie_key, tc)

      if (w.director !== 'Independent / Uncataloged') {
        genreCounts.set(w.primary_genre, (genreCounts.get(w.primary_genre) ?? 0) + 1)
        if (w.country !== 'USA' && w.country !== 'UK' && w.country !== 'International') {
          intlCountries.set(w.country, (intlCountries.get(w.country) ?? 0) + 1)
        }
      }
    })

    const topGenres = [...genreCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([g, c]) => `${g} (${c})`)
      .join(' · ')
    const topDecades = [...decadeCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([d, c]) => `${d} (${c})`)
      .join(' · ')
    const peakMonth = [...monthCounts.entries()].sort((a, b) => b[1] - a[1])[0]
    const peakLogYear = [...yearLoggedCounts.entries()].sort((a, b) => b[1] - a[1])[0]
    const topWeekday = [...weekdayCounts.entries()].sort((a, b) => b[1] - a[1])[0]
    const weekendLogs = (weekdayCounts.get(0) ?? 0) + (weekdayCounts.get(5) ?? 0) + (weekdayCounts.get(6) ?? 0)
    const weekendPct = userWatches.length ? Math.round((weekendLogs / userWatches.length) * 100) : 0
    const modeStar = [...starCounts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]
    const fourPlusCount = ratedWatches.filter((w) => (w.rating ?? 0) >= 4).length
    const fourPlusPct = ratedWatches.length ? Math.round((fourPlusCount / ratedWatches.length) * 100) : 0
    const unratedCount = userWatches.length - ratedWatches.length
    const topIntl = [...intlCountries.entries()].sort((a, b) => b[1] - a[1])[0]
    const fiveStarPct = ratedWatches.length ? Math.round((user.five_star_count / ratedWatches.length) * 100) : 0

    const byReleaseYear = [...userWatches].filter((w) => w.year > 1880).sort((a, b) => a.year - b.year)
    const oldestFilm = byReleaseYear[0]
    const newestFilm = byReleaseYear[byReleaseYear.length - 1]
    const classicCount = byReleaseYear.filter((w) => w.year < 2000).length
    const mostRewatched = [...titleCounts.values()].filter((v) => v.count >= 2).sort((a, b) => b.count - a.count)[0]
    const userWatchlist = data.movie_night_picks.filter((p) => p.watchlist_users.includes(user.user_id))

    const userAlign = crowd?.per_user.find((p) => p.user_id === user.user_id)
    const matchedCount = userAlign?.matched_count ?? (data.user_stats.length === 1 ? data.solo_imdb?.matched_count ?? 0 : 0)
    const imdbPct = userAlign?.imdb_match_pct ?? data.solo_imdb?.agreement_pct ?? 0
    const lbPct = userAlign?.letterboxd_match_pct ?? data.solo_imdb?.letterboxd_agreement_pct ?? 0
    const leans = userAlign?.leans_toward ?? (lbPct - imdbPct >= 1.5 ? 'Letterboxd' : imdbPct - lbPct >= 1.5 ? 'IMDb' : 'Balanced')

    const personalSlides: WrappedSlide[] = [
      {
        eyebrow: `${user.avatar} ${user.display_name} · Wrapped`,
        headline: `You are “${user.archetype}”.`,
        statBig: `${user.total_watches} films`,
        subtext: `${user.unique_films} unique titles logged across ${decadeCounts.size} decade(s)${byReleaseYear.length ? ` (${oldestFilm.year}–${newestFilm.year})` : ''}${user.countries_count >= 2 && topIntl ? `, spanning ${user.countries_count} countries led internationally by ${topIntl[0]}` : ''}.`,
        footer: `${user.favorite_decade} · ${user.favorite_genre !== 'Custom Mix' ? user.favorite_genre : `${user.avg_rating}★ avg`}`,
        variant: 'ink',
      },
      {
        eyebrow: 'Star Curve & Rating DNA',
        headline: modeStar
          ? `${modeStar[0]}★ is your signature rating (${modeStar[1]}×).`
          : `You logged ${user.total_watches} films.`,
        statBig: ratedWatches.length ? `${fourPlusPct}% at 4★+` : `${user.total_watches} watched`,
        subtext: ratedWatches.length
          ? `${fourPlusCount} of your ${ratedWatches.length} rated films earned 4.0★ or higher (avg ${user.avg_rating}★).${unratedCount > 0 ? ` Plus ${unratedCount} unrated diary log(s).` : ''}`
          : 'Import ratings in Letterboxd to unlock your star distribution curve.',
        footer: `Personal spread: ±${user.rating_stddev}★`,
        variant: 'cream',
      },
      {
        eyebrow: 'Crown Jewels vs. Toughest Critique',
        headline: favMovie ? `Peak love: “${favMovie.title}” (${favMovie.year}).` : 'Rating Highlights',
        statBig: `${user.five_star_count} five-stars`,
        subtext: `${user.five_star_count} masterpieces (${fiveStarPct}% of rated films).${lowMovie && favMovie && lowMovie.movie_key !== favMovie.movie_key ? ` Toughest score: “${lowMovie.title}” at ${lowMovie.rating}★.` : ''}`,
        footer: '100% from your uploaded ratings',
        variant: 'orange',
      },
      ...(oldestFilm && newestFilm
        ? [
            {
              eyebrow: 'Cinema Time Machine',
              headline: `From ${oldestFilm.year} to ${newestFilm.year} (${newestFilm.year - oldestFilm.year} years wide).`,
              statBig: `${user.favorite_decade} (${decadeCounts.get(user.favorite_decade) ?? 0})`,
              subtext: `Oldest watch: “${oldestFilm.title}” (${oldestFilm.year}). Latest release: “${newestFilm.title}” (${newestFilm.year}). Top eras: ${topDecades}. ${classicCount > 0 ? `${classicCount} pre-2000 classic(s).` : ''}`,
              footer: 'Era footprint across all logs',
              variant: 'ink' as const,
            },
          ]
        : []),
      {
        eyebrow: 'Binge Clock & Weekly Habit',
        headline: peakMonth ? `Peak month: ${peakMonth[0]} (${peakMonth[1]} films).` : 'Watch Schedule',
        statBig: topWeekday ? `${WEEKDAYS[topWeekday[0]]}s` : `${user.total_watches} logs`,
        subtext: `${topWeekday ? `${WEEKDAYS[topWeekday[0]]} is your #1 movie day (${topWeekday[1]} logs). ` : ''}${weekendPct}% of your watches happen Fri–Sun.${peakLogYear ? ` Biggest calendar year: ${peakLogYear[0]} (${peakLogYear[1]} films).` : ''}`,
        footer: `${monthCounts.size} active month(s)`,
        variant: 'cream',
      },
      {
        eyebrow: 'Comfort & Rewatch Vault',
        headline:
          user.rewatch_count > 0
            ? `${user.rewatch_count} comfort rewatch(es) on record.`
            : 'All first-time discoveries so far.',
        statBig: `${user.rewatch_pct}% rewatch`,
        subtext: `${mostRewatched ? `Return favorite: “${mostRewatched.title}”. ` : ''}You wrote reviews on ${user.review_count} film(s) (${user.total_watches ? Math.round((user.review_count / user.total_watches) * 100) : 0}% of watches).`,
        footer: 'Diary loyalty check',
        variant: 'orange',
      },
      ...(topGenres
        ? [
            {
              eyebrow: 'Genre & Runtime Footprint',
              headline: `Dominant lane: ${topGenres.split(' · ')[0]}.`,
              statBig: user.runtime_sweet_spot,
              subtext: `Across matched catalog titles, your top genres are ${topGenres}. Estimated marathon runtime: ~${Math.round(user.total_minutes / 60)} hours.`,
              footer: 'Genre profile from matched titles',
              variant: 'ink' as const,
            },
          ]
        : []),
      ...(user.secret_darling_director !== 'Custom Mix'
        ? [
            {
              eyebrow: 'Favorite Matched Director',
              headline: `You rate ${user.secret_darling_director} above the crowd.`,
              statBig: `+${user.darling_gap}★`,
              subtext: favMovie ? `Your highest highlight: ${favMovie.title} (${favMovie.rating ?? '—'}★).` : 'Strong director affinity across shared catalog watches.',
              footer: `Avg rating: ${user.avg_rating}★`,
              variant: 'cream' as const,
            },
          ]
        : []),
      ...(verifiedHotTake
        ? [
            {
              eyebrow: 'Spiciest Verified Split vs. World',
              headline: `${verifiedHotTake.title} (${verifiedHotTake.year})`,
              statBig: `${verifiedHotTake.rating ?? '—'}★ vs ${verifiedHotTake.global_rating}★`,
              subtext: hotTakeClip
                ? `“${hotTakeClip}”`
                : `You differed by ${Math.abs(verifiedHotTake.rating_vs_global ?? 0).toFixed(1)}★ from global scores across catalog-matched ratings.`,
              footer: 'Verified catalog comparison',
              variant: 'orange' as const,
            },
          ]
        : []),
      ...(matchedCount > 0
        ? [
            {
              eyebrow: 'Team Letterboxd vs. Team IMDb',
              headline:
                leans === 'Balanced'
                  ? 'You walk the line between IMDb and Letterboxd.'
                  : `Your taste leans Team ${leans}.`,
              statBig: `${lbPct}% LB · ${imdbPct}% IMDb`,
              subtext: userAlign
                ? `Your avg ${userAlign.avg_user}★ vs. IMDb ${userAlign.avg_imdb}★ and Letterboxd ${userAlign.avg_letterboxd}★ across ${matchedCount} matched catalog title(s).`
                : `Measured across ${matchedCount} verified catalog matches.`,
              footer: 'Only uses matched catalog scores',
              variant: 'ink' as const,
            },
          ]
        : []),
      ...(userWatchlist.length > 0
        ? [
            {
              eyebrow: 'Up Next From Your Watchlist',
              headline: `Queue starter: “${userWatchlist[0].title}” (${userWatchlist[0].year}).`,
              statBig: `${userWatchlist.length} queued`,
              subtext: `Top unwatched watchlist picks waiting for movie night: ${userWatchlist.slice(0, 3).map((w) => w.title).join(', ')}.`,
              footer: 'Open Movie Night Picker to spin the wheel',
              variant: 'cream' as const,
            },
          ]
        : []),
    ]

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
    let statSize = 104
    ctx.font = `bold ${statSize}px Inter, sans-serif`
    while (ctx.measureText(current.statBig).width > 880 && statSize > 52) {
      statSize -= 8
      ctx.font = `bold ${statSize}px Inter, sans-serif`
    }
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
                fontSize: 'clamp(2.1rem, 4.4vw, 3.25rem)',
                fontWeight: 900,
                color: current.variant === 'ink' ? '#D9541E' : '#111111',
                letterSpacing: '-0.03em',
                lineHeight: 1.08,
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
              <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                {safeIdx + 1} / {slides.length} · {current.footer}
              </span>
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
