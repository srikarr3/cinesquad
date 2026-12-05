import JSZip from 'jszip'
import type {
  InfluenceEdge,
  MovieDim,
  MovieNightPick,
  MonthlyVibe,
  SoloImdbSummary,
  SpicyDisagreement,
  SquadLakehouse,
  TasteSimilarity,
  UserStat,
  WatchEntry,
} from '../types'

const PALETTE = ['#D9541E', '#111111', '#A8380B', '#433F39', '#BF4615', '#625D54']
const AVATARS = ['🎞️', '🌙', '🍿', '🕯️', '🎬', '📽️']

export interface NamedZipInput {
  id: string
  name: string
  file: File
}

export interface CompactWatch {
  t: string
  y: number
  d: string
  r: number | null
  rw?: boolean
  rev?: string
}

export interface UserSnapshotBundle {
  version: 1
  name: string
  source: string
  watches: CompactWatch[]
  watchlist: { t: string; y: number }[]
}

export function defaultNameFromFile(fileName: string): string {
  const base = fileName
    .replace(/\.cinesquad\.json$/i, '')
    .replace(/\.zip$/i, '')
    .replace(/^letterboxd-/i, '')
    .split(/[-_]/)[0]
    .trim()
  if (!base) return 'Friend'
  return base.charAt(0).toUpperCase() + base.slice(1)
}

function normalizeTitle(title: string): string {
  return (title || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’`".,:;!?()[\]\-–—/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function safeYear(raw: string | undefined): number | null {
  if (!raw) return null
  const n = Number.parseInt(raw.trim(), 10)
  return Number.isFinite(n) && n > 1880 && n < 2100 ? n : null
}

function safeRating(raw: string | undefined): number | null {
  if (!raw) return null
  const s = raw.trim()
  if (!s || s === '\\N' || s === 'N/A' || s === '-') return null
  const n = Number(s)
  if (!Number.isFinite(n) || n <= 0 || n > 5) return null
  return Math.round(n * 2) / 2
}

function cleanDate(raw: string | undefined): string {
  const s = (raw || '').trim()
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : '2026-01-01'
}

function parseCsv(rawText: string): Record<string, string>[] {
  const text = rawText.replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    const next = text[i + 1]
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        cell += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && next === '\n') i++
      row.push(cell)
      if (row.some((v) => v.trim() !== '')) rows.push(row)
      row = []
      cell = ''
    } else {
      cell += ch
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell)
    if (row.some((v) => v.trim() !== '')) rows.push(row)
  }
  if (rows.length < 2) return []
  const headers = rows[0].map((h) => h.trim())
  return rows.slice(1).map((vals) => {
    const obj: Record<string, string> = {}
    headers.forEach((h, idx) => {
      obj[h] = (vals[idx] ?? '').trim()
    })
    return obj
  })
}

/** Parse either a Letterboxd .zip export OR a shared .cinesquad.json snapshot into a compact bundle. */
export async function parseInputToBundle(entry: NamedZipInput): Promise<UserSnapshotBundle> {
  const lower = entry.file.name.toLowerCase()
  if (lower.endsWith('.json')) {
    const parsed = JSON.parse(await entry.file.text()) as UserSnapshotBundle
    return {
      version: 1,
      name: entry.name.trim() || parsed.name || defaultNameFromFile(entry.file.name),
      source: entry.file.name,
      watches: Array.isArray(parsed.watches) ? parsed.watches : [],
      watchlist: Array.isArray(parsed.watchlist) ? parsed.watchlist : [],
    }
  }

  const zip = await JSZip.loadAsync(entry.file)
  const readEntry = async (entryName: string) => {
    const hit = Object.values(zip.files).find((zf) => !zf.dir && zf.name.split('/').pop() === entryName)
    return hit ? parseCsv(await hit.async('string')) : []
  }

  const diary = await readEntry('diary.csv')
  const ratings = await readEntry('ratings.csv')
  const reviews = await readEntry('reviews.csv')
  const watched = await readEntry('watched.csv')
  const watchlistRows = await readEntry('watchlist.csv')

  const ratingLookup = new Map<string, { t: string; y: number; r: number; d: string }>()
  ratings.forEach((r) => {
    const y = safeYear(r['Year'])
    const val = safeRating(r['Rating'])
    if (r['Name'] && y && val !== null) {
      const key = `${normalizeTitle(r['Name'])}__${y}`
      ratingLookup.set(key, { t: r['Name'].trim(), y, r: val, d: cleanDate(r['Date']) })
    }
  })

  const reviewLookup = new Map<string, { t: string; y: number; rev: string; r: number | null; d: string; rw: boolean }>()
  reviews.forEach((r) => {
    const y = safeYear(r['Year'])
    if (r['Name'] && y) {
      const key = `${normalizeTitle(r['Name'])}__${y}`
      reviewLookup.set(key, {
        t: r['Name'].trim(),
        y,
        rev: (r['Review'] || '').trim(),
        r: safeRating(r['Rating']),
        d: cleanDate(r['Watched Date'] || r['Date']),
        rw: (r['Rewatch'] || '').toLowerCase() === 'yes',
      })
    }
  })

  const entries = new Map<string, CompactWatch>()
  const seenKeys = new Set<string>()

  const upsert = (t: string, y: number, d: string, r: number | null, rw: boolean, rev: string) => {
    const norm = `${normalizeTitle(t)}__${y}`
    const dedup = `${norm}__${d}`
    const cur = entries.get(dedup)
    if (cur) {
      if (r !== null && cur.r === null) cur.r = r
      if (rev && !cur.rev) cur.rev = rev
      if (rw) cur.rw = true
      return
    }
    entries.set(dedup, {
      t: t.trim(),
      y,
      d,
      r,
      ...(rw ? { rw: true } : {}),
      ...(rev ? { rev } : {}),
    })
  }

  for (const row of diary) {
    const y = safeYear(row['Year'])
    if (!row['Name'] || !y) continue
    const k = `${normalizeTitle(row['Name'])}__${y}`
    seenKeys.add(k)
    const r = safeRating(row['Rating']) ?? ratingLookup.get(k)?.r ?? null
    const rev = reviewLookup.get(k)?.rev ?? ''
    upsert(row['Name'], y, cleanDate(row['Watched Date'] || row['Date']), r, (row['Rewatch'] || '').toLowerCase() === 'yes', rev)
  }

  reviewLookup.forEach((info, k) => {
    if (!seenKeys.has(k)) {
      seenKeys.add(k)
      upsert(info.t, info.y, info.d, info.r ?? ratingLookup.get(k)?.r ?? null, info.rw, info.rev)
    }
  })

  ratingLookup.forEach((info, k) => {
    if (!seenKeys.has(k)) {
      seenKeys.add(k)
      upsert(info.t, info.y, info.d, info.r, false, '')
    }
  })

  for (const row of watched) {
    const y = safeYear(row['Year'])
    if (!row['Name'] || !y) continue
    const k = `${normalizeTitle(row['Name'])}__${y}`
    if (!seenKeys.has(k)) {
      seenKeys.add(k)
      upsert(row['Name'], y, cleanDate(row['Date']), null, false, '')
    }
  }

  const wlSeen = new Set<string>()
  const watchlist: { t: string; y: number }[] = []
  for (const row of watchlistRows) {
    const y = safeYear(row['Year'])
    if (!row['Name'] || !y) continue
    const k = `${normalizeTitle(row['Name'])}__${y}`
    if (!wlSeen.has(k)) {
      wlSeen.add(k)
      watchlist.push({ t: row['Name'].trim(), y })
    }
  }

  return {
    version: 1,
    name: entry.name.trim() || defaultNameFromFile(entry.file.name),
    source: entry.file.name,
    watches: [...entries.values()],
    watchlist,
  }
}

/** Parse a pasted Letterboxd public RSS XML feed into a UserSnapshotBundle. */
export function parseRssXmlToBundle(username: string, xmlText: string): UserSnapshotBundle {
  const parser = new DOMParser()
  const doc = parser.parseFromString(xmlText, 'application/xml')
  const items = Array.from(doc.querySelectorAll('channel > item'))
  const watches: CompactWatch[] = []

  const getTag = (el: Element, local: string): string => {
    const byLocal = el.getElementsByTagNameNS('*', local)
    if (byLocal.length > 0 && byLocal[0].textContent) return byLocal[0].textContent.trim()
    const direct = el.getElementsByTagName(local)
    return direct.length > 0 && direct[0].textContent ? direct[0].textContent.trim() : ''
  }

  items.forEach((item) => {
    const title = getTag(item, 'filmTitle')
    const year = safeYear(getTag(item, 'filmYear'))
    if (!title || !year) return
    const rating = safeRating(getTag(item, 'memberRating'))
    const rewatch = getTag(item, 'rewatch').toLowerCase() === 'yes'
    const watchedDate = cleanDate(getTag(item, 'watchedDate') || '2026-01-01')
    const rawDesc = getTag(item, 'description').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
    const rev = rawDesc.toLowerCase().startsWith('watched on ') ? '' : rawDesc
    watches.push({
      t: title,
      y: year,
      d: watchedDate,
      r: rating,
      ...(rewatch ? { rw: true } : {}),
      ...(rev ? { rev } : {}),
    })
  })

  return {
    version: 1,
    name: username.trim().replace(/^@/, '') || 'Friend',
    source: `letterboxd.com/${username}/rss/`,
    watches,
    watchlist: [],
  }
}

async function deflateToB64Url(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text)
  if (typeof CompressionStream !== 'undefined') {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))
    const buf = await new Response(stream).arrayBuffer()
    const compressed = new Uint8Array(buf)
    let bin = ''
    compressed.forEach((b) => {
      bin += String.fromCharCode(b)
    })
    return 'z' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  }
  let bin = ''
  bytes.forEach((b) => {
    bin += String.fromCharCode(b)
  })
  return 'r' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function inflateFromB64Url(token: string): Promise<string> {
  const mode = token[0]
  const raw = token.slice(1)
  let b64 = raw.replace(/-/g, '+').replace(/_/g, '/')
  while (b64.length % 4) b64 += '='
  const bin = atob(b64)
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
  if (mode === 'z' && typeof DecompressionStream !== 'undefined') {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
    const buf = await new Response(stream).arrayBuffer()
    return new TextDecoder().decode(buf)
  }
  return new TextDecoder().decode(bytes)
}

/** Encode a compact taste snapshot using catalog-index packing + deflate-raw into a short #s= URL. */
export async function encodeBundleShareLink(
  bundle: UserSnapshotBundle,
  catalogMovies: MovieDim[] = [],
): Promise<string> {
  const idxByKey = new Map<string, number>()
  catalogMovies.forEach((m, idx) => idxByKey.set(`${normalizeTitle(m.title)}__${m.year}`, idx))

  const topWatches = [...bundle.watches]
    .filter((w) => w.r !== null)
    .sort((a, b) => (b.r ?? 0) - (a.r ?? 0) || b.d.localeCompare(a.d))
    .slice(0, 45)

  const matchedPairs: [number, number][] = []
  const extraTuples: [string, number, number][] = []

  topWatches.forEach((w) => {
    const r2 = Math.round((w.r ?? 0) * 2)
    const idx = idxByKey.get(`${normalizeTitle(w.t)}__${w.y}`)
    if (idx !== undefined) {
      matchedPairs.push([idx, r2])
    } else if (extraTuples.length < 15) {
      extraTuples.push([w.t.slice(0, 40), w.y, r2])
    }
  })

  const payload = [bundle.name.slice(0, 24), matchedPairs, extraTuples]
  const token = await deflateToB64Url(JSON.stringify(payload))
  const baseUrl = window.location.href.split('#')[0].split('?')[0]
  return `${baseUrl}#s=${token}`
}

export interface ShareablePredPayload {
  v: 1
  q: string
  by: string
  stake: number
  side: 'YES' | 'NO'
}

/** Short, human-readable shareable custom prediction URL (#p=Name~50~Y~Question). */
export function encodeCustomPredLink(pred: ShareablePredPayload): string {
  const by = encodeURIComponent(pred.by.trim().slice(0, 24) || 'Friend')
  const side = pred.side === 'NO' ? 'N' : 'Y'
  const q = encodeURIComponent(pred.q.trim().slice(0, 120)).replace(/%20/g, '+')
  const baseUrl = window.location.href.split('#')[0].split('?')[0]
  return `${baseUrl}#p=${by}~${pred.stake}~${side}~${q}`
}

export function decodeCustomPredFromHash(hash: string): ShareablePredPayload | null {
  const shortMatch = hash.match(/p=([^&#]+)/)
  if (shortMatch) {
    try {
      const parts = shortMatch[1].split('~')
      if (parts.length >= 4) {
        const by = decodeURIComponent(parts[0].replace(/\+/g, ' ')).trim() || 'A friend'
        const stake = Number.parseInt(parts[1], 10)
        const side = parts[2] === 'N' ? 'NO' : 'YES'
        const q = decodeURIComponent(parts.slice(3).join('~').replace(/\+/g, ' ')).trim()
        if (q) {
          return {
            v: 1,
            q: q.slice(0, 140),
            by: by.slice(0, 40),
            stake: Number.isFinite(stake) && stake >= 10 ? stake : 50,
            side,
          }
        }
      }
    } catch {
      // Fall through to legacy format
    }
  }

  const m = hash.match(/pred=([A-Za-z0-9\-_]+)/)
  if (!m) return null
  try {
    let b64 = m[1].replace(/-/g, '+').replace(/_/g, '/')
    while (b64.length % 4) b64 += '='
    const binary = atob(b64)
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as ShareablePredPayload
    if (!parsed || typeof parsed.q !== 'string' || !parsed.q.trim()) return null
    return {
      v: 1,
      q: parsed.q.trim().slice(0, 140),
      by: (parsed.by || 'A friend').trim().slice(0, 40),
      stake: Number.isFinite(parsed.stake) && parsed.stake >= 10 ? parsed.stake : 50,
      side: parsed.side === 'NO' ? 'NO' : 'YES',
    }
  } catch {
    return null
  }
}

export async function decodeBundleFromHash(
  hash: string,
  catalogMovies: MovieDim[] = [],
): Promise<UserSnapshotBundle | null> {
  const shortMatch = hash.match(/s=([A-Za-z0-9\-_]+)/)
  if (shortMatch) {
    try {
      const json = await inflateFromB64Url(shortMatch[1])
      const [name, matchedPairs, extraTuples] = JSON.parse(json) as [
        string,
        [number, number][],
        [string, number, number][],
      ]
      const watches: CompactWatch[] = []
      ;(matchedPairs || []).forEach(([idx, r2]) => {
        const m = catalogMovies[idx]
        if (m) {
          watches.push({ t: m.title, y: m.year, d: '2026-01-01', r: r2 / 2 })
        }
      })
      ;(extraTuples || []).forEach(([t, y, r2]) => {
        watches.push({ t, y, d: '2026-01-01', r: r2 / 2 })
      })
      return {
        version: 1,
        name: name || 'Friend',
        source: 'share-link',
        watches,
        watchlist: [],
      }
    } catch {
      return null
    }
  }

  const m = hash.match(/share=([A-Za-z0-9\-_]+)/)
  if (!m) return null
  try {
    let b64 = m[1].replace(/-/g, '+').replace(/_/g, '/')
    while (b64.length % 4) b64 += '='
    const binary = atob(b64)
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
    const json = new TextDecoder().decode(bytes)
    const parsed = JSON.parse(json) as UserSnapshotBundle
    if (!parsed || !Array.isArray(parsed.watches)) return null
    return parsed
  } catch {
    return null
  }
}

/** Convert an existing SquadLakehouse user into a UserSnapshotBundle (for Compare vs Critics). */
export function lakehouseUserToBundle(squad: SquadLakehouse, userId: string): UserSnapshotBundle {
  const stat = squad.user_stats.find((u) => u.user_id === userId)
  const watches = squad.all_watches
    .filter((w) => w.user_id === userId)
    .map((w) => ({
      t: w.title,
      y: w.year,
      d: w.watched_date,
      r: w.rating,
      ...(w.rewatch ? { rw: true } : {}),
      ...(w.review_text ? { rev: w.review_text } : {}),
    }))
  return {
    version: 1,
    name: stat?.display_name ?? userId,
    source: 'built-in-critic',
    watches,
    watchlist: [],
  }
}

export function buildSquadFromBundles(
  bundles: UserSnapshotBundle[],
  catalogMovies: MovieDim[],
): SquadLakehouse {
  const exactMap = new Map<string, MovieDim>()
  const byTitleMap = new Map<string, MovieDim[]>()
  const movieMap = new Map<string, MovieDim>()
  const catalogKeySet = new Set<string>()

  catalogMovies.forEach((m) => {
    const norm = normalizeTitle(m.title)
    exactMap.set(`${norm}__${m.year}`, m)
    movieMap.set(m.movie_key, m)
    catalogKeySet.add(m.movie_key)
    const arr = byTitleMap.get(norm) ?? []
    arr.push(m)
    byTitleMap.set(norm, arr)
  })

  const resolveMovie = (title: string, year: number): MovieDim => {
    const norm = normalizeTitle(title)
    const exact = exactMap.get(`${norm}__${year}`)
    if (exact) return exact
    const near = (byTitleMap.get(norm) ?? []).filter((c) => Math.abs(c.year - year) <= 1)
    if (near.length === 1) return near[0]
    const mk = `${norm}__${year}`
    const existing = movieMap.get(mk)
    if (existing) return existing
    const fallback: MovieDim = {
      movie_key: mk,
      title: title.trim(),
      year,
      decade: `${Math.floor(year / 10) * 10}s`,
      director: 'Independent / Uncataloged',
      genres: 'Drama',
      primary_genre: 'Drama',
      country: 'International',
      runtime_min: 115,
      global_rating: 3.8,
      tagline: 'Imported from Letterboxd export.',
      accent_hex: '#D9541E',
    }
    movieMap.set(mk, fallback)
    return fallback
  }

  const allWatches: WatchEntry[] = []
  const watchlistByMovie = new Map<string, string[]>()
  const userMeta: { user_id: string; display_name: string; avatar: string; color: string; bio: string }[] = []
  const usedIds = new Set<string>()

  bundles.forEach((bundle, i) => {
    const cleanDisplay = bundle.name.trim() || `Friend ${i + 1}`
    let uid = cleanDisplay.toLowerCase().replace(/[^a-z0-9]+/g, '-') || `friend-${i + 1}`
    while (usedIds.has(uid)) {
      uid = `${uid}-${i + 1}`
    }
    usedIds.add(uid)

    userMeta.push({
      user_id: uid,
      display_name: cleanDisplay,
      avatar: AVATARS[i % AVATARS.length],
      color: PALETTE[i % PALETTE.length],
      bio: bundle.source === 'built-in-critic' ? 'Built-in squad critic' : `Imported (${bundle.source})`,
    })

    const rawUserWatches: WatchEntry[] = bundle.watches.map((w) => {
      const dim = resolveMovie(w.t, w.y)
      return {
        user_id: uid,
        movie_key: dim.movie_key,
        title: dim.title,
        year: dim.year,
        decade: dim.decade,
        director: dim.director,
        genres: dim.genres,
        primary_genre: dim.primary_genre,
        country: dim.country,
        runtime_min: dim.runtime_min,
        global_rating: dim.global_rating,
        tagline: dim.tagline,
        accent_hex: dim.accent_hex,
        watched_date: w.d,
        watch_month: w.d.slice(0, 7),
        rating: w.r,
        z_score_rating: null,
        rating_vs_global: w.r !== null ? Number((w.r - dim.global_rating).toFixed(2)) : null,
        rewatch: !!w.rw,
        tags: '',
        review_text: w.rev ?? '',
        letterboxd_uri: '',
      }
    })

    const dateCounts = new Map<string, number>()
    rawUserWatches.forEach((w) => dateCounts.set(w.watched_date, (dateCounts.get(w.watched_date) ?? 0) + 1))

    const rated = rawUserWatches.filter((w) => w.rating !== null).map((w) => w.rating as number)
    const mean = rated.length ? rated.reduce((a, b) => a + b, 0) / rated.length : 3.5
    const variance = rated.length ? rated.reduce((s, r) => s + (r - mean) ** 2, 0) / rated.length : 0.5
    const std = Math.max(Math.sqrt(variance), 0.35)

    rawUserWatches.forEach((w) => {
      if (w.rating !== null) {
        w.z_score_rating = Number(((w.rating - mean) / std).toFixed(3))
      }
      w.is_batch_log = (dateCounts.get(w.watched_date) ?? 0) >= 6
      allWatches.push(w)
    })

    bundle.watchlist.forEach((item) => {
      const dim = resolveMovie(item.t, item.y)
      const list = watchlistByMovie.get(dim.movie_key) ?? []
      if (!list.includes(uid)) list.push(uid)
      watchlistByMovie.set(dim.movie_key, list)
    })
  })

  const userStats: UserStat[] = userMeta.map((u) => {
    const uw = allWatches.filter((w) => w.user_id === u.user_id)
    const rated = uw.filter((w) => w.rating !== null)
    const avg = rated.length ? rated.reduce((s, w) => s + (w.rating ?? 0), 0) / rated.length : 0
    const harsh = rated.length ? rated.reduce((s, w) => s + (w.rating_vs_global ?? 0), 0) / rated.length : 0
    const std = rated.length
      ? Math.sqrt(rated.reduce((s, w) => s + ((w.rating ?? 0) - avg) ** 2, 0) / rated.length)
      : 0
    const rewatches = uw.filter((w) => w.rewatch).length
    const rewatchPct = uw.length ? Number(((100 * rewatches) / uw.length).toFixed(1)) : 0
    const genreCounts = new Map<string, number>()
    const decadeCounts = new Map<string, number>()
    const countries = new Set<string>()
    const dirGaps = new Map<string, number[]>()
    uw.forEach((w) => {
      genreCounts.set(w.primary_genre, (genreCounts.get(w.primary_genre) ?? 0) + 1)
      decadeCounts.set(w.decade, (decadeCounts.get(w.decade) ?? 0) + 1)
      countries.add(w.country)
      if (w.rating_vs_global !== null && w.director !== 'Independent / Uncataloged') {
        const arr = dirGaps.get(w.director) ?? []
        arr.push(w.rating_vs_global)
        dirGaps.set(w.director, arr)
      }
    })
    const favGenre = [...genreCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'Drama'
    const favDecade = [...decadeCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '2020s'
    const topDir = [...dirGaps.entries()]
      .filter(([, vals]) => vals.length >= 2)
      .map(([dir, vals]) => ({ dir, gap: vals.reduce((a, b) => a + b, 0) / vals.length }))
      .sort((a, b) => b.gap - a.gap)[0]

    const archetype =
      harsh <= -0.35
        ? 'The Velvet Snob'
        : harsh >= 0.3
          ? 'The IMAX Hypebeast'
          : rewatchPct >= 20
            ? 'The Comfort Rewatcher'
            : countries.size >= 9
              ? 'The World Explorer'
              : 'The Midnight Auteur'

    return {
      ...u,
      total_watches: uw.length,
      unique_films: new Set(uw.map((w) => w.movie_key)).size,
      rewatch_count: rewatches,
      rewatch_pct: rewatchPct,
      avg_rating: Number(avg.toFixed(2)),
      harshness_index: Number(harsh.toFixed(2)),
      rating_stddev: Number(std.toFixed(2)),
      total_minutes: uw.reduce((s, w) => s + w.runtime_min, 0),
      countries_count: countries.size,
      five_star_count: rated.filter((w) => w.rating === 5).length,
      review_count: uw.filter((w) => w.review_text.length > 0).length,
      favorite_genre: favGenre,
      favorite_decade: favDecade,
      runtime_sweet_spot: 'Sweet Spot (105-135m)',
      secret_darling_director: topDir?.dir ?? 'Cinema Favorite',
      darling_gap: Number(Math.max(0.1, topDir?.gap ?? harsh + 0.4).toFixed(2)),
      archetype,
    }
  })

  let soloImdb: SoloImdbSummary | null = null
  if (userStats.length === 1) {
    const solo = userStats[0]
    const matchedRated = allWatches.filter(
      (w) => w.user_id === solo.user_id && w.rating !== null && catalogKeySet.has(w.movie_key),
    )
    const fallbackRated = matchedRated.length ? matchedRated : allWatches.filter((w) => w.user_id === solo.user_id && w.rating !== null)
    const diffs = fallbackRated.map((w) => Math.abs((w.rating ?? 0) - w.global_rating))
    const avgDiff = diffs.length ? diffs.reduce((a, b) => a + b, 0) / diffs.length : 0.5
    const agreementPct = Number(Math.max(25, Math.min(99, (1 - avgDiff / 2.2) * 100)).toFixed(1))
    const avgUser = fallbackRated.length
      ? Number((fallbackRated.reduce((s, w) => s + (w.rating ?? 0), 0) / fallbackRated.length).toFixed(2))
      : solo.avg_rating
    const avgImdb = fallbackRated.length
      ? Number((fallbackRated.reduce((s, w) => s + w.global_rating, 0) / fallbackRated.length).toFixed(2))
      : 4.1

    const splits = [...fallbackRated]
      .sort((a, b) => Math.abs((b.rating ?? 0) - b.global_rating) - Math.abs((a.rating ?? 0) - a.global_rating))
      .slice(0, 6)
      .map((w) => ({
        movie_key: w.movie_key,
        title: w.title,
        year: w.year,
        director: w.director,
        primary_genre: w.primary_genre,
        user_rating: w.rating ?? 0,
        global_rating: w.global_rating,
        gap: Number(Math.abs((w.rating ?? 0) - w.global_rating).toFixed(1)),
        review_text: w.review_text,
      }))

    soloImdb = {
      user_id: solo.user_id,
      matched_count: matchedRated.length,
      agreement_pct: agreementPct,
      avg_user_rating: avgUser,
      avg_imdb_rating: avgImdb,
      splits,
    }
  }

  const tasteSimilarity: TasteSimilarity[] = []
  for (let i = 0; i < userStats.length; i++) {
    for (let j = i + 1; j < userStats.length; j++) {
      const ua = userStats[i].user_id
      const ub = userStats[j].user_id
      const mapA = new Map(allWatches.filter((w) => w.user_id === ua && w.z_score_rating !== null).map((w) => [w.movie_key, w]))
      const mapB = new Map(allWatches.filter((w) => w.user_id === ub && w.z_score_rating !== null).map((w) => [w.movie_key, w]))
      const shared = [...mapA.keys()].filter((k) => mapB.has(k))
      if (!shared.length) continue
      const dot = shared.reduce((s, k) => s + (mapA.get(k)!.z_score_rating ?? 0) * (mapB.get(k)!.z_score_rating ?? 0), 0)
      const n1 = Math.sqrt(shared.reduce((s, k) => s + (mapA.get(k)!.z_score_rating ?? 0) ** 2, 0))
      const n2 = Math.sqrt(shared.reduce((s, k) => s + (mapB.get(k)!.z_score_rating ?? 0) ** 2, 0))
      const cos = n1 > 0 && n2 > 0 ? dot / (n1 * n2) : 0
      const sortedByGap = shared
        .map((k) => ({
          title: mapA.get(k)!.title,
          gap: Math.abs((mapA.get(k)!.rating ?? 0) - (mapB.get(k)!.rating ?? 0)),
          sum: (mapA.get(k)!.rating ?? 0) + (mapB.get(k)!.rating ?? 0),
        }))
        .sort((a, b) => b.gap - a.gap)
      const bestLove = [...sortedByGap].sort((a, b) => a.gap - b.gap || b.sum - a.sum)[0]
      tasteSimilarity.push({
        user_a: ua,
        user_b: ub,
        shared_count: shared.length,
        similarity_pct: Number((((cos + 1) / 2) * 100).toFixed(1)),
        biggest_love_title: bestLove.title,
        biggest_beef_title: sortedByGap[0].title,
        biggest_beef_gap: Number(sortedByGap[0].gap.toFixed(1)),
      })
    }
  }

  const edgeAcc = new Map<string, { influencer_id: string; follower_id: string; lags: number[]; titles: string[] }>()
  const watchesByMovie = new Map<string, WatchEntry[]>()
  allWatches.forEach((w) => {
    const arr = watchesByMovie.get(w.movie_key) ?? []
    arr.push(w)
    watchesByMovie.set(w.movie_key, arr)
  })

  watchesByMovie.forEach((list) => {
    for (const a of list) {
      if (a.is_batch_log) continue
      for (const b of list) {
        if (a.user_id === b.user_id || b.rewatch || b.is_batch_log) continue
        const diff = (new Date(b.watched_date).getTime() - new Date(a.watched_date).getTime()) / 86400000
        if (diff >= 1 && diff <= 21) {
          const key = `${a.user_id}__${b.user_id}`
          const cur = edgeAcc.get(key) ?? { influencer_id: a.user_id, follower_id: b.user_id, lags: [], titles: [] }
          cur.lags.push(diff)
          if (!cur.titles.includes(a.title)) cur.titles.push(a.title)
          edgeAcc.set(key, cur)
        }
      }
    }
  })

  const influenceGraph: InfluenceEdge[] = [...edgeAcc.values()]
    .map((e) => ({
      influencer_id: e.influencer_id,
      follower_id: e.follower_id,
      influenced_count: e.lags.length,
      avg_lag_days: Number((e.lags.reduce((a, b) => a + b, 0) / e.lags.length).toFixed(1)),
      sample_titles: e.titles.slice(0, 4).join(' · '),
    }))
    .sort((a, b) => b.influenced_count - a.influenced_count)

  const spicyDisagreements: SpicyDisagreement[] = []
  watchesByMovie.forEach((list, mk) => {
    const rated = list.filter((w) => w.rating !== null)
    if (rated.length < 2) return
    const ratings = rated.map((w) => w.rating as number)
    const spread = Math.max(...ratings) - Math.min(...ratings)
    if (spread < 1.5) return
    const m = movieMap.get(mk)!
    spicyDisagreements.push({
      movie_key: mk,
      title: m.title,
      year: m.year,
      director: m.director,
      primary_genre: m.primary_genre,
      accent_hex: m.accent_hex,
      watcher_count: rated.length,
      rating_spread: Number(spread.toFixed(1)),
      squad_avg: Number((ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(2)),
      global_rating: m.global_rating,
      takes: rated
        .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))
        .map((t) => ({
          user_id: t.user_id,
          rating: t.rating ?? 0,
          review_text: t.review_text,
          watched_date: t.watched_date,
        })),
    })
  })
  spicyDisagreements.sort((a, b) => b.rating_spread - a.rating_spread)

  const userIds = userStats.map((u) => u.user_id)
  const movieNightPicks: MovieNightPick[] = [...movieMap.values()]
    .filter((m) => {
      const watchedSet = new Set((watchesByMovie.get(m.movie_key) ?? []).map((w) => w.user_id))
      return userIds.filter((uid) => !watchedSet.has(uid)).length >= 1
    })
    .map((m) => {
      const watchedSet = new Set((watchesByMovie.get(m.movie_key) ?? []).map((w) => w.user_id))
      const unwatched = userIds.filter((uid) => !watchedSet.has(uid))
      const wlUsers = watchlistByMovie.get(m.movie_key) ?? []
      const perUserFit: Record<string, number> = {}
      userIds.forEach((uid) => {
        perUserFit[uid] = wlUsers.includes(uid) ? 92 : 76
      })
      const score = Number((72 + wlUsers.length * 9 + m.global_rating * 3).toFixed(1))
      return {
        ...m,
        watchlist_users: wlUsers,
        unwatched_users: unwatched,
        per_user_fit: perUserFit,
        compromise_score: score,
        reason: `${wlUsers.length} watchlist hit(s) · ${unwatched.length}/${userIds.length} unwatched · ${m.global_rating}★`,
      }
    })
    .sort((a, b) => b.compromise_score - a.compromise_score)
    .slice(0, 12)

  const monthMap = new Map<string, { watch_month: string; user_id: string; ratings: number[]; count: number }>()
  allWatches.forEach((w) => {
    const key = `${w.watch_month}__${w.user_id}`
    const cur = monthMap.get(key) ?? { watch_month: w.watch_month, user_id: w.user_id, ratings: [], count: 0 }
    cur.count++
    if (w.rating !== null) cur.ratings.push(w.rating)
    monthMap.set(key, cur)
  })
  const monthlyVibe: MonthlyVibe[] = [...monthMap.values()]
    .map((m) => ({
      watch_month: m.watch_month,
      user_id: m.user_id,
      watches: m.count,
      avg_rating: m.ratings.length ? Number((m.ratings.reduce((a, b) => a + b, 0) / m.ratings.length).toFixed(2)) : 0,
    }))
    .sort((a, b) => a.watch_month.localeCompare(b.watch_month))

  const sortedWatches = [...allWatches].sort((a, b) => b.watched_date.localeCompare(a.watched_date))
  const squadTitle =
    userStats.length === 1 ? `${userStats[0].display_name} vs. IMDb` : `${userStats.map((u) => u.display_name).slice(0, 3).join(' · ')} Squad`

  return {
    meta: {
      mode: 'real-browser-zip',
      generated_at: new Date().toISOString(),
      squad_name: squadTitle,
    },
    user_stats: userStats,
    taste_similarity: tasteSimilarity,
    influence_graph: influenceGraph,
    spicy_disagreements: spicyDisagreements.slice(0, 12),
    movie_night_picks: movieNightPicks,
    monthly_vibe: monthlyVibe,
    recent_watches: sortedWatches.slice(0, 60),
    all_watches: sortedWatches,
    movies: [...movieMap.values()],
    solo_imdb: soloImdb,
    games: {
      guess_rating: sortedWatches
        .filter((w) => w.rating !== null)
        .slice(0, 24)
        .map((w) => ({
          id: `gr_${w.user_id}_${w.movie_key}`,
          user_id: w.user_id,
          title: w.title,
          year: w.year,
          director: w.director,
          genres: w.genres,
          runtime_min: w.runtime_min,
          global_rating: w.global_rating,
          tagline: w.tagline,
          accent_hex: w.accent_hex,
          actual_rating: w.rating!,
          hint: `${w.primary_genre} · ${w.year} · ${w.runtime_min} min`,
        })),
      review_roast: sortedWatches
        .filter((w) => w.review_text.length >= 16)
        .slice(0, 24)
        .map((w) => ({
          id: `rr_${w.user_id}_${w.movie_key}`,
          actual_user_id: w.user_id,
          title: w.title,
          year: w.year,
          rating: w.rating,
          review_text: w.review_text,
          accent_hex: w.accent_hex,
        })),
    },
  }
}

export async function buildSquadFromNamedZips(
  inputs: NamedZipInput[],
  catalogMovies: MovieDim[],
): Promise<SquadLakehouse> {
  const bundles = await Promise.all(inputs.map((inp) => parseInputToBundle(inp)))
  return buildSquadFromBundles(bundles, catalogMovies)
}
