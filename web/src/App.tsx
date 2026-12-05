import { useEffect, useState } from 'react'
import { Flame, GitBranch, Monitor, Moon, Sparkles, Sun, Upload, Users } from 'lucide-react'
import PartyArena from './components/PartyArena'
import SquadOverview from './components/SquadOverview'
import TasteAndInfluence from './components/TasteAndInfluence'
import UploadSquadModal, { type StagedFriend } from './components/UploadSquadModal'
import WrappedDeck from './components/WrappedDeck'
import type { PipelineMetrics, SquadLakehouse } from './types'
import {
  buildSquadFromBundles,
  decodeBundlesFromHash,
  decodeCustomPredFromHash,
  encodeSquadShareLink,
  lakehouseUserToBundle,
  type ShareablePredPayload,
  type UserSnapshotBundle,
} from './utils/zipIngest'

type Tab = 'squad' | 'wrapped' | 'taste' | 'arena'
type ThemeMode = 'light' | 'dark' | 'system'
export const COLLECTED_UPLOADS_KEY = 'cinesquad_collected_uploads_v1'
const POINTS_KEY = 'cinesquad_vibe_pts_v1'

export default function App() {
  const [tab, setTab] = useState<Tab>('squad')
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('cinesquad-theme')
    return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'system'
  })

  const [demoData, setDemoData] = useState<SquadLakehouse | null>(null)
  const [activeData, setActiveData] = useState<SquadLakehouse | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [points, setPoints] = useState<number>(() => {
    const raw = localStorage.getItem(POINTS_KEY)
    const n = raw ? Number(raw) : 500
    return Number.isFinite(n) && n >= 0 ? n : 500
  })
  const [streak, setStreak] = useState<number>(0)
  const [toast, setToast] = useState<string | null>(null)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [importing, setImporting] = useState(false)
  const [stagedFriends, setStagedFriends] = useState<StagedFriend[]>([])
  const [incomingPred, setIncomingPred] = useState<ShareablePredPayload | null>(null)

  useEffect(() => {
    try {
      localStorage.setItem(POINTS_KEY, String(points))
    } catch {
      // Ignore quota errors
    }
  }, [points])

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
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && uploadOpen) {
        setUploadOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [uploadOpen])

  const showToast = (msg: string) => {
    setToast(msg)
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev))
    }, 4000)
  }

  const persistUploadedBundles = (bundles: UserSnapshotBundle[]) => {
    try {
      const existingRaw = localStorage.getItem(COLLECTED_UPLOADS_KEY)
      const existing: UserSnapshotBundle[] = existingRaw ? JSON.parse(existingRaw) : []
      const map = new Map<string, UserSnapshotBundle>()
      existing.forEach((b) => map.set(b.name.toLowerCase(), b))
      bundles
        .filter((b) => b.source !== 'built-in-critic')
        .forEach((b) => map.set(b.name.toLowerCase(), b))
      localStorage.setItem(COLLECTED_UPLOADS_KEY, JSON.stringify([...map.values()]))
    } catch {
      // Ignore storage quota issues
    }
  }

  useEffect(() => {
    Promise.all([
      fetch('./data/squad_lakehouse.json').then((r) => {
        if (!r.ok) throw new Error('Failed to load squad data')
        return r.json()
      }),
      fetch('./data/pipeline_metrics.json').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(async ([squad]: [SquadLakehouse, PipelineMetrics | null]) => {
        setDemoData(squad)

        const sharedPred = decodeCustomPredFromHash(window.location.hash)
        if (sharedPred) {
          setIncomingPred(sharedPred)
          setTab('arena')
          setActiveData(squad)
          showToast(`${sharedPred.by} challenged you: “${sharedPred.q}”`)
          return
        }

        const sharedBundles = await decodeBundlesFromHash(window.location.hash, squad.movies)
        if (sharedBundles.length > 0) {
          setStagedFriends(sharedBundles.map((b, i) => ({ id: `shared-${Date.now()}-${i}`, bundle: b })))
          persistUploadedBundles(sharedBundles)
          setActiveData(buildSquadFromBundles(sharedBundles, squad.movies))
          showToast(
            sharedBundles.length === 1
              ? `Loaded ${sharedBundles[0].name}’s shared card! Upload your ZIP to compare.`
              : `Loaded ${sharedBundles.length} friends from share link!`,
          )
        } else {
          setActiveData(squad)
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)))
  }, [])

  const handleAwardPoints = (delta: number, message: string) => {
    setPoints((p) => Math.max(0, p + delta))
    showToast(message)
  }

  const handleResolvePred = (won: boolean, delta: number, message: string) => {
    setPoints((p) => Math.max(0, p + delta))
    setStreak((s) => (won ? s + 1 : 0))
    showToast(message)
  }

  const handleLaunchBundles = (bundles: UserSnapshotBundle[], includeCritics: boolean) => {
    if (!bundles.length || !demoData) return
    setImporting(true)
    try {
      persistUploadedBundles(bundles)
      const finalBundles = includeCritics
        ? [...bundles, ...demoData.user_stats.map((u) => lakehouseUserToBundle(demoData, u.user_id))]
        : bundles
      const imported = buildSquadFromBundles(finalBundles, demoData.movies)
      setActiveData(imported)
      setUploadOpen(false)
      if (imported.user_stats.length === 1) {
        const u = imported.user_stats[0]
        showToast(`Loaded ${u.display_name} (${u.total_watches} logs) vs. IMDb!`)
      } else {
        showToast(`Loaded ${imported.user_stats.length} profiles (${imported.all_watches.length} logs)!`)
      }
    } catch (err) {
      showToast(`Import failed: ${err instanceof Error ? err.message : 'Unknown error'}`)
    } finally {
      setImporting(false)
    }
  }

  const handleCompareWithBuiltInCritics = () => {
    if (!demoData || stagedFriends.length === 0) return
    handleLaunchBundles(
      stagedFriends.map((s) => s.bundle),
      true,
    )
  }

  const handleCopyActiveShareLink = async () => {
    if (!demoData || !activeData || activeData.meta.mode === 'demo') return
    const bundles =
      stagedFriends.length > 0
        ? stagedFriends.map((s) => s.bundle)
        : activeData.user_stats.map((u) => lakehouseUserToBundle(activeData, u.user_id))
    try {
      const link = await encodeSquadShareLink(bundles, demoData.movies)
      await navigator.clipboard.writeText(link)
      showToast(`Copied short share link (${link.length} chars) — send it to friends!`)
    } catch {
      showToast('Clipboard unavailable — open Manage Squad to download snapshot.')
    }
  }

  if (error) {
    return (
      <div className="app-shell">
        <div className="card card-ink-border">
          <h2>Unable to load squad data</h2>
          <p className="card-sub">{error}</p>
          <button className="btn btn-primary" onClick={() => window.location.reload()}>
            Retry
          </button>
        </div>
      </div>
    )
  }

  if (!activeData) {
    return (
      <div className="app-shell">
        <div className="card card-ink-border" style={{ textAlign: 'center', padding: 48 }}>
          <h2 className="serif" style={{ fontSize: '2.2rem', margin: 0 }}>Loading CineSquad…</h2>
        </div>
      </div>
    )
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">C</div>
          <div>
            <div className="brand-title">CineSquad</div>
            <div className="brand-sub">Squad Cinema · Wrapped · Games</div>
          </div>
        </div>

        <nav className="nav-tabs" role="tablist" aria-label="Primary sections">
          {(
            [
              { id: 'squad', label: 'Squad', icon: <Users size={15} /> },
              { id: 'wrapped', label: 'Wrapped', icon: <Sparkles size={15} /> },
              { id: 'taste', label: 'Taste & Influence', icon: <GitBranch size={15} /> },
              { id: 'arena', label: 'Preds & Games', icon: <Flame size={15} /> },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              role="tab"
              aria-selected={tab === item.id}
              className={`nav-tab ${tab === item.id ? 'active' : ''}`}
              onClick={() => setTab(item.id)}
            >
              {item.icon} {item.label}
            </button>
          ))}
        </nav>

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

          <span className="points-pill" aria-label={`${points} Vibe Points`}>
            ✨ {points} pts
          </span>

          {activeData.meta.mode !== 'demo' && demoData && (
            <button
              className="btn btn-sm"
              onClick={() => {
                setActiveData(demoData)
                setStagedFriends([])
                if (window.location.hash.includes('share=') || window.location.hash.includes('s=')) {
                  window.history.replaceState(null, '', window.location.pathname)
                }
                showToast('Switched back to Demo Squad.')
              }}
            >
              Reset Demo
            </button>
          )}

          <button className="btn btn-sm btn-primary" onClick={() => setUploadOpen(true)}>
            <Upload size={14} /> {activeData.meta.mode === 'demo' ? 'Upload ZIPs' : 'Manage Squad'}
          </button>
        </div>
      </header>

      <main>
        {tab === 'squad' && (
          <SquadOverview
            data={activeData}
            onAwardPoints={handleAwardPoints}
            onOpenGames={() => setTab('arena')}
            onOpenUpload={() => setUploadOpen(true)}
            onCompareWithCritics={stagedFriends.length === 1 ? handleCompareWithBuiltInCritics : undefined}
            onShareSquad={activeData.meta.mode !== 'demo' ? () => void handleCopyActiveShareLink() : undefined}
          />
        )}
        {tab === 'wrapped' && <WrappedDeck data={activeData} onAwardPoints={handleAwardPoints} />}
        {tab === 'taste' && (
          <TasteAndInfluence
            data={activeData}
            onOpenUpload={() => setUploadOpen(true)}
            onCompareWithCritics={stagedFriends.length === 1 ? handleCompareWithBuiltInCritics : undefined}
          />
        )}
        {tab === 'arena' && (
          <PartyArena
            data={activeData}
            points={points}
            streak={streak}
            incomingPred={incomingPred}
            onClearIncomingPred={() => setIncomingPred(null)}
            onResolvePred={handleResolvePred}
            onAwardPoints={handleAwardPoints}
          />
        )}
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
