import { useState } from 'react'
import { Copy, Download, HelpCircle, Plus, Rss, Trash2, Upload, UserPlus, Users, X } from 'lucide-react'
import type { MovieDim } from '../types'
import {
  defaultNameFromFile,
  encodeSquadShareLinkDetails,
  parseInputToBundle,
  parseRssXmlToBundle,
  type UserSnapshotBundle,
} from '../utils/zipIngest'

export interface StagedFriend {
  id: string
  bundle: UserSnapshotBundle
}

interface Props {
  open: boolean
  importing: boolean
  catalogMovies: MovieDim[]
  staged: StagedFriend[]
  onChangeStaged: (next: StagedFriend[]) => void
  onSubmit: (bundles: UserSnapshotBundle[], includeCritics: boolean) => void
  onClose: () => void
  onNotify: (msg: string) => void
  onShareFallback?: (url: string) => void
}

export default function UploadSquadModal({
  open,
  importing,
  catalogMovies,
  staged,
  onChangeStaged,
  onSubmit,
  onClose,
  onNotify,
  onShareFallback,
}: Props) {
  const [nextName, setNextName] = useState('')
  const [showGuide, setShowGuide] = useState(true)
  const [showRss, setShowRss] = useState(false)
  const [rssUsername, setRssUsername] = useState('')
  const [rssXml, setRssXml] = useState('')
  const [includeCritics, setIncludeCritics] = useState(false)

  if (!open) return null

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || !fileList.length) return
    const valid = Array.from(fileList).filter((f) => {
      const n = f.name.toLowerCase()
      return n.endsWith('.zip') || n.endsWith('.json')
    })
    if (!valid.length) {
      onNotify('Please pick Letterboxd .zip exports or .cinesquad.json snapshots.')
      return
    }

    const parsed: StagedFriend[] = []
    for (let i = 0; i < valid.length; i++) {
      const file = valid[i]
      const fallbackName =
        valid.length === 1 && nextName.trim() ? nextName.trim() : defaultNameFromFile(file.name)
      const bundle = await parseInputToBundle({
        id: `${Date.now()}-${i}`,
        name: fallbackName,
        file,
      })
      parsed.push({ id: `${Date.now()}-${i}-${file.name}`, bundle })
    }

    onChangeStaged([...staged, ...parsed])
    setNextName('')
    onNotify(
      parsed.length === 1
        ? `Added ${parsed[0].bundle.name} (${parsed[0].bundle.watches.length} logs).`
        : `Added ${parsed.length} friends. Rename or launch below.`,
    )
  }

  const handleAddRss = () => {
    if (!rssUsername.trim() || !rssXml.trim()) {
      onNotify('Enter a username and paste the XML from letterboxd.com/<username>/rss/.')
      return
    }
    const bundle = parseRssXmlToBundle(rssUsername, rssXml)
    if (bundle.watches.length === 0) {
      onNotify('Could not find film entries in that RSS XML.')
      return
    }
    onChangeStaged([...staged, { id: `rss-${Date.now()}`, bundle }])
    onNotify(`Added @${bundle.name} (${bundle.watches.length} recent RSS logs).`)
    setRssUsername('')
    setRssXml('')
    setShowRss(false)
  }

  const updateName = (id: string, name: string) => {
    onChangeStaged(staged.map((s) => (s.id === id ? { ...s, bundle: { ...s.bundle, name } } : s)))
  }

  const removeEntry = (id: string) => {
    onChangeStaged(staged.filter((s) => s.id !== id))
  }

  const copyShareLink = async (bundle: UserSnapshotBundle) => {
    const res = await encodeSquadShareLinkDetails([bundle], catalogMovies)
    try {
      await navigator.clipboard.writeText(res.url)
      onNotify(
        res.shortened
          ? `Copied short link for ${bundle.name} (${res.url.length} chars): ${res.url}`
          : res.clipped
            ? `Copied compact link for ${bundle.name} (${res.url.length} chars, trimmed oldest — download snapshot for full archive).`
            : `Copied short share link for ${bundle.name}! (${res.url.length} chars)`,
      )
    } catch {
      onShareFallback?.(res.url)
      onNotify(`Short link ready (${res.url.length} chars) — tap Copy!`)
    }
  }

  const downloadSnapshot = (bundle: UserSnapshotBundle) => {
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${bundle.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'friend'}.cinesquad.json`
    a.click()
    URL.revokeObjectURL(url)
    onNotify(`Downloaded ${bundle.name}’s compact snapshot!`)
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
      onClick={onClose}
    >
      <div className="modal-panel" onClick={(e) => e.stopPropagation()} style={{ maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h3 id="upload-modal-title" style={{ margin: 0, fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: 8 }}>
            <UserPlus size={18} color="var(--accent)" /> Load Letterboxd Export(s)
          </h3>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setShowGuide((g) => !g)}
            >
              <HelpCircle size={14} /> {showGuide ? 'Hide Guide' : 'How to get ZIP'}
            </button>
            <button className="btn btn-sm" aria-label="Close modal" onClick={onClose}>
              <X size={15} />
            </button>
          </div>
        </div>

        {showGuide && (
          <div
            style={{
              padding: '12px 14px',
              borderRadius: 12,
              background: 'var(--bg-recessed)',
              border: '1px solid var(--border-hairline)',
              marginBottom: 14,
              fontSize: '0.84rem',
            }}
          >
            <div style={{ fontWeight: 700, marginBottom: 4 }}>How to get your Letterboxd ZIP (runs 100% in browser):</div>
            <ol style={{ margin: 0, paddingLeft: 18, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              <li>Open <strong>Letterboxd → Settings → Import &amp; Export → Export Your Data</strong>.</li>
              <li>Upload your <code>.zip</code> below (and optionally add friends’ <code>.zip</code> or <code>.cinesquad.json</code> snapshots).</li>
              <li><strong>Only have 1 ZIP?</strong> Compare against <strong>IMDb</strong>, toggle <strong>Built-In Critics</strong>, or send a <strong>Share Link</strong> to friends!</li>
            </ol>
          </div>
        )}

        {/* Name-before-upload + File Picker */}
        <div
          style={{
            padding: 14,
            borderRadius: 14,
            border: '2px dashed var(--accent)',
            background: 'var(--accent-soft)',
            marginBottom: 12,
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <input
              className="input"
              aria-label="Name for next upload"
              placeholder="Name (optional, e.g. Srikar)"
              value={nextName}
              onChange={(e) => setNextName(e.target.value)}
              style={{ flex: '1 1 180px' }}
            />
            <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
              <Upload size={15} /> {staged.length ? 'Add Friend ZIP / Snapshot' : 'Choose .zip or .json'}
              <input
                type="file"
                accept=".zip,.json"
                multiple
                style={{ display: 'none' }}
                onChange={(e) => {
                  void handleFilesSelected(e.target.files)
                  e.target.value = ''
                }}
              />
            </label>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 10 }}>
            <span className="brand-sub">Rename anyone below after uploading.</span>
            <button type="button" className="btn btn-sm" onClick={() => setShowRss((v) => !v)}>
              <Rss size={13} /> {showRss ? 'Hide Username RSS' : 'Only have a username?'}
            </button>
          </div>
        </div>

        {showRss && (
          <div
            style={{
              padding: 12,
              borderRadius: 12,
              background: 'var(--bg-recessed)',
              border: '1px solid var(--border-hairline)',
              marginBottom: 14,
              display: 'grid',
              gap: 8,
            }}
          >
            <div style={{ fontSize: '0.82rem', fontWeight: 700 }}>
              Username Workaround (Recent ~50 films via public RSS)
            </div>
            <div className="brand-sub">
              Open <code>https://letterboxd.com/&lt;username&gt;/rss/</code> in a tab, copy the XML text, and paste below:
            </div>
            <input
              className="input"
              placeholder="Letterboxd username (e.g. maya)"
              value={rssUsername}
              onChange={(e) => setRssUsername(e.target.value)}
            />
            <textarea
              className="input"
              rows={3}
              placeholder="Paste RSS XML here..."
              value={rssXml}
              onChange={(e) => setRssXml(e.target.value)}
              style={{ padding: 10, minHeight: 74, resize: 'vertical' }}
            />
            <button type="button" className="btn btn-sm btn-ink" onClick={handleAddRss}>
              Add From RSS XML
            </button>
          </div>
        )}

        {/* Staged Friends List */}
        {staged.length > 0 && (
          <div style={{ display: 'grid', gap: 8, marginBottom: 14 }}>
            <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
              Loaded ({staged.length} {staged.length === 1 ? 'person' : 'friends'})
            </div>
            {staged.map((entry) => (
              <div
                key={entry.id}
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: 'var(--bg-recessed)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <input
                  className="input"
                  aria-label={`Friend name for ${entry.bundle.source}`}
                  value={entry.bundle.name}
                  onChange={(e) => updateName(entry.id, e.target.value)}
                  placeholder="Enter name"
                  style={{ flex: '1 1 130px', minHeight: 38 }}
                />
                <span className="badge">{entry.bundle.watches.length} logs</span>
                <button
                  type="button"
                  className="btn btn-sm"
                  title="Copy short share link (ratings, dates & watchlist)"
                  onClick={() => void copyShareLink(entry.bundle)}
                >
                  <Copy size={13} /> Share Link
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  title="Download full snapshot (.cinesquad.json, includes reviews)"
                  onClick={() => downloadSnapshot(entry.bundle)}
                >
                  <Download size={13} />
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  aria-label={`Remove ${entry.bundle.name}`}
                  onClick={() => removeEntry(entry.id)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Solo workaround option */}
        {staged.length === 1 && (
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '10px 12px',
              borderRadius: 10,
              background: 'var(--bg-recessed)',
              border: '1px solid var(--border-hairline)',
              marginBottom: 14,
              cursor: 'pointer',
              fontSize: '0.84rem',
            }}
          >
            <input
              type="checkbox"
              checked={includeCritics}
              onChange={(e) => setIncludeCritics(e.target.checked)}
            />
            <span>
              <Users size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
              <strong>Also compare against Built-In Squad Critics</strong> (unlocks Taste Twins &amp; Disagreements with 1 ZIP)
            </span>
          </label>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <span className="brand-sub">
            {staged.length === 1
              ? includeCritics
                ? '1 user + 4 built-in critics.'
                : 'Solo vs. IMDb mode.'
              : staged.length >= 2
                ? `${staged.length} friends — full Squad mode.`
                : 'Upload at least 1 ZIP or snapshot.'}
          </span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {staged.length >= 2 && (
              <button
                type="button"
                className="btn btn-sm"
                title="Copy short squad share link (ratings, dates & watchlist; download snapshots for full reviews)"
                onClick={async () => {
                  const bundles = staged.map((s) => s.bundle)
                  const res = await encodeSquadShareLinkDetails(bundles, catalogMovies)
                  try {
                    await navigator.clipboard.writeText(res.url)
                    onNotify(
                      res.shortened
                        ? `Copied short Squad link (${res.url.length} chars): ${res.url}`
                        : res.clipped
                          ? `Copied Squad link (${res.url.length} chars, trimmed oldest logs — download snapshots for full archive).`
                          : `Copied Squad Share Link for ${staged.length} friends! (${res.url.length} chars)`,
                    )
                  } catch {
                    onShareFallback?.(res.url)
                    onNotify(`Squad link ready (${res.url.length} chars) — tap Copy!`)
                  }
                }}
              >
                <Copy size={13} /> Share Squad Link
              </button>
            )}
            {staged.length > 0 && (
              <button type="button" className="btn btn-sm" onClick={() => onChangeStaged([])} disabled={importing}>
                Clear
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary"
              disabled={staged.length === 0 || importing}
              onClick={() => onSubmit(staged.map((s) => s.bundle), staged.length === 1 && includeCritics)}
            >
              <Plus size={15} />{' '}
              {importing
                ? 'Loading…'
                : staged.length === 1 && !includeCritics
                  ? 'Open Solo vs. IMDb'
                  : 'Launch Squad'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
