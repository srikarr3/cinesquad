import { useCallback, useEffect, useState } from 'react'
import { Flame, GitBranch, Monitor, Moon, Sparkles, Sun, Upload, Users } from 'lucide-react'
import PartyArena from './components/PartyArena'
import SquadOverview from './components/SquadOverview'
import TasteAndInfluence from './components/TasteAndInfluence'
import UploadSquadModal, { type StagedFriend } from './components/UploadSquadModal'
import WrappedDeck from './components/WrappedDeck'
import type { PipelineMetrics, SquadLakehouse } from './types'
import {
  buildSquadFromBundles,
  decodeCustomPredFromHash,
  decodeShareHashPayload,
  encodeSquadShareLinkDetails,
  lakehouseUserToBundle,
  type ShareablePredPayload,
  type UserSnapshotBundle,
} from './utils/zipIngest'

type Tab = 'squad' | 'wrapped' | 'taste' | 'arena'
type ThemeMode = 'light' | 'dark' | 'system'
export const COLLECTED_UPLOADS_KEY = 'cinesquad_collected_uploads_v1'
const POINTS_KEY = 'cinesquad_vibe_pts_v1'
const UNLOCKED_PERKS_KEY = 'cinesquad_unlocked_perks_v1'
const KUDOS_USED_KEY = 'cinesquad_kudos_used_v1'
const PERK_DURATION_MS = 20_000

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
  const [criticsAttached, setCriticsAttached] = useState(false)
  const [incomingPred, setIncomingPred] = useState<ShareablePredPayload | null>(null)
  const [pendingShareUrl, setPendingShareUrl] = useState<string | null>(null)
  const [unlockedPerks, setUnlockedPerks] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(UNLOCKED_PERKS_KEY)
      return raw ? (JSON.parse(raw) as string[]) : []
    } catch {
      return []
    }
  })
  const [perkEndsAt, setPerkEndsAt] = useState<Record<string, number>>({})
  const [nowMs, setNowMs] = useState<number>(() => Date.now())
  const [justActivatedPerk, setJustActivatedPerk] = useState<string | null>(null)
  const [kudosUsedMap, setKudosUsedMap] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem(KUDOS_USED_KEY)
      return raw ? (JSON.parse(raw) as Record<string, number>) : {}
    } catch {
      return {}
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem(UNLOCKED_PERKS_KEY, JSON.stringify(unlockedPerks))
    } catch {
      // Ignore quota errors
    }
  }, [unlockedPerks])

  useEffect(() => {
    try {
      localStorage.setItem(KUDOS_USED_KEY, JSON.stringify(kudosUsedMap))
    } catch {
      // Ignore quota errors
    }
  }, [kudosUsedMap])

  const hasLivePerks = Object.values(perkEndsAt).some((ts) => ts > nowMs)
  useEffect(() => {
    if (!hasLivePerks) return
    const id = window.setInterval(() => {
      const t = Date.now()
      setNowMs(t)
      setPerkEndsAt((prev) => {
        const next: Record<string, number> = {}
        let changed = false
        for (const [k, v] of Object.entries(prev)) {
          if (v > t) next[k] = v
          else changed = true
        }
        return changed ? next : prev
      })
    }, 500)
    return () => window.clearInterval(id)
  }, [hasLivePerks])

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

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev))
    }, 4000)
  }, [])

  const persistUploadedBundles = useCallback((bundles: UserSnapshotBundle[]) => {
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
  }, [])

  const applyHashState = useCallback(
    async (hash: string, squad: SquadLakehouse, fallbackToDemo = false): Promise<boolean> => {
      const sharedPred = decodeCustomPredFromHash(hash)
      if (sharedPred) {
        setIncomingPred(sharedPred)
        setTab('arena')
        if (fallbackToDemo) setActiveData(squad)
        showToast(`${sharedPred.by} challenged you: “${sharedPred.q}”`)
        return true
      }

      const decoded = await decodeShareHashPayload(hash, squad.movies)
      if (decoded.bundles.length > 0) {
        setStagedFriends(decoded.bundles.map((b, i) => ({ id: `shared-${Date.now()}-${i}`, bundle: b })))
        setCriticsAttached(decoded.includeCritics)
        persistUploadedBundles(decoded.bundles)
        const finalBundles = decoded.includeCritics
          ? [...decoded.bundles, ...squad.user_stats.map((u) => lakehouseUserToBundle(squad, u.user_id))]
          : decoded.bundles
        setActiveData(buildSquadFromBundles(finalBundles, squad.movies))
        setTab('squad')
        showToast(
          decoded.includeCritics
            ? `Loaded ${decoded.bundles[0].name} + Built-In Critics!`
            : decoded.bundles.length === 1
              ? `Loaded ${decoded.bundles[0].name} (${decoded.bundles[0].watches.length} logs)! Upload your ZIP to compare.`
              : `Loaded ${decoded.bundles.length} friends from share link!`,
        )
        return true
      }

      if (fallbackToDemo) setActiveData(squad)
      return false
    },
    [persistUploadedBundles, showToast],
  )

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
        await applyHashState(window.location.hash, squad, true)
      })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)))
  }, [applyHashState])

  useEffect(() => {
    if (!demoData) return
    const onHashChange = () => {
      void applyHashState(window.location.hash, demoData, false)
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [demoData, applyHashState])

  const handleAwardPoints = (delta: number, message: string) => {
    setPoints((p) => Math.max(0, p + delta))
    showToast(message)
  }

  const handleResolvePred = (won: boolean, delta: number, message: string) => {
    setPoints((p) => Math.max(0, p + delta))
    setStreak((s) => (won ? s + 1 : 0))
    showToast(message)
  }

  const triggerPerkBurst = (id: string) => {
    setJustActivatedPerk(id)
    window.setTimeout(() => {
      setJustActivatedPerk((prev) => (prev === id ? null : prev))
    }, 850)
  }

  const handleBuyPerk = (id: string, cost: number, label: string) => {
    if (unlockedPerks.includes(id)) return
    if (points < cost) {
      showToast(`Need ${cost} pts for ${label} — win a pred or grab a free refill!`)
      return
    }
    const endTs = Date.now() + PERK_DURATION_MS
    setNowMs(Date.now())
    setPoints((p) => Math.max(0, p - cost))
    setUnlockedPerks((prev) => [...prev, id])
    setPerkEndsAt((prev) => ({ ...prev, [id]: endTs }))
    triggerPerkBurst(id)
    showToast(`${label} active full-screen for 20s!`)
  }

  const handleTogglePerk = (id: string, label: string) => {
    if (!unlockedPerks.includes(id)) return
    const now = Date.now()
    const isRunning = (perkEndsAt[id] ?? 0) > now
    setNowMs(now)
    if (isRunning) {
      setPerkEndsAt((prev) => {
        const next = { ...prev }
        delete next[id]
        return next
      })
      showToast(`Stopped ${label}.`)
    } else {
      setPerkEndsAt((prev) => ({ ...prev, [id]: now + PERK_DURATION_MS }))
      triggerPerkBurst(id)
      showToast(`Replaying ${label} for 20s!`)
    }
  }

  const handleLaunchBundles = (bundles: UserSnapshotBundle[], includeCritics: boolean) => {
    if (!bundles.length || !demoData) return
    setImporting(true)
    try {
      persistUploadedBundles(bundles)
      setCriticsAttached(includeCritics)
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

  const copyOrShowShareUrl = async (url: string, label: string) => {
    try {
      await navigator.clipboard.writeText(url)
      setPendingShareUrl(null)
      showToast(label)
    } catch {
      setPendingShareUrl(url)
      showToast(`Link ready (${url.length} chars) — tap Copy below!`)
    }
  }

  const handleCopyActiveShareLink = async () => {
    if (!demoData || !activeData || activeData.meta.mode === 'demo') return
    const bundles =
      stagedFriends.length > 0
        ? stagedFriends.map((s) => s.bundle)
        : activeData.user_stats.map((u) => lakehouseUserToBundle(activeData, u.user_id))
    const res = await encodeSquadShareLinkDetails(bundles, demoData.movies, { includeCritics: criticsAttached })
    const msg = res.shortened
      ? `Copied short link (${res.url.length} chars): ${res.url}`
      : res.clipped
        ? `Copied compact link (${res.url.length} chars, trimmed oldest logs — use .cinesquad.json for full archive).`
        : `Copied share link (${res.url.length} chars)!`
    await copyOrShowShareUrl(res.url, msg)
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

  const perkRemaining: Record<string, number> = {
    campfire: Math.max(0, Math.ceil(((perkEndsAt.campfire ?? 0) - nowMs) / 1000)),
    rain: Math.max(0, Math.ceil(((perkEndsAt.rain ?? 0) - nowMs) / 1000)),
    crown: Math.max(0, Math.ceil(((perkEndsAt.crown ?? 0) - nowMs) / 1000)),
  }
  const activePerks = Object.keys(perkRemaining).filter((k) => perkRemaining[k] > 0)

  const squadKudosKey = `${activeData.user_stats.map((u) => u.user_id).sort().join('|')}:${activeData.user_stats.length}`
  const kudosLimit = activeData.user_stats.length
  const kudosUsed = kudosUsedMap[squadKudosKey] ?? 0
  const kudosRemaining = Math.max(0, kudosLimit - kudosUsed)

  const handleSendKudos = () => {
    if (kudosRemaining <= 0) return
    const nextUsed = kudosUsed + 1
    setKudosUsedMap((prev) => ({ ...prev, [squadKudosKey]: nextUsed }))
    handleAwardPoints(
      25,
      kudosLimit === 1
        ? 'Sent your 1 solo kudos! +25 pts'
        : `Sent squad kudos (${nextUsed}/${kudosLimit})! +25 pts`,
    )
  }

  const shellClasses = [
    'app-shell',
    perkRemaining.campfire > 0 ? 'has-perk-campfire' : '',
    perkRemaining.rain > 0 ? 'has-perk-rain' : '',
    perkRemaining.crown > 0 ? 'has-perk-crown' : '',
    justActivatedPerk ? 'perk-burst' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={shellClasses}>
      {perkRemaining.campfire > 0 && <div className="campfire-overlay" aria-hidden="true" />}
      {perkRemaining.rain > 0 && <div className="rain-overlay" aria-hidden="true" />}
      {perkRemaining.crown > 0 && <div className="projector-overlay" aria-hidden="true" />}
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
              { id: 'taste', label: 'Taste & Relations', icon: <GitBranch size={15} /> },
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

          {activePerks.length > 0 && (
            <span className="perk-strip" title="Timed Room Perks Active">
              {perkRemaining.campfire > 0 && <span>🔥 {perkRemaining.campfire}s</span>}
              {perkRemaining.rain > 0 && <span>🌧️ {perkRemaining.rain}s</span>}
              {perkRemaining.crown > 0 && <span>👑 {perkRemaining.crown}s</span>}
            </span>
          )}

          {activeData.meta.mode !== 'demo' && demoData && (
            <button
              className="btn btn-sm"
              onClick={() => {
                setActiveData(demoData)
                setStagedFriends([])
                setCriticsAttached(false)
                if (/^#?(u|sq|s|share|p|pred)=/i.test(window.location.hash)) {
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
            kudosRemaining={kudosRemaining}
            kudosLimit={kudosLimit}
            onSendKudos={handleSendKudos}
            onOpenGames={() => setTab('arena')}
            onOpenUpload={() => setUploadOpen(true)}
            onCompareWithCritics={stagedFriends.length === 1 && !criticsAttached ? handleCompareWithBuiltInCritics : undefined}
            onShareSquad={activeData.meta.mode !== 'demo' ? () => void handleCopyActiveShareLink() : undefined}
          />
        )}
        {tab === 'wrapped' && <WrappedDeck data={activeData} onAwardPoints={handleAwardPoints} />}
        {tab === 'taste' && (
          <TasteAndInfluence
            data={activeData}
            onOpenUpload={() => setUploadOpen(true)}
            onCompareWithCritics={stagedFriends.length === 1 && !criticsAttached ? handleCompareWithBuiltInCritics : undefined}
          />
        )}
        {tab === 'arena' && (
          <PartyArena
            data={activeData}
            points={points}
            streak={streak}
            unlockedPerks={unlockedPerks}
            activePerks={activePerks}
            perkRemaining={perkRemaining}
            justActivatedPerk={justActivatedPerk}
            incomingPred={incomingPred}
            onClearIncomingPred={() => setIncomingPred(null)}
            onResolvePred={handleResolvePred}
            onAwardPoints={handleAwardPoints}
            onBuyPerk={handleBuyPerk}
            onTogglePerk={handleTogglePerk}
            onShareFallback={(url) => setPendingShareUrl(url)}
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
        onShareFallback={(url) => setPendingShareUrl(url)}
      />

      {pendingShareUrl && (
        <div
          className="card card-ink-border"
          role="region"
          aria-label="Generated share link"
          style={{
            position: 'fixed',
            bottom: 68,
            right: 20,
            zIndex: 92,
            maxWidth: 420,
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
            alignItems: 'center',
            padding: '10px 12px',
          }}
        >
          <input
            className="input"
            readOnly
            value={pendingShareUrl}
            onFocus={(e) => e.currentTarget.select()}
            style={{ flex: '1 1 200px', minHeight: 36, fontSize: '0.8rem' }}
          />
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => {
              void navigator.clipboard.writeText(pendingShareUrl)
              showToast(`Copied share link (${pendingShareUrl.length} chars)!`)
              setPendingShareUrl(null)
            }}
          >
            Copy ({pendingShareUrl.length}c)
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setPendingShareUrl(null)}>
            ✕
          </button>
        </div>
      )}

      {toast && (
        <div className="confetti-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  )
}
