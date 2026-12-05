import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, Monitor, Moon, Shield, Sun, Upload } from 'lucide-react'
import DeLakehouseLab from './components/DeLakehouseLab'
import UploadSquadModal, { type StagedFriend } from './components/UploadSquadModal'
import type { PipelineMetrics, SquadLakehouse } from './types'
import { buildSquadFromBundles, lakehouseUserToBundle, type UserSnapshotBundle } from './utils/zipIngest'
import './styles.css'

type ThemeMode = 'light' | 'dark' | 'system'

function AdminApp() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('cinesquad-theme')
    return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'light'
  })
  const [demoData, setDemoData] = useState<SquadLakehouse | null>(null)
  const [activeData, setActiveData] = useState<SquadLakehouse | null>(null)
  const [metrics, setMetrics] = useState<PipelineMetrics | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [importing, setImporting] = useState(false)
  const [stagedFriends, setStagedFriends] = useState<StagedFriend[]>([])
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    if (theme === 'system') {
      document.documentElement.removeAttribute('data-theme')
      localStorage.removeItem('cinesquad-theme')
    } else {
      document.documentElement.setAttribute('data-theme', theme)
      localStorage.setItem('cinesquad-theme', theme)
    }
  }, [theme])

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
        setActiveData(squad)
        setMetrics(pipeMetrics)
      })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)))
  }, [])

  const showToast = (msg: string) => {
    setToast(msg)
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev))
    }, 3800)
  }

  const handleLaunchBundles = (bundles: UserSnapshotBundle[], includeCritics: boolean) => {
    if (!bundles.length || !demoData) return
    setImporting(true)
    try {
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

  if (error) {
    return (
      <div className="app-shell">
        <div className="card card-ink-border">
          <h2>Unable to load Admin Studio</h2>
          <p className="card-sub">{error}</p>
        </div>
      </div>
    )
  }

  if (!activeData) {
    return (
      <div className="app-shell">
        <div className="card card-ink-border" style={{ textAlign: 'center', padding: 48 }}>
          <h2 className="serif" style={{ fontSize: '2.2rem', margin: 0 }}>Loading Admin Studio…</h2>
        </div>
      </div>
    )
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">A</div>
          <div>
            <div className="brand-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Shield size={15} color="var(--accent)" /> CineSquad Admin
            </div>
            <div className="brand-sub">Private DE &amp; Squad Collector</div>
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
          <button className="btn btn-sm btn-primary" onClick={() => setUploadOpen(true)}>
            <Upload size={14} /> Collect ZIPs / Snapshots
          </button>
        </div>
      </header>

      <main>
        <DeLakehouseLab
          data={activeData}
          metrics={metrics}
          onOpenUpload={() => setUploadOpen(true)}
        />
      </main>

      <UploadSquadModal
        open={uploadOpen}
        importing={importing}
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
