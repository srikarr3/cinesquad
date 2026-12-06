import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, Monitor, Moon, Shield, Sun, Trash2, Upload } from 'lucide-react'
import DeLakehouseLab from './components/DeLakehouseLab'
import UploadSquadModal, { type StagedFriend } from './components/UploadSquadModal'
import type { PipelineMetrics, SquadLakehouse } from './types'
import {
  buildSquadFromBundles,
  decodeBundlesFromHash,
  lakehouseUserToBundle,
  resolveShortShareUrl,
  type UserSnapshotBundle,
} from './utils/zipIngest'
import './styles.css'

type ThemeMode = 'light' | 'dark' | 'system'
const COLLECTED_UPLOADS_KEY = 'cinesquad_collected_uploads_v1'

function AdminApp() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('cinesquad-theme')
    return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'system'
  })
  const [demoData, setDemoData] = useState<SquadLakehouse | null>(null)
  const [activeData, setActiveData] = useState<SquadLakehouse | null>(null)
  const [metrics, setMetrics] = useState<PipelineMetrics | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [importing, setImporting] = useState(false)
  const [stagedFriends, setStagedFriends] = useState<StagedFriend[]>([])
  const [toast, setToast] = useState<string | null>(null)
  const [shareLinksInput, setShareLinksInput] = useState('')

  useEffect(() => {
    if (theme === 'system') {
      document.documentElement.removeAttribute('data-theme')
      localStorage.removeItem('cinesquad-theme')
    } else {
      document.documentElement.setAttribute('data-theme', theme)
      localStorage.setItem('cinesquad-theme', theme)
    }
  }, [theme])

  const showToast = (msg: string) => {
    setToast(msg)
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev))
    }, 3800)
  }

  useEffect(() => {
    Promise.all([
      fetch('./data/squad_lakehouse.json').then((r) => {
        if (!r.ok) throw new Error('Failed to load squad data')
        return r.json()
      }),
      fetch('./data/pipeline_metrics.json').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([squad, pipeMetrics]: [SquadLakehouse, PipelineMetrics | null]) => {
        setDemoData(squad)
        setMetrics(pipeMetrics)

        try {
          const raw = localStorage.getItem(COLLECTED_UPLOADS_KEY)
          const saved: UserSnapshotBundle[] = raw ? JSON.parse(raw) : []
          if (saved.length > 0) {
            setStagedFriends(saved.map((b, i) => ({ id: `saved-${i}`, bundle: b })))
            setActiveData(buildSquadFromBundles(saved, squad.movies))
            showToast(`Restored ${saved.length} collected upload(s) from this browser.`)
            return
          }
        } catch {
          // Ignore malformed localStorage
        }
        setActiveData(squad)
      })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)))
  }, [])

  const saveCollected = (bundles: UserSnapshotBundle[]) => {
    try {
      localStorage.setItem(
        COLLECTED_UPLOADS_KEY,
        JSON.stringify(bundles.filter((b) => b.source !== 'built-in-critic')),
      )
    } catch {
      // Ignore storage quota errors
    }
  }

  const handleLaunchBundles = (bundles: UserSnapshotBundle[], includeCritics: boolean) => {
    if (!bundles.length || !demoData) return
    setImporting(true)
    try {
      saveCollected(bundles)
      const finalBundles = includeCritics
        ? [...bundles, ...demoData.user_stats.map((u) => lakehouseUserToBundle(demoData, u.user_id))]
        : bundles
      const imported = buildSquadFromBundles(finalBundles, demoData.movies)
      setActiveData(imported)
      setUploadOpen(false)
      showToast(`Loaded ${imported.user_stats.length} profiles into Admin Studio.`)
    } catch (err) {
      showToast(`Import failed: ${err instanceof Error ? err.message : 'Unknown error'}`)
    } finally {
      setImporting(false)
    }
  }

  const handleImportShareLinks = async () => {
    if (!demoData || !shareLinksInput.trim()) return
    const lines = shareLinksInput
      .split(/\s+/)
      .map((s) => s.trim())
      .filter(Boolean)
    const decoded: UserSnapshotBundle[] = []
    let sawUnexpandedShortLink = false
    for (const line of lines) {
      let target = line
      if (/^https?:\/\/is\.gd\//i.test(line)) {
        const expanded = await resolveShortShareUrl(line)
        if (expanded) target = expanded
        else sawUnexpandedShortLink = true
      }
      const list = await decodeBundlesFromHash(target, demoData.movies)
      decoded.push(...list)
    }
    if (!decoded.length) {
      showToast(
        sawUnexpandedShortLink
          ? 'Open the is.gd short link in a browser tab first, then copy the expanded #sq=/#u= URL.'
          : 'No valid share links (#u=, #sq=, or #s=) found in pasted text.',
      )
      return
    }
    const existing = stagedFriends.map((s) => s.bundle)
    const mergedMap = new Map<string, UserSnapshotBundle>()
    ;[...existing, ...decoded].forEach((b) => mergedMap.set(b.name.toLowerCase(), b))
    const merged = [...mergedMap.values()]
    setStagedFriends(merged.map((b, i) => ({ id: `link-${Date.now()}-${i}`, bundle: b })))
    saveCollected(merged)
    setActiveData(buildSquadFromBundles(merged, demoData.movies))
    setShareLinksInput('')
    showToast(`Imported ${decoded.length} friend share link(s)! Total: ${merged.length} profiles.`)
  }

  const clearSavedUploads = () => {
    localStorage.removeItem(COLLECTED_UPLOADS_KEY)
    setStagedFriends([])
    if (demoData) setActiveData(demoData)
    showToast('Cleared collected browser uploads and restored Demo baseline.')
  }

  if (error) {
    return (
      <div className="app-shell">
        <div className="card card-ink-border">
          <h2>Unable to load Studio</h2>
          <p className="card-sub">{error}</p>
        </div>
      </div>
    )
  }

  if (!activeData) {
    return (
      <div className="app-shell">
        <div className="card card-ink-border" style={{ textAlign: 'center', padding: 48 }}>
          <h2 className="serif" style={{ fontSize: '2.2rem', margin: 0 }}>Loading Studio…</h2>
        </div>
      </div>
    )
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">S</div>
          <div>
            <div className="brand-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Shield size={15} color="var(--accent)" /> CineSquad Studio
            </div>
            <div className="brand-sub">Private Collector &amp; DE Lab</div>
          </div>
        </div>

        <div className="topbar-actions">
          <div className="theme-toggle" role="radiogroup" aria-label="Color theme">
            <button
              type="button"
              role="radio"
              aria-checked={theme === 'light'}
              title="Cream Paper (Light)"
              className={`theme-toggle-btn ${theme === 'light' ? 'active' : ''}`}
              onClick={() => setTheme('light')}
            >
              <Sun size={14} />
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={theme === 'dark'}
              title="Ink Black (Dark)"
              className={`theme-toggle-btn ${theme === 'dark' ? 'active' : ''}`}
              onClick={() => setTheme('dark')}
            >
              <Moon size={14} />
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={theme === 'system'}
              title="System Theme"
              className={`theme-toggle-btn ${theme === 'system' ? 'active' : ''}`}
              onClick={() => setTheme('system')}
            >
              <Monitor size={14} />
            </button>
          </div>

          <a className="btn btn-sm" href="./" style={{ textDecoration: 'none' }}>
            <ArrowLeft size={14} /> Public App
          </a>
          {stagedFriends.length > 0 && (
            <button className="btn btn-sm" onClick={clearSavedUploads}>
              <Trash2 size={14} /> Clear Collected
            </button>
          )}
          <button className="btn btn-sm btn-primary" onClick={() => setUploadOpen(true)}>
            <Upload size={14} /> Collect ZIPs / Snapshots
          </button>
        </div>
      </header>

      <main>
        {/* Paste Friend Share Links Collector */}
        <div className="card card-ink-border section" style={{ marginBottom: 18 }}>
          <h3 className="card-title">Paste Friend Share Links (#u= / #sq=)</h3>
          <p className="card-sub">
            Paste one or more <code>#u=...</code> or <code>#sq=...</code> URLs sent by friends (one per line; legacy <code>#s=</code> / <code>#share=</code> also supported) to merge alongside any ZIPs or browser uploads.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <textarea
              className="input"
              rows={2}
              placeholder="Paste friend share links here..."
              value={shareLinksInput}
              onChange={(e) => setShareLinksInput(e.target.value)}
              style={{ flex: '1 1 320px', padding: 10, minHeight: 58 }}
            />
            <button
              type="button"
              className="btn btn-primary"
              disabled={!shareLinksInput.trim()}
              onClick={() => void handleImportShareLinks()}
            >
              Merge Share Links
            </button>
          </div>
        </div>

        <DeLakehouseLab
          data={activeData}
          metrics={metrics}
          onOpenUpload={() => setUploadOpen(true)}
        />
      </main>

      <UploadSquadModal
        open={uploadOpen}
        importing={importing}
        catalogMovies={demoData?.movies ?? activeData.movies}
        staged={stagedFriends}
        onChangeStaged={setStagedFriends}
        onSubmit={handleLaunchBundles}
        onClose={() => setUploadOpen(false)}
        onNotify={showToast}
      />

      {toast && (
        <div className="confetti-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AdminApp />
  </StrictMode>,
)
