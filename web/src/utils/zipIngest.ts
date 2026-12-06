import JSZip from 'jszip'
import type {
  CrowdBenchmarkSummary,
  InfluenceEdge,
  MovieDim,
  MovieNightPick,
  MonthlyVibe,
  SoloImdbSummary,
  SpicyDisagreement,
  SquadLakehouse,
  TasteSimilarity,
  UserCrowdAlignment,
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

const NAMED_HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  ldquo: '“',
  rdquo: '”',
  ndash: '–',
  mdash: '—',
  hellip: '…',
}

/** Decode HTML entities/tags from Letterboxd CSV or RSS review text cleanly. */
export function cleanReviewText(raw: string): string {
  if (!raw) return ''
  return raw
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/?(p|div|blockquote|li|ul|ol|em|i|b|strong|a|span)[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10)
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : ''
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16)
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : ''
    })
    .replace(/&([a-z]+);/gi, (full, name) => NAMED_HTML_ENTITIES[name.toLowerCase()] ?? full)
    .replace(/\s+/g, ' ')
    .trim()
}

/** Trim long prose on a clean word boundary with ellipsis instead of cutting mid-word. */
export function clipAtWord(text: string, maxChars: number): string {
  const clean = text.trim()
  if (clean.length <= maxChars) return clean
  const slice = clean.slice(0, maxChars)
  const lastSpace = slice.lastIndexOf(' ')
  const cut = lastSpace >= Math.floor(maxChars * 0.55) ? slice.slice(0, lastSpace) : slice
  return `${cut.replace(/[,:;.\-–—]+$/, '').trimEnd()}…`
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
      watches: Array.isArray(parsed.watches)
        ? parsed.watches.map((w) => ({
            ...w,
            ...(w.rev ? { rev: cleanReviewText(w.rev) } : {}),
          }))
        : [],
      watchlist: Array.isArray(parsed.watchlist) ? parsed.watchlist : [],
    }
  }

  const zip = await JSZip.loadAsync(entry.file)
  const readEntry = async (entryPath: string) => {
    const isSubpath = entryPath.includes('/')
    const matches = Object.values(zip.files)
      .filter((zf) => {
        if (zf.dir) return false
        const parts = zf.name.replace(/\\/g, '/').split('/').filter(Boolean)
        if (parts.includes('deleted') || parts.includes('orphaned') || parts.includes('__MACOSX')) return false
        if (isSubpath) return parts.slice(-2).join('/') === entryPath
        return parts[parts.length - 1] === entryPath && !parts.includes('likes')
      })
      .sort((a, b) => a.name.length - b.name.length)
    const hit = matches[0]
    return hit ? parseCsv(await hit.async('string')) : []
  }

  const diary = await readEntry('diary.csv')
  const ratings = await readEntry('ratings.csv')
  const reviews = await readEntry('reviews.csv')
  const watched = await readEntry('watched.csv')
  const likedFilms = await readEntry('likes/films.csv')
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

  const reviewByDate = new Map<string, string>()
  const reviewLookup = new Map<string, { t: string; y: number; rev: string; r: number | null; d: string; rw: boolean }>()
  reviews.forEach((r) => {
    const y = safeYear(r['Year'])
    if (r['Name'] && y) {
      const key = `${normalizeTitle(r['Name'])}__${y}`
      const d = cleanDate(r['Watched Date'] || r['Date'])
      const cleanedRev = cleanReviewText(r['Review'] || '')
      if (cleanedRev) reviewByDate.set(`${key}__${d}`, cleanedRev)
      reviewLookup.set(key, {
        t: r['Name'].trim(),
        y,
        rev: cleanedRev,
        r: safeRating(r['Rating']),
        d,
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
    const d = cleanDate(row['Watched Date'] || row['Date'])
    seenKeys.add(k)
    const r = safeRating(row['Rating']) ?? ratingLookup.get(k)?.r ?? null
    const rev = reviewByDate.get(`${k}__${d}`) ?? reviewLookup.get(k)?.rev ?? ''
    upsert(row['Name'], y, d, r, (row['Rewatch'] || '').toLowerCase() === 'yes', rev)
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

  for (const row of likedFilms) {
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
    const rawDesc = cleanReviewText(getTag(item, 'description'))
    const rev = /^watched on /i.test(rawDesc) ? '' : rawDesc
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

async function deflateBytesToB64Url(bytes: Uint8Array): Promise<string> {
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

async function inflateB64UrlToBytes(token: string): Promise<Uint8Array> {
  const mode = token[0]
  const raw = token.slice(1)
  let b64 = raw.replace(/-/g, '+').replace(/_/g, '/')
  while (b64.length % 4) b64 += '='
  const bin = atob(b64)
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
  if (mode === 'z' && typeof DecompressionStream !== 'undefined') {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
    const buf = await new Response(stream).arrayBuffer()
    return new Uint8Array(buf)
  }
  return bytes
}

const EPOCH_MS = Date.UTC(2020, 0, 1)
const BIN_EPOCH_MS = Date.UTC(2022, 0, 1)
const UNIX_EPOCH_MS = 0
export const MAX_SHARE_WATCHES_PER_USER = 400

function dayOffsetToDate(offset: number): string {
  if (!Number.isFinite(offset)) return '2026-01-01'
  return new Date(EPOCH_MS + offset * 86400000).toISOString().slice(0, 10)
}

function binDayToDate(day: number): string {
  return new Date(BIN_EPOCH_MS + day * 86400000).toISOString().slice(0, 10)
}

function dateToUnixDay(iso: string): number {
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return 20454 // 2026-01-01
  return Math.max(0, Math.min(65535, Math.round((ms - UNIX_EPOCH_MS) / 86400000)))
}

function unixDayToDate(day: number): string {
  return new Date(UNIX_EPOCH_MS + day * 86400000).toISOString().slice(0, 10)
}

function encodeBoundedUtf8(te: TextEncoder, text: string, maxBytes: number): Uint8Array {
  let encoded = te.encode(text)
  if (encoded.length <= maxBytes) return encoded
  let lo = 0
  let hi = text.length
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (te.encode(text.slice(0, mid)).length <= maxBytes) lo = mid
    else hi = mid - 1
  }
  encoded = te.encode(text.slice(0, lo))
  return encoded
}

interface EncodePassLimits {
  maxWatches: number
  maxReviews: number
  reviewMaxChars: number
}

const DEFAULT_ENCODE_LIMITS: EncodePassLimits = {
  maxWatches: MAX_SHARE_WATCHES_PER_USER,
  maxReviews: 32,
  reviewMaxChars: 180,
}

function encodeBundlesBinary(
  bundles: UserSnapshotBundle[],
  idxByKey: Map<string, number>,
  includeCritics = false,
  limits: EncodePassLimits = DEFAULT_ENCODE_LIMITS,
): Uint8Array {
  const te = new TextEncoder()
  const flags = includeCritics ? 1 : 0
  const chunks: number[] = [4, flags, Math.min(bundles.length, 6)] // [version=4, flags, userCount]

  bundles.slice(0, 6).forEach((bundle) => {
    const nameBytes = encodeBoundedUtf8(te, bundle.name.trim() || 'Friend', 48)
    chunks.push(nameBytes.length, ...nameBytes)

    const sorted = [...bundle.watches]
      .sort((a, b) => b.d.localeCompare(a.d) || (b.r ?? -1) - (a.r ?? -1) || a.t.localeCompare(b.t))
      .slice(0, limits.maxWatches)

    const matched: { idx: number; meta: number; day: number; rev?: string }[] = []
    const extra: { titleBytes: Uint8Array; yearOff: number; meta: number; day: number; rev?: string }[] = []

    for (const w of sorted) {
      const idx = idxByKey.get(`${normalizeTitle(w.t)}__${w.y}`)
      const rCode = w.r !== null ? Math.round(w.r * 2) : 0
      const meta = ((rCode & 0xf) << 1) | (w.rw ? 1 : 0)
      const day = dateToUnixDay(w.d)
      const rev = w.rev?.trim()
      if (idx !== undefined && idx <= 255) {
        matched.push({ idx, meta, day, rev })
      } else {
        const titleBytes = encodeBoundedUtf8(te, w.t.trim(), 120)
        const yearOff = Math.max(0, Math.min(255, w.y - 1880))
        extra.push({ titleBytes, yearOff, meta, day, rev })
      }
    }

    chunks.push((matched.length >> 8) & 0xff, matched.length & 0xff)
    matched.forEach((m) => {
      chunks.push(m.idx & 0xff, m.meta & 0xff, (m.day >> 8) & 0xff, m.day & 0xff)
    })

    chunks.push((extra.length >> 8) & 0xff, extra.length & 0xff)
    extra.forEach((e) => {
      chunks.push(e.meta & 0xff, e.yearOff & 0xff, (e.day >> 8) & 0xff, e.day & 0xff, e.titleBytes.length, ...e.titleBytes)
    })

    const wlMatched: number[] = []
    const wlExtra: { titleBytes: Uint8Array; yearOff: number }[] = []
    const wlExtraSeen = new Set<string>()
    bundle.watchlist.forEach((item) => {
      const key = `${normalizeTitle(item.t)}__${item.y}`
      const idx = idxByKey.get(key)
      if (idx !== undefined && idx <= 255) {
        if (wlMatched.length < 80 && !wlMatched.includes(idx)) wlMatched.push(idx)
      } else if (wlExtra.length < 40 && !wlExtraSeen.has(key)) {
        wlExtraSeen.add(key)
        wlExtra.push({
          titleBytes: encodeBoundedUtf8(te, item.t.trim(), 100),
          yearOff: Math.max(0, Math.min(255, item.y - 1880)),
        })
      }
    })
    chunks.push(wlMatched.length, ...wlMatched)
    chunks.push(wlExtra.length)
    wlExtra.forEach((we) => {
      chunks.push(we.yearOff & 0xff, we.titleBytes.length, ...we.titleBytes)
    })

    const reviewCandidates = limits.maxReviews > 0
      ? [...matched, ...extra]
          .map((entry, watchIdx) => ({ watchIdx, day: entry.day, rev: entry.rev ? cleanReviewText(entry.rev) : '' }))
          .filter((c) => c.rev.length > 0)
          .sort((a, b) => b.day - a.day)
          .slice(0, limits.maxReviews)
      : []
    const reviewEntries = reviewCandidates.map((c) => ({
      watchIdx: c.watchIdx,
      revBytes: encodeBoundedUtf8(te, clipAtWord(c.rev, limits.reviewMaxChars), Math.min(200, limits.reviewMaxChars + 20)),
    }))
    chunks.push(reviewEntries.length)
    reviewEntries.forEach((re) => {
      chunks.push((re.watchIdx >> 8) & 0xff, re.watchIdx & 0xff, re.revBytes.length, ...re.revBytes)
    })
  })

  return new Uint8Array(chunks)
}

export interface ShareDecodeResult {
  bundles: UserSnapshotBundle[]
  includeCritics: boolean
}

function decodeBundlesBinary(bytes: Uint8Array, catalogMovies: MovieDim[]): ShareDecodeResult {
  const td = new TextDecoder()
  let pos = 0
  const ver = bytes[pos++]

  if (ver === 3) {
    const userCount = bytes[pos++]
    const out: UserSnapshotBundle[] = []
    for (let u = 0; u < userCount; u++) {
      const nameLen = bytes[pos++]
      const name = td.decode(bytes.slice(pos, pos + nameLen)) || 'Friend'
      pos += nameLen

      const matchedCount = bytes[pos++]
      const watches: CompactWatch[] = []
      for (let i = 0; i < matchedCount; i++) {
        const idx = bytes[pos++]
        const hi = bytes[pos++]
        const lo = bytes[pos++]
        const packed = (hi << 8) | lo
        const rCode = (packed >> 12) & 0xf
        const day = (packed >> 1) & 0x7ff
        const rw = (packed & 1) === 1
        const m = catalogMovies[idx]
        if (m) {
          watches.push({
            t: m.title,
            y: m.year,
            d: binDayToDate(day),
            r: rCode > 0 ? rCode / 2 : null,
            ...(rw ? { rw: true } : {}),
          })
        }
      }

      const wlCount = bytes[pos++]
      const watchlist: { t: string; y: number }[] = []
      for (let i = 0; i < wlCount; i++) {
        const idx = bytes[pos++]
        const m = catalogMovies[idx]
        if (m) watchlist.push({ t: m.title, y: m.year })
      }

      const extraLen = (bytes[pos++] << 8) | bytes[pos++]
      if (extraLen > 0) {
        const extraJson = td.decode(bytes.slice(pos, pos + extraLen))
        pos += extraLen
        const extra = JSON.parse(extraJson) as [string, number, number, number][]
        extra.forEach(([t, y, rCode, day]) => {
          watches.push({
            t,
            y,
            d: binDayToDate(day),
            r: rCode > 0 ? rCode / 2 : null,
          })
        })
      }

      out.push({ version: 1, name, source: 'share-link', watches, watchlist })
    }
    return { bundles: out, includeCritics: false }
  }

  if (ver !== 4) return { bundles: [], includeCritics: false }

  const flags = bytes[pos++]
  const includeCritics = (flags & 1) === 1
  const userCount = bytes[pos++]
  const out: UserSnapshotBundle[] = []

  for (let u = 0; u < userCount; u++) {
    const nameLen = bytes[pos++]
    const name = td.decode(bytes.slice(pos, pos + nameLen)) || 'Friend'
    pos += nameLen

    const matchedCount = (bytes[pos++] << 8) | bytes[pos++]
    const watches: CompactWatch[] = []
    for (let i = 0; i < matchedCount; i++) {
      const idx = bytes[pos++]
      const meta = bytes[pos++]
      const day = (bytes[pos++] << 8) | bytes[pos++]
      const rCode = (meta >> 1) & 0xf
      const rw = (meta & 1) === 1
      const m = catalogMovies[idx]
      if (m) {
        watches.push({
          t: m.title,
          y: m.year,
          d: unixDayToDate(day),
          r: rCode > 0 ? rCode / 2 : null,
          ...(rw ? { rw: true } : {}),
        })
      }
    }

    const extraCount = (bytes[pos++] << 8) | bytes[pos++]
    for (let i = 0; i < extraCount; i++) {
      const meta = bytes[pos++]
      const year = 1880 + bytes[pos++]
      const day = (bytes[pos++] << 8) | bytes[pos++]
      const tLen = bytes[pos++]
      const t = td.decode(bytes.slice(pos, pos + tLen)) || 'Untitled'
      pos += tLen
      const rCode = (meta >> 1) & 0xf
      const rw = (meta & 1) === 1
      watches.push({
        t,
        y: year,
        d: unixDayToDate(day),
        r: rCode > 0 ? rCode / 2 : null,
        ...(rw ? { rw: true } : {}),
      })
    }

    const wlMatchedCount = bytes[pos++]
    const watchlist: { t: string; y: number }[] = []
    for (let i = 0; i < wlMatchedCount; i++) {
      const idx = bytes[pos++]
      const m = catalogMovies[idx]
      if (m) watchlist.push({ t: m.title, y: m.year })
    }

    const wlExtraCount = bytes[pos++]
    for (let i = 0; i < wlExtraCount; i++) {
      const year = 1880 + bytes[pos++]
      const tLen = bytes[pos++]
      const t = td.decode(bytes.slice(pos, pos + tLen))
      pos += tLen
      if (t) watchlist.push({ t, y: year })
    }

    const revCount = bytes[pos++]
    for (let i = 0; i < revCount; i++) {
      const watchIdx = (bytes[pos++] << 8) | bytes[pos++]
      const rLen = bytes[pos++]
      const rev = td.decode(bytes.slice(pos, pos + rLen))
      pos += rLen
      if (watches[watchIdx] && rev) {
        watches[watchIdx].rev = rev
      }
    }

    out.push({ version: 1, name, source: 'share-link', watches, watchlist })
  }

  return { bundles: out, includeCritics }
}

function unpackBundleTuple(raw: unknown[], catalogMovies: MovieDim[]): UserSnapshotBundle {
  const [name, matched, extra, wlMatched, wlExtra, revs] = raw as [
    string,
    [number, number, number?, number?][],
    [string, number, number, number?, number?][],
    number[]?,
    [string, number][]?,
    [string, number, string][]?,
  ]

  const revLookup = new Map<string, string>()
  ;(revs || []).forEach(([t, y, text]) => {
    revLookup.set(`${normalizeTitle(t)}__${y}`, text)
  })

  const watches: CompactWatch[] = []
  ;(matched || []).forEach(([idx, r2, day, rw]) => {
    const m = catalogMovies[idx]
    if (!m) return
    const rev = revLookup.get(`${normalizeTitle(m.title)}__${m.year}`)
    watches.push({
      t: m.title,
      y: m.year,
      d: day !== undefined ? dayOffsetToDate(day) : '2026-01-01',
      r: r2 >= 0 ? r2 / 2 : null,
      ...(rw ? { rw: true } : {}),
      ...(rev ? { rev } : {}),
    })
  })
  ;(extra || []).forEach(([t, y, r2, day, rw]) => {
    const rev = revLookup.get(`${normalizeTitle(t)}__${y}`)
    watches.push({
      t,
      y,
      d: day !== undefined ? dayOffsetToDate(day) : '2026-01-01',
      r: r2 >= 0 ? r2 / 2 : null,
      ...(rw ? { rw: true } : {}),
      ...(rev ? { rev } : {}),
    })
  })

  const watchlist: { t: string; y: number }[] = []
  ;(wlMatched || []).forEach((idx) => {
    const m = catalogMovies[idx]
    if (m) watchlist.push({ t: m.title, y: m.year })
  })
  ;(wlExtra || []).forEach(([t, y]) => watchlist.push({ t, y }))

  return {
    version: 1,
    name: name || 'Friend',
    source: 'share-link',
    watches,
    watchlist,
  }
}

export interface ShareLinkResult {
  url: string
  rawUrl: string
  rawLength: number
  shortened: boolean
  clipped: boolean
}

const SHARE_BUDGET_LIMIT = 4850
const SHORTEN_THRESHOLD = 85

/** Call is.gd CORS API to shorten public URLs > 85 chars down to ~20 chars. */
export async function shortenShareUrl(rawUrl: string): Promise<{ url: string; shortened: boolean }> {
  if (rawUrl.length <= SHORTEN_THRESHOLD) return { url: rawUrl, shortened: false }
  if (/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\b/i.test(rawUrl)) {
    return { url: rawUrl, shortened: false }
  }
  const ctrl = new AbortController()
  const timer = window.setTimeout(() => ctrl.abort(), 4500)
  try {
    const body = new URLSearchParams({ format: 'json', url: rawUrl }).toString()
    const res = await fetch('https://is.gd/create.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: ctrl.signal,
    })
    if (!res.ok) return { url: rawUrl, shortened: false }
    const data = (await res.json()) as { shorturl?: string }
    if (typeof data?.shorturl === 'string' && /^https:\/\/is\.gd\/[A-Za-z0-9]+$/i.test(data.shorturl)) {
      return { url: data.shorturl, shortened: true }
    }
  } catch {
    // Offline or blocked — seamlessly fall back to compact URL
  } finally {
    window.clearTimeout(timer)
  }
  return { url: rawUrl, shortened: false }
}

/** Resolve an is.gd short URL back to its expanded CineSquad target URL when supported. */
export async function resolveShortShareUrl(shortUrl: string): Promise<string | null> {
  const m = shortUrl.trim().match(/^https?:\/\/is\.gd\/([A-Za-z0-9]+)/i)
  if (!m) return null
  const ctrl = new AbortController()
  const timer = window.setTimeout(() => ctrl.abort(), 4000)
  try {
    const res = await fetch(`https://is.gd/forward.php?format=json&shorturl=${encodeURIComponent(m[1])}`, {
      signal: ctrl.signal,
    })
    if (!res.ok) return null
    const data = (await res.json()) as { url?: string }
    return typeof data?.url === 'string' ? data.url : null
  } catch {
    return null
  } finally {
    window.clearTimeout(timer)
  }
}

const ADAPTIVE_PASSES: EncodePassLimits[] = [
  { maxWatches: MAX_SHARE_WATCHES_PER_USER, maxReviews: 32, reviewMaxChars: 180 },
  { maxWatches: 280, maxReviews: 16, reviewMaxChars: 110 },
  { maxWatches: 160, maxReviews: 8, reviewMaxChars: 80 },
  { maxWatches: 90, maxReviews: 2, reviewMaxChars: 60 },
  { maxWatches: 50, maxReviews: 0, reviewMaxChars: 0 },
  { maxWatches: 25, maxReviews: 0, reviewMaxChars: 0 },
]

/** Encode 1 or multiple friend bundles into a compact URL and shorten via is.gd when > 85 chars on live HTTPS. */
export async function encodeSquadShareLinkDetails(
  bundles: UserSnapshotBundle[],
  catalogMovies: MovieDim[] = [],
  options?: { includeCritics?: boolean },
): Promise<ShareLinkResult> {
  const idxByKey = new Map<string, number>()
  catalogMovies.forEach((m, idx) => idxByKey.set(`${normalizeTitle(m.title)}__${m.year}`, idx))

  const includeCritics = !!options?.includeCritics
  const baseUrl = window.location.href.split('#')[0].split('?')[0]
  const slugNames = bundles
    .slice(0, 4)
    .map((b) => encodeURIComponent((b.name.trim() || 'Friend').slice(0, 14)).replace(/%20/g, '+'))
    .join('+')
  const slug = includeCritics ? `${slugNames}+Critics` : slugNames
  const prefix = bundles.length === 1 && !includeCritics ? `u=${slug}` : `sq=${slug}`

  let rawUrl = ''
  let clipped = false
  for (const pass of ADAPTIVE_PASSES) {
    const binary = encodeBundlesBinary(bundles, idxByKey, includeCritics, pass)
    const token = await deflateBytesToB64Url(binary)
    rawUrl = `${baseUrl}#${prefix}~${token}`
    clipped = bundles.some((b) => b.watches.length > pass.maxWatches)
    if (rawUrl.length <= SHARE_BUDGET_LIMIT) break
  }

  const { url, shortened } = await shortenShareUrl(rawUrl)
  return { url, rawUrl, rawLength: rawUrl.length, shortened, clipped }
}

export async function encodeSquadShareLink(
  bundles: UserSnapshotBundle[],
  catalogMovies: MovieDim[] = [],
  options?: { includeCritics?: boolean },
): Promise<string> {
  const res = await encodeSquadShareLinkDetails(bundles, catalogMovies, options)
  return res.url
}

export async function encodeBundleShareLink(
  bundle: UserSnapshotBundle,
  catalogMovies: MovieDim[] = [],
): Promise<string> {
  return encodeSquadShareLink([bundle], catalogMovies)
}

export interface ShareablePredPayload {
  v: 1
  q: string
  by: string
  stake: number
  side: 'YES' | 'NO'
}

/** Short, human-readable shareable custom prediction URL (#p=Name:50Y:Question). */
export function encodeCustomPredLink(pred: ShareablePredPayload): string {
  const by = encodeURIComponent(pred.by.trim().slice(0, 20) || 'Friend').replace(/%20/g, '+')
  const side = pred.side === 'NO' ? 'N' : 'Y'
  const q = encodeURIComponent(pred.q.trim().slice(0, 120)).replace(/%20/g, '+')
  const baseUrl = window.location.href.split('#')[0].split('?')[0]
  return `${baseUrl}#p=${by}:${pred.stake}${side}:${q}`
}

export async function encodeCustomPredShareDetails(pred: ShareablePredPayload): Promise<{ url: string; shortened: boolean }> {
  const rawUrl = encodeCustomPredLink(pred)
  return shortenShareUrl(rawUrl)
}

export function decodeCustomPredFromHash(hash: string): ShareablePredPayload | null {
  const shortMatch = hash.match(/p=([^&#]+)/)
  if (shortMatch) {
    try {
      const raw = shortMatch[1]
      // New readable #p=Name:50Y:Question
      if (raw.includes(':')) {
        const parts = raw.split(':')
        if (parts.length >= 3) {
          const by = decodeURIComponent(parts[0].replace(/\+/g, ' ')).trim() || 'A friend'
          const stakeSide = parts[1].match(/^(\d+)([YN])$/i)
          const stake = stakeSide ? Number.parseInt(stakeSide[1], 10) : 50
          const side = stakeSide && stakeSide[2].toUpperCase() === 'N' ? 'NO' : 'YES'
          const q = decodeURIComponent(parts.slice(2).join(':').replace(/\+/g, ' ')).trim()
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
      }
      // Backwards-compatible #p=Name~50~Y~Question
      const parts = raw.split('~')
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

export async function decodeShareHashPayload(
  hash: string,
  catalogMovies: MovieDim[] = [],
): Promise<ShareDecodeResult> {
  // Readable #u=Name~token or #sq=Name1+Name2~token
  const readableMatch = hash.match(/(?:u|sq)=[^~&#]*(?:~|%7E)([A-Za-z0-9\-_]+)/i)
  if (readableMatch) {
    try {
      const bytes = await inflateB64UrlToBytes(readableMatch[1])
      return decodeBundlesBinary(bytes, catalogMovies)
    } catch {
      return { bundles: [], includeCritics: false }
    }
  }

  // Previous #s=token format
  const shortMatch = hash.match(/s=([A-Za-z0-9\-_]+)/)
  if (shortMatch) {
    try {
      const bytes = await inflateB64UrlToBytes(shortMatch[1])
      const json = new TextDecoder().decode(bytes)
      const parsed = JSON.parse(json) as unknown
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && (parsed as { v?: number }).v === 2) {
        const users = (parsed as { u: unknown[][] }).u || []
        return { bundles: users.map((u) => unpackBundleTuple(u, catalogMovies)), includeCritics: false }
      }
      if (Array.isArray(parsed)) {
        return { bundles: [unpackBundleTuple(parsed, catalogMovies)], includeCritics: false }
      }
    } catch {
      return { bundles: [], includeCritics: false }
    }
  }

  const m = hash.match(/share=([A-Za-z0-9\-_]+)/)
  if (!m) return { bundles: [], includeCritics: false }
  try {
    let b64 = m[1].replace(/-/g, '+').replace(/_/g, '/')
    while (b64.length % 4) b64 += '='
    const binary = atob(b64)
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
    const json = new TextDecoder().decode(bytes)
    const parsed = JSON.parse(json) as UserSnapshotBundle
    if (!parsed || !Array.isArray(parsed.watches)) return { bundles: [], includeCritics: false }
    return { bundles: [parsed], includeCritics: false }
  } catch {
    return { bundles: [], includeCritics: false }
  }
}

export async function decodeBundlesFromHash(
  hash: string,
  catalogMovies: MovieDim[] = [],
): Promise<UserSnapshotBundle[]> {
  const res = await decodeShareHashPayload(hash, catalogMovies)
  return res.bundles
}

export async function decodeBundleFromHash(
  hash: string,
  catalogMovies: MovieDim[] = [],
): Promise<UserSnapshotBundle | null> {
  const list = await decodeBundlesFromHash(hash, catalogMovies)
  return list[0] ?? null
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
  const watchlist = squad.movie_night_picks
    .filter((p) => p.watchlist_users.includes(userId))
    .map((p) => ({ t: p.title, y: p.year }))
  return {
    version: 1,
    name: stat?.display_name ?? userId,
    source: 'built-in-critic',
    watches,
    watchlist,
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
      const isCatalog = catalogKeySet.has(dim.movie_key)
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
        ...(dim.letterboxd_rating !== undefined ? { letterboxd_rating: dim.letterboxd_rating } : {}),
        tagline: dim.tagline,
        accent_hex: dim.accent_hex,
        watched_date: w.d,
        watch_month: w.d.slice(0, 7),
        rating: w.r,
        z_score_rating: null,
        rating_vs_global: isCatalog && w.r !== null ? Number((w.r - dim.global_rating).toFixed(2)) : null,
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
    const catalogRated = uw.filter((w) => w.rating_vs_global !== null)
    const avg = rated.length ? rated.reduce((s, w) => s + (w.rating ?? 0), 0) / rated.length : 0
    const harsh = catalogRated.length
      ? catalogRated.reduce((s, w) => s + (w.rating_vs_global ?? 0), 0) / catalogRated.length
      : rated.length
        ? avg - 3.6
        : 0
    const std = rated.length
      ? Math.sqrt(rated.reduce((s, w) => s + ((w.rating ?? 0) - avg) ** 2, 0) / rated.length)
      : 0
    const rewatches = uw.filter((w) => w.rewatch).length
    const rewatchPct = uw.length ? Number(((100 * rewatches) / uw.length).toFixed(1)) : 0
    const genreCounts = new Map<string, number>()
    const decadeCounts = new Map<string, number>()
    const countries = new Set<string>()
    const dirGaps = new Map<string, number[]>()
    let rtShort = 0
    let rtSweet = 0
    let rtEpic = 0
    uw.forEach((w) => {
      decadeCounts.set(w.decade, (decadeCounts.get(w.decade) ?? 0) + 1)
      if (!catalogKeySet.has(w.movie_key)) return
      genreCounts.set(w.primary_genre, (genreCounts.get(w.primary_genre) ?? 0) + 1)
      if (w.country && w.country !== 'International') countries.add(w.country)
      if (w.runtime_min < 95) rtShort++
      else if (w.runtime_min <= 130) rtSweet++
      else rtEpic++
      if (w.rating_vs_global !== null && w.director !== 'Independent / Uncataloged') {
        const arr = dirGaps.get(w.director) ?? []
        arr.push(w.rating_vs_global)
        dirGaps.set(w.director, arr)
      }
    })
    const favGenre = [...genreCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'Custom Mix'
    const favDecade = [...decadeCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '2020s'
    const rtTotal = rtShort + rtSweet + rtEpic
    const runtimeSweetSpot =
      rtTotal === 0
        ? 'Mixed Archive'
        : rtEpic >= rtSweet && rtEpic >= rtShort
          ? 'Epics (130m+)'
          : rtShort > rtSweet && rtShort > rtEpic
            ? 'Short & Tight (<95m)'
            : 'Sweet Spot (95-130m)'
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
      runtime_sweet_spot: runtimeSweetSpot,
      secret_darling_director: topDir?.dir ?? 'Custom Mix',
      darling_gap: topDir ? Number(Math.max(0.05, topDir.gap).toFixed(2)) : 0,
      archetype,
    }
  })

  let soloImdb: SoloImdbSummary | null = null
  if (userStats.length === 1) {
    const solo = userStats[0]
    const seenSolo = new Set<string>()
    const matchedRated = [...allWatches]
      .sort((a, b) => b.watched_date.localeCompare(a.watched_date))
      .filter((w) => {
        if (w.user_id !== solo.user_id || w.rating === null || !catalogKeySet.has(w.movie_key)) return false
        if (seenSolo.has(w.movie_key)) return false
        seenSolo.add(w.movie_key)
        return true
      })
    const diffs = matchedRated.map((w) => Math.abs((w.rating ?? 0) - w.global_rating))
    const avgDiff = diffs.length ? diffs.reduce((a, b) => a + b, 0) / diffs.length : 0.6
    const agreementPct = matchedRated.length
      ? Number(Math.max(25, Math.min(99, (1 - avgDiff / 2.2) * 100)).toFixed(1))
      : 0

    const lbDiffs = matchedRated.map((w) => {
      const m = movieMap.get(w.movie_key)
      const lb = m?.letterboxd_rating ?? w.global_rating
      return Math.abs((w.rating ?? 0) - lb)
    })
    const avgLbDiff = lbDiffs.length ? lbDiffs.reduce((a, b) => a + b, 0) / lbDiffs.length : 0.6
    const lbAgreementPct = matchedRated.length
      ? Number(Math.max(25, Math.min(99, (1 - avgLbDiff / 2.2) * 100)).toFixed(1))
      : 0

    const avgUser = matchedRated.length
      ? Number((matchedRated.reduce((s, w) => s + (w.rating ?? 0), 0) / matchedRated.length).toFixed(2))
      : solo.avg_rating
    const avgImdb = matchedRated.length
      ? Number((matchedRated.reduce((s, w) => s + w.global_rating, 0) / matchedRated.length).toFixed(2))
      : 0
    const avgLb = matchedRated.length
      ? Number(
          (
            matchedRated.reduce((s, w) => s + (movieMap.get(w.movie_key)?.letterboxd_rating ?? w.global_rating), 0) /
            matchedRated.length
          ).toFixed(2),
        )
      : 0

    const splits = [...matchedRated]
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

    const letterboxdSplits = [...matchedRated]
      .sort((a, b) => {
        const lbA = movieMap.get(a.movie_key)?.letterboxd_rating ?? a.global_rating
        const lbB = movieMap.get(b.movie_key)?.letterboxd_rating ?? b.global_rating
        return Math.abs((b.rating ?? 0) - lbB) - Math.abs((a.rating ?? 0) - lbA)
      })
      .slice(0, 6)
      .map((w) => {
        const lb = movieMap.get(w.movie_key)?.letterboxd_rating ?? w.global_rating
        return {
          movie_key: w.movie_key,
          title: w.title,
          year: w.year,
          director: w.director,
          primary_genre: w.primary_genre,
          user_rating: w.rating ?? 0,
          global_rating: lb,
          gap: Number(Math.abs((w.rating ?? 0) - lb).toFixed(1)),
          review_text: w.review_text,
        }
      })

    soloImdb = {
      user_id: solo.user_id,
      matched_count: matchedRated.length,
      agreement_pct: agreementPct,
      letterboxd_agreement_pct: lbAgreementPct,
      avg_user_rating: avgUser,
      avg_imdb_rating: avgImdb,
      avg_letterboxd_rating: avgLb,
      splits,
      letterboxd_splits: letterboxdSplits,
    }
  }

  const tasteSimilarity: TasteSimilarity[] = []
  const chronWatches = [...allWatches].sort((a, b) => a.watched_date.localeCompare(b.watched_date))
  for (let i = 0; i < userStats.length; i++) {
    for (let j = i + 1; j < userStats.length; j++) {
      const ua = userStats[i].user_id
      const ub = userStats[j].user_id
      const mapA = new Map(chronWatches.filter((w) => w.user_id === ua && w.z_score_rating !== null).map((w) => [w.movie_key, w]))
      const mapB = new Map(chronWatches.filter((w) => w.user_id === ub && w.z_score_rating !== null).map((w) => [w.movie_key, w]))
      const shared = [...mapA.keys()].filter((k) => mapB.has(k))
      if (!shared.length) continue
      const dot = shared.reduce((s, k) => s + (mapA.get(k)!.z_score_rating ?? 0) * (mapB.get(k)!.z_score_rating ?? 0), 0)
      const n1 = Math.sqrt(shared.reduce((s, k) => s + (mapA.get(k)!.z_score_rating ?? 0) ** 2, 0))
      const n2 = Math.sqrt(shared.reduce((s, k) => s + (mapB.get(k)!.z_score_rating ?? 0) ** 2, 0))
      const rawCos = n1 > 0 && n2 > 0 ? dot / (n1 * n2) : 0
      const dampedCos = rawCos * (shared.length / (shared.length + 3))
      const sortedByGap = shared
        .map((k) => ({
          title: mapA.get(k)!.title,
          gap: Math.abs((mapA.get(k)!.rating ?? 0) - (mapB.get(k)!.rating ?? 0)),
          sum: (mapA.get(k)!.rating ?? 0) + (mapB.get(k)!.rating ?? 0),
        }))
        .sort((a, b) => b.gap - a.gap)
      const bestLove = [...sortedByGap].sort((a, b) => a.gap - b.gap || b.sum - a.sum)[0]
      const realSplit = sortedByGap.find((item) => item.gap > 0 && item.title !== bestLove.title)
      tasteSimilarity.push({
        user_a: ua,
        user_b: ub,
        shared_count: shared.length,
        similarity_pct: Number((((dampedCos + 1) / 2) * 100).toFixed(1)),
        biggest_love_title: bestLove.title,
        biggest_beef_title: realSplit ? realSplit.title : '',
        biggest_beef_gap: realSplit ? Number(realSplit.gap.toFixed(1)) : 0,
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

  const pairFilmBestLag = new Map<string, { influencer_id: string; follower_id: string; lag: number; title: string }>()
  watchesByMovie.forEach((list, mk) => {
    for (const a of list) {
      for (const b of list) {
        if (a.user_id === b.user_id || b.rewatch) continue
        const diff = (new Date(b.watched_date).getTime() - new Date(a.watched_date).getTime()) / 86400000
        const validSameDay = diff === 0 && a.user_id < b.user_id
        if (validSameDay || (diff >= 1 && diff <= 21)) {
          const pk = `${a.user_id}__${b.user_id}__${mk}`
          const prev = pairFilmBestLag.get(pk)
          if (!prev || diff < prev.lag) {
            pairFilmBestLag.set(pk, { influencer_id: a.user_id, follower_id: b.user_id, lag: diff, title: a.title })
          }
        }
      }
    }
  })

  pairFilmBestLag.forEach((hit) => {
    const key = `${hit.influencer_id}__${hit.follower_id}`
    const cur = edgeAcc.get(key) ?? { influencer_id: hit.influencer_id, follower_id: hit.follower_id, lags: [], titles: [] }
    cur.lags.push(hit.lag)
    if (!cur.titles.includes(hit.title)) cur.titles.push(hit.title)
    edgeAcc.set(key, cur)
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

  const allOverlaps: SpicyDisagreement[] = []
  watchesByMovie.forEach((list, mk) => {
    const rated = list.filter((w) => w.rating !== null)
    if (rated.length < 2) return
    const ratings = rated.map((w) => w.rating as number)
    const spread = Math.max(...ratings) - Math.min(...ratings)
    if (spread < 0.5) return
    const m = movieMap.get(mk)!
    allOverlaps.push({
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
  const strongDisagreements = allOverlaps.filter((d) => d.rating_spread >= 1.5)
  const spicyDisagreements = (strongDisagreements.length > 0 ? strongDisagreements : allOverlaps).sort(
    (a, b) => b.rating_spread - a.rating_spread,
  )

  const userIds = userStats.map((u) => u.user_id)
  const userTopGenres = new Map<string, string[]>()
  const userTopDecade = new Map<string, string>()
  userStats.forEach((u) => {
    const uw = allWatches.filter((w) => w.user_id === u.user_id)
    const gScore = new Map<string, number>()
    const dScore = new Map<string, number>()
    uw.forEach((w) => {
      const weight = w.rating !== null ? Math.max(0.5, w.rating - 2.0) : 1
      if (catalogKeySet.has(w.movie_key)) {
        gScore.set(w.primary_genre, (gScore.get(w.primary_genre) ?? 0) + weight)
      }
      dScore.set(w.decade, (dScore.get(w.decade) ?? 0) + 1)
    })
    userTopGenres.set(
      u.user_id,
      [...gScore.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([g]) => g),
    )
    userTopDecade.set(u.user_id, [...dScore.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? u.favorite_decade)
  })

  const movieNightPicks: MovieNightPick[] = [...movieMap.values()]
    .filter((m) => {
      const watchedSet = new Set((watchesByMovie.get(m.movie_key) ?? []).map((w) => w.user_id))
      const unwatchedCount = userIds.filter((uid) => !watchedSet.has(uid)).length
      const hasWl = (watchlistByMovie.get(m.movie_key)?.length ?? 0) > 0
      return unwatchedCount >= 1 && (catalogKeySet.has(m.movie_key) || hasWl)
    })
    .map((m) => {
      const isCatalog = catalogKeySet.has(m.movie_key)
      const watchedSet = new Set((watchesByMovie.get(m.movie_key) ?? []).map((w) => w.user_id))
      const unwatched = userIds.filter((uid) => !watchedSet.has(uid))
      const wlUsers = watchlistByMovie.get(m.movie_key) ?? []
      const perUserFit: Record<string, number> = {}
      let fitSum = 0
      userIds.forEach((uid) => {
        let fit = 68
        if (wlUsers.includes(uid)) fit += 18
        if (isCatalog && userTopGenres.get(uid)?.includes(m.primary_genre)) fit += 9
        if (userTopDecade.get(uid) === m.decade) fit += 5
        if (isCatalog) fit += Math.round((m.global_rating - 3.5) * 8)
        const clamped = Math.max(58, Math.min(98, fit))
        perUserFit[uid] = clamped
        fitSum += clamped
      })
      const avgFit = fitSum / Math.max(userIds.length, 1)
      const allUnwatchedBonus = unwatched.length === userIds.length ? 8 : 0
      const score = Number((avgFit + wlUsers.length * 10 + allUnwatchedBonus).toFixed(1))
      return {
        ...m,
        watchlist_users: wlUsers,
        unwatched_users: unwatched,
        per_user_fit: perUserFit,
        compromise_score: score,
        reason: `${wlUsers.length} watchlist hit(s) · ${unwatched.length}/${userIds.length} unwatched${isCatalog ? ` · ${m.global_rating}★ IMDb` : ' · From watchlist'}`,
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

  const sortedWatches = [...allWatches].sort(
    (a, b) =>
      b.watched_date.localeCompare(a.watched_date) ||
      (b.rating ?? -1) - (a.rating ?? -1) ||
      a.title.localeCompare(b.title),
  )
  const squadTitle =
    userStats.length === 1 ? `${userStats[0].display_name} vs. IMDb & Letterboxd` : `${userStats.map((u) => u.display_name).slice(0, 3).join(' · ')} Squad`

  // Compute IMDb vs Letterboxd Crowd Benchmark across ALL users & modes (deduped per user+movie)
  const latestCatalogWatches = [...allWatches]
    .sort((a, b) => b.watched_date.localeCompare(a.watched_date))
    .filter((w) => w.rating !== null && catalogKeySet.has(w.movie_key))
  const seenUserMovie = new Set<string>()
  const uniqueCatalogWatches = latestCatalogWatches.filter((w) => {
    const k = `${w.user_id}__${w.movie_key}`
    if (seenUserMovie.has(k)) return false
    seenUserMovie.add(k)
    return true
  })

  const perUserAlign: UserCrowdAlignment[] = userStats.map((u) => {
    const uMatched = uniqueCatalogWatches.filter((w) => w.user_id === u.user_id)
    if (uMatched.length === 0) {
      return {
        user_id: u.user_id,
        display_name: u.display_name,
        avatar: u.avatar,
        matched_count: 0,
        avg_user: u.avg_rating,
        avg_imdb: 0,
        avg_letterboxd: 0,
        imdb_match_pct: 0,
        letterboxd_match_pct: 0,
        leans_toward: 'Balanced',
      }
    }
    const avgU = Number((uMatched.reduce((s, w) => s + (w.rating ?? 0), 0) / uMatched.length).toFixed(2))
    const avgI = Number((uMatched.reduce((s, w) => s + w.global_rating, 0) / uMatched.length).toFixed(2))
    const avgL = Number(
      (uMatched.reduce((s, w) => s + (movieMap.get(w.movie_key)?.letterboxd_rating ?? w.global_rating), 0) / uMatched.length).toFixed(2),
    )
    const iDiff = uMatched.reduce((s, w) => s + Math.abs((w.rating ?? 0) - w.global_rating), 0) / uMatched.length
    const lDiff =
      uMatched.reduce((s, w) => s + Math.abs((w.rating ?? 0) - (movieMap.get(w.movie_key)?.letterboxd_rating ?? w.global_rating)), 0) /
      uMatched.length
    const imdbPct = Number(Math.max(25, Math.min(99, (1 - iDiff / 2.2) * 100)).toFixed(1))
    const lbPct = Number(Math.max(25, Math.min(99, (1 - lDiff / 2.2) * 100)).toFixed(1))
    const leans: 'Letterboxd' | 'IMDb' | 'Balanced' =
      lbPct - imdbPct >= 1.5 ? 'Letterboxd' : imdbPct - lbPct >= 1.5 ? 'IMDb' : 'Balanced'
    return {
      user_id: u.user_id,
      display_name: u.display_name,
      avatar: u.avatar,
      matched_count: uMatched.length,
      avg_user: avgU,
      avg_imdb: avgI,
      avg_letterboxd: avgL,
      imdb_match_pct: imdbPct,
      letterboxd_match_pct: lbPct,
      leans_toward: leans,
    }
  })

  const allMatchedRated = uniqueCatalogWatches
  const totalRatedCount = allWatches.filter((w) => w.rating !== null).length
  let crowdBenchmark: CrowdBenchmarkSummary | null = null
  if (allMatchedRated.length > 0) {
    const avgSquad = Number((allMatchedRated.reduce((s, w) => s + (w.rating ?? 0), 0) / allMatchedRated.length).toFixed(2))
    const avgI = Number((allMatchedRated.reduce((s, w) => s + w.global_rating, 0) / allMatchedRated.length).toFixed(2))
    const avgL = Number(
      (
        allMatchedRated.reduce((s, w) => s + (movieMap.get(w.movie_key)?.letterboxd_rating ?? w.global_rating), 0) /
        allMatchedRated.length
      ).toFixed(2),
    )
    const iDiff = allMatchedRated.reduce((s, w) => s + Math.abs((w.rating ?? 0) - w.global_rating), 0) / allMatchedRated.length
    const lDiff =
      allMatchedRated.reduce(
        (s, w) => s + Math.abs((w.rating ?? 0) - (movieMap.get(w.movie_key)?.letterboxd_rating ?? w.global_rating)),
        0,
      ) / allMatchedRated.length
    const imdbPct = Number(Math.max(25, Math.min(99, (1 - iDiff / 2.2) * 100)).toFixed(1))
    const lbPct = Number(Math.max(25, Math.min(99, (1 - lDiff / 2.2) * 100)).toFixed(1))
    crowdBenchmark = {
      matched_count: allMatchedRated.length,
      total_rated: totalRatedCount,
      avg_squad_rating: avgSquad,
      avg_imdb_rating: avgI,
      avg_letterboxd_rating: avgL,
      imdb_match_pct: imdbPct,
      letterboxd_match_pct: lbPct,
      leans_toward: lbPct - imdbPct >= 1.5 ? 'Letterboxd' : imdbPct - lbPct >= 1.5 ? 'IMDb' : 'Balanced',
      per_user: perUserAlign,
    }
  }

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
    crowd_benchmark: crowdBenchmark,
    games: {
      guess_rating: sortedWatches
        .filter((w) => w.rating !== null)
        .slice(0, 24)
        .map((w) => {
          const isCatalog = catalogKeySet.has(w.movie_key)
          return {
            id: `gr_${w.user_id}_${w.movie_key}`,
            user_id: w.user_id,
            title: w.title,
            year: w.year,
            director: w.director,
            genres: w.genres,
            runtime_min: w.runtime_min,
            global_rating: isCatalog ? w.global_rating : 0,
            tagline: isCatalog ? w.tagline : w.review_text || `Logged on ${w.watched_date}`,
            accent_hex: w.accent_hex,
            actual_rating: w.rating!,
            hint: isCatalog ? `${w.primary_genre} · ${w.year} · ${w.runtime_min} min` : `Released ${w.year} · Diary Log`,
          }
        }),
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
