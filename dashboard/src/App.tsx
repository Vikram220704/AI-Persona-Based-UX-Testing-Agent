import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { BaselineVsPersonas } from './Baseline'
import { Feed, snippet } from './Feed'
import { Findings } from './Findings'
import type { Review } from './Findings'
import { FixImpact } from './FixImpact'
import { Home } from './Home'
import { ReportView } from './Report'
import { DEFAULT_PERSONAS, JOURNEYS, personaName, plural } from './types'
import type { AIReview, Conn, Journey, PersonaRun, Run, RunEvent, RunListItem, Step, StepRef } from './types'

const emptyRun = (): Run => ({
  runId: '', url: '', journey: null, personas: [], byPersona: {}, findings: [], report: null, aiReviews: null,
  aiReviewError: null, latest: null, complete: false, errors: [],
})

const byFinding = (reviews: AIReview[]) => Object.fromEntries(reviews.map((r) => [r.finding_id, r]))

function setParam(key: string, value: string | null) {
  const q = new URLSearchParams(location.search)
  if (value) q.set(key, value)
  else q.delete(key)
  const s = q.toString()
  window.history.replaceState(null, '', s ? `?${s}` : location.pathname)
}

const withPersona = (run: Run, id: string, change: (p: PersonaRun) => PersonaRun): Run => ({
  ...run,
  personas: run.personas.includes(id) ? run.personas : [...run.personas, id],
  byPersona: { ...run.byPersona, [id]: change(run.byPersona[id] ?? { status: 'waiting', steps: [] }) },
})

// The stream replays every event from run_started on reconnect, so run_started resets the state.
function apply(run: Run, e: RunEvent | null): Run {
  if (!e) return emptyRun()
  switch (e.event) {
    case 'run_started':
      return {
        ...emptyRun(),
        runId: e.run_id,
        url: e.url,
        journey: e.journey ?? null,
        personas: e.personas,
        byPersona: Object.fromEntries(e.personas.map((p) => [p, { status: 'waiting', steps: [] }])),
      }
    case 'persona_started':
      return withPersona(run, e.persona, (p) => ({ ...p, status: 'running' }))
    case 'step': {
      const step: Step = { persona: e.persona, step_num: e.step_num, action: e.action, thought: e.thought, screenshot: e.screenshot }
      return { ...withPersona(run, e.persona, (p) => ({ ...p, status: 'running', steps: [...p.steps, step] })), latest: step }
    }
    case 'finding':
      return run.findings.some((f) => f.id === e.finding.id) ? run : { ...run, findings: [...run.findings, e.finding] }
    case 'persona_complete':
      return withPersona(run, e.persona, (p) => ({
        ...p, status: e.outcome ?? (e.completed ? 'completed' : 'abandoned'), stepsTaken: e.steps_taken,
      }))
    case 'report': {
      let next: Run = {
        ...run, report: e.report, findings: e.report.findings,
        aiReviews: e.report.ai_reviews ? byFinding(e.report.ai_reviews) : run.aiReviews,
      }
      for (const [id, p] of Object.entries(e.report.personas)) {
        next = withPersona(next, id, (pr) => ({ ...pr, status: p.outcome, stepsTaken: p.steps_taken }))
      }
      return next
    }
    case 'ai_review':
      return { ...run, aiReviews: byFinding(e.reviews), aiReviewError: e.error ?? null }
    case 'run_complete':
      return { ...run, complete: true }
    case 'error':
      return run.errors.includes(e.message) ? run : { ...run, errors: [...run.errors, e.message] }
    default:
      return run
  }
}

type Notice = { kind: 'busy' | 'error'; text: string; action?: { label: string; run: () => void } } | null

const down = (retry: () => void): Notice => ({
  kind: 'error',
  text: 'Can’t reach the test server. Start the backend on port 8000, then try again.',
  action: { label: 'Try again', run: retry },
})

async function rejection(res: Response) {
  try {
    const { detail } = await res.json()
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail) && typeof detail[0]?.msg === 'string') return detail[0].msg as string
  } catch {
    // Not JSON: fall back to the status code.
  }
  return `HTTP ${res.status}`
}

export default function App() {
  const [url, setUrl] = useState('https://www.saucedemo.com')
  const [run, dispatch] = useReducer(apply, undefined, emptyRun)
  const [conn, setConn] = useState<Conn>('idle')
  const [notice, setNotice] = useState<Notice>(null)
  const [history, setHistory] = useState<RunListItem[]>([])
  const [pinned, setPinned] = useState<StepRef | null>(null)
  const [journey, setJourney] = useState<Journey>('full')
  const [cast, setCast] = useState<string[]>(DEFAULT_PERSONAS)
  const [filter, setFilter] = useState<string | null>(() => new URLSearchParams(location.search).get('findings'))
  const [highlight, setHighlight] = useState<{ ids: string[]; issue: string } | null>(null)
  const [accepted, setAccepted] = useState<string[]>([])
  const keepAccepted = useCallback(
    (reviews: Record<string, Review>) => setAccepted(Object.keys(reviews).filter((id) => reviews[id].status === 'accepted')),
    [],
  )
  const source = useRef<EventSource | null>(null)
  const urlField = useRef<HTMLInputElement>(null)

  useEffect(() => {
    loadHistory()
    const params = new URLSearchParams(location.search)
    const sample = params.get('sample')
    const linked = params.get('run')
    if (import.meta.env.DEV && sample) {
      import('./dev/sample').then(({ samples }) => {
        const { events, conn } = samples[sample] ?? samples.all
        events.forEach(dispatch)
        setConn(conn)
      })
    } else if (linked) watch(linked)
    return () => source.current?.close()
  }, [])

  function filterFindings(persona: string | null) {
    setFilter(persona)
    setParam('findings', persona)
  }

  function showFindings(ids: string[], issue: string) {
    filterFindings(null)
    setHighlight({ ids, issue })
    document.getElementById('findings-h')?.scrollIntoView({ block: 'start' })
  }

  async function loadHistory() {
    try {
      const res = await fetch('/api/runs')
      if (res.ok) setHistory(await res.json())
    } catch {
      // No run history is fine; the idle state just omits the list.
    }
  }

  function watch(runId?: string) {
    source.current?.close()
    dispatch(null)
    setPinned(null)
    setHighlight(null)
    setNotice(null)
    setConn('connecting')
    setParam('run', runId ?? null)
    const es = new EventSource(runId ? `/api/runs/stream?run_id=${encodeURIComponent(runId)}` : '/api/runs/stream')
    source.current = es
    let received = false
    // A stream that ends right after an error event will not resume; reconnecting would only replay it.
    let endedOnError = false
    // Each reconnect replays the run from the start. Three in a row with nothing new means the stream is stuck.
    let count = 0
    let best = 0
    let stalls = 0
    es.onopen = () => {
      setConn('live')
      document.getElementById('status-bar')?.focus()
    }
    es.onmessage = (m) => {
      let e: RunEvent
      try {
        e = JSON.parse(m.data) as RunEvent
      } catch {
        return
      }
      received = true
      count++
      endedOnError = e.event === 'error'
      dispatch(e)
      if (e.event === 'run_complete') {
        es.close()
        setConn('done')
        loadHistory()
      }
    }
    es.onerror = () => {
      stalls = count > best ? 0 : stalls + 1
      best = Math.max(best, count)
      count = 0
      if (es.readyState !== EventSource.CLOSED && !endedOnError && stalls < 3) {
        setConn('reconnecting')
        return
      }
      es.close()
      setConn('closed')
      if (received) {
        setNotice({
          kind: 'error',
          text: 'The stream stopped before the run finished. The server may have restarted or dropped the connection.',
          action: { label: 'Reconnect', run: () => watch(runId) },
        })
      } else if (runId) {
        setNotice({
          kind: 'error',
          text: 'That run could not be found on the server, or it has no events yet.',
          action: { label: 'Try again', run: () => watch(runId) },
        })
      } else {
        setNotice(down(() => watch()))
      }
    }
  }

  async function start(mock: boolean) {
    setNotice(null)
    setConn('starting')
    let res: Response
    try {
      res = await fetch('/api/runs/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mock ? { url, journey, mock: true } : { url, journey, personas: cast }),
      })
    } catch {
      setConn('idle')
      setNotice(down(() => start(mock)))
      return
    }
    if (res.ok) {
      const { run_id } = (await res.json()) as { run_id: string }
      watch(run_id)
      return
    }
    // Phase 0 backend has no POST yet; its bare stream replays the mock run.
    if (res.status === 404 || res.status === 405) {
      watch()
      return
    }
    setConn('idle')
    if (res.status === 409) {
      const running = (await findRunning()) ?? history.find((r) => r.status === 'running')?.run_id
      setNotice({
        kind: 'busy',
        text: 'Another test is already running. Only one live run can go at a time.',
        action: running ? { label: 'Watch the running test', run: () => watch(running) } : undefined,
      })
    } else if (res.status >= 500) {
      const detail = await rejection(res)
      setNotice({ kind: 'error', text: `The server hit an error: ${detail}. Try again or check the server logs.` })
    } else {
      setNotice({ kind: 'error', text: `The server rejected this test: ${await rejection(res)}. Check the URL and try again.` })
    }
  }

  async function findRunning() {
    try {
      const res = await fetch('/api/runs')
      if (!res.ok) return undefined
      const runs = (await res.json()) as RunListItem[]
      return runs.find((r) => r.status === 'running')?.run_id
    } catch {
      return undefined
    }
  }

  function reset() {
    source.current?.close()
    dispatch(null)
    setPinned(null)
    setHighlight(null)
    setNotice(null)
    setConn('idle')
    setParam('run', null)
    loadHistory()
  }

  const findStep = (ref: StepRef | null) =>
    ref ? run.byPersona[ref.persona]?.steps.find((s) => s.step_num === ref.step_num) ?? null : null
  const shown = findStep(pinned) ?? run.latest
  const busy = conn === 'starting' || conn === 'connecting' || conn === 'live' || conn === 'reconnecting'
  const idle = !run.runId && !busy
  const Brand = idle ? 'p' : 'h1'

  function showStep(ref: StepRef) {
    setPinned(ref)
    document.getElementById('now-h')?.scrollIntoView({ block: 'start' })
  }

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <a href="#main" className="visually-hidden focus:not-sr-only absolute left-2 top-2 z-50 bg-ink text-paper px-3 py-2 font-bold">
        Skip to main content
      </a>
      <header className="border-b border-rule bg-paper">
        <div className="mx-auto flex max-w-page flex-col gap-x-8 gap-y-3 px-4 py-3 md:px-8 lg:flex-row lg:items-end">
          <Brand className="text-lg font-bold whitespace-nowrap lg:pb-2">
            {idle ? (
              'WhoClicks'
            ) : (
              <button type="button" className="cursor-pointer hover:text-ink-2" onClick={reset} title="Back to the home page">
                WhoClicks
              </button>
            )}
          </Brand>
          <form
            className="flex min-w-0 flex-wrap items-end gap-2 lg:flex-1"
            onSubmit={(e) => {
              e.preventDefault()
              start(false)
            }}
          >
            <label className="flex basis-full flex-col gap-1 text-xs font-bold text-muted sm:basis-auto sm:flex-1">
              Site to test
              <input
                ref={urlField}
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                disabled={busy}
                className="field text-base font-normal text-ink"
                spellCheck={false}
              />
            </label>
            <label className="flex basis-full flex-col gap-1 text-xs font-bold text-muted sm:basis-auto">
              Journey
              <select
                value={journey}
                onChange={(e) => setJourney(e.target.value as Journey)}
                disabled={busy}
                className="field text-base font-normal text-ink"
              >
                <option value="full">Full checkout</option>
                <option value="short">Short: login to cart</option>
              </select>
            </label>
            <button type="submit" className="btn btn-primary flex-1 sm:flex-none" disabled={busy || cast.length === 0} aria-busy={conn === 'starting'}>
              {conn === 'starting' ? 'Starting…' : 'Start test'}
            </button>
            <button type="button" className="btn btn-line flex-1 sm:flex-none" disabled={busy} onClick={() => start(true)}>
              Replay demo run
            </button>
          </form>
        </div>
      </header>

      <StatusBar run={run} conn={conn} onReset={reset} />
      <SectionNav run={run} busy={busy} />

      <main id="main" className={idle ? 'flex flex-col' : 'mx-auto flex max-w-page flex-col gap-10 px-4 py-6 md:px-8 md:py-8'}>
        {notice && (
          <div
            role="alert"
            className={`flex flex-wrap items-center justify-between gap-3 border-2 p-4 ${idle ? 'mx-4 mt-6 md:mx-8' : ''} ${
              notice.kind === 'busy' ? 'border-ink bg-notice-wash' : 'border-error bg-error-wash'
            }`}
          >
            <p className={notice.kind === 'busy' ? '' : 'font-bold text-error'}>{notice.text}</p>
            <div className="flex gap-2">
              {notice.action && (
                <button type="button" className="btn btn-line" onClick={notice.action.run}>
                  {notice.action.label}
                </button>
              )}
              <button type="button" className="btn-text" onClick={() => setNotice(null)}>
                Dismiss
              </button>
            </div>
          </div>
        )}
        {run.errors.length > 0 && (
          <div role="alert" className="border-2 border-error bg-error-wash p-4">
            <p className="font-bold text-error">
              {run.errors.length === 1 ? 'The run hit an error' : `The run hit ${plural(run.errors.length, 'error')}`}
            </p>
            <ul className="mt-1 flex flex-col gap-1 text-sm">
              {run.errors.map((m) => (
                <li key={m} className="wrap-anywhere">{snippet(m, 400)}</li>
              ))}
            </ul>
          </div>
        )}

        {idle ? (
          <>
            <Home
              history={history}
              onOpenRun={watch}
              onReplay={() => start(true)}
              cast={cast}
              onCast={setCast}
              onTestOwn={() => {
                urlField.current?.focus()
                urlField.current?.select()
              }}
            />
          </>
        ) : (
          <>
            <Pipeline run={run} busy={busy} />
            <SummaryKPIs run={run} />
            <Feed
              run={run}
              conn={conn}
              shown={shown}
              pinned={findStep(pinned) ? pinned : null}
              onPin={setPinned}
            />
            <ReportView run={run} running={busy} onShowFindings={showFindings} />
            {run.complete && <BaselineVsPersonas run={run} />}
            {run.runId && (
              <>
                <Findings
                  key={run.runId}
                  findings={run.findings}
                  aiReviews={run.aiReviews}
                  aiReviewError={run.aiReviewError}
                  merged={!!run.report}
                  running={busy}
                  runId={run.runId}
                  filter={filter}
                  onFilter={filterFindings}
                  highlight={highlight}
                  onClearHighlight={() => setHighlight(null)}
                  canShow={(ref) => !!findStep(ref)}
                  onShowStep={showStep}
                  onReviews={keepAccepted}
                />
                {run.complete && run.findings.length > 0 && <FixImpact run={run} accepted={accepted} />}
                {run.complete && run.findings.length > 0 && (
                  <section id="export-h" className="flex flex-col gap-4">
                    <h2 className="text-lg font-bold">Export</h2>
                    <div className="flex flex-wrap gap-3">
                      <a href={`/api/runs/${encodeURIComponent(run.runId)}/export?fmt=csv`}
                         className="btn btn-line" download>
                        Export CSV
                      </a>
                      <a href={`/api/runs/${encodeURIComponent(run.runId)}/export?fmt=json`}
                         className="btn btn-line" download>
                        Export Jira JSON
                      </a>
                    </div>
                  </section>
                )}
              </>
            )}
          </>
        )}
      </main>
    </div>
  )
}

function StatusBar({ run, conn, onReset }: { run: Run; conn: Conn; onReset: () => void }) {
  const journey = run.journey ? `, ${JOURNEYS[run.journey]}` : ''
  const text = {
    idle: 'No test running.',
    starting: 'Starting the test…',
    connecting: 'Connecting to the test server…',
    live: run.runId
      ? `Testing ${run.url}${journey}, with ${plural(run.personas.length, 'persona')}.`
      : 'Connected. Waiting for the run to start…',
    reconnecting: 'Connection dropped. Reconnecting…',
    done: `Finished testing ${run.url}${journey}.`,
    closed: run.runId ? `The stream for ${run.url} closed before the run finished.` : 'Not connected.',
  }[conn]
  const showBack = conn !== 'idle'
  const leavingLive = conn !== 'done' && conn !== 'closed' && run.runId !== '' && run.runId !== 'run_mock'
  return (
    <div id="status-bar" tabIndex={-1} className={conn === 'idle' ? 'visually-hidden' : 'border-b border-rule bg-paper-2'}>
      <div className="mx-auto flex max-w-page items-center justify-between gap-4 px-4 py-2 text-sm text-ink-2 md:px-8">
        <p className="wrap-anywhere">
          <span role="status">{text}</span>
          {conn === 'live' && run.latest && ` Now: ${personaName(run.latest.persona)}, step ${run.latest.step_num}.`}
        </p>
        {showBack && (
          <button
            type="button"
            className="btn-text shrink-0"
            onClick={onReset}
            title={leavingLive ? 'The test keeps running on the server. Open it again from Earlier runs.' : undefined}
          >
            Back to home
          </button>
        )}
      </div>
    </div>
  )
}

function SectionNav({ run, busy }: { run: Run; busy: boolean }) {
  if (!run.runId && !busy) return null
  const hasReport = !!run.report
  const hasFindings = run.findings.length > 0

  const items: { id: string; label: string; enabled: boolean }[] = [
    { id: 'now-h', label: 'Replay', enabled: true },
    { id: 'report-h', label: 'Report', enabled: hasReport },
    { id: 'baseline', label: 'Baseline', enabled: run.complete },
    { id: 'findings-h', label: 'Review', enabled: hasFindings },
    { id: 'impact', label: 'Fix impact', enabled: run.complete && hasFindings },
    { id: 'export-h', label: 'Export', enabled: run.complete && hasFindings },
  ]

  return (
    <nav aria-label="Sections" className="sticky top-0 z-30 border-b border-rule bg-paper/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-page items-center gap-1 px-4 py-1.5 md:px-8">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            disabled={!item.enabled}
            onClick={() => document.getElementById(item.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            className="rounded-sm px-3 py-1.5 text-sm font-bold transition-colors enabled:cursor-pointer enabled:hover:bg-paper-2 disabled:text-muted"
          >
            {item.label}
          </button>
        ))}
      </div>
    </nav>
  )
}

type PipelinePhase = 'waiting' | 'running' | 'done' | 'error'

function Pipeline({ run, busy }: { run: Run; busy: boolean }) {
  if (!run.runId && !busy) return null

  const phases: { label: string; status: PipelinePhase }[] = [
    ...run.personas.map((id) => {
      const pr = run.byPersona[id]
      let status: PipelinePhase = 'waiting'
      if (pr?.status === 'running') status = 'running'
      else if (pr?.status === 'error') status = 'error'
      else if (pr && pr.status !== 'waiting') status = 'done'
      return { label: personaName(id), status }
    }),
    { label: 'Report', status: run.report ? 'done' : run.personas.every((id) => { const s = run.byPersona[id]?.status; return s && s !== 'waiting' && s !== 'running' }) ? 'running' : 'waiting' },
    { label: 'AI Review', status: run.aiReviews ? 'done' : run.report && !run.complete ? 'running' : 'waiting' },
  ]

  return (
    <div className="enter flex flex-wrap items-center gap-2" role="status" aria-label="Pipeline progress">
      {phases.map((phase, i) => (
        <div key={i} className="flex items-center gap-2">
          {i > 0 && <span className="text-rule" aria-hidden="true">&rarr;</span>}
          <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold ${
            phase.status === 'done' ? 'bg-success/15 text-success'
            : phase.status === 'running' ? 'bg-accent/15 text-accent pipeline-pulse'
            : phase.status === 'error' ? 'bg-error/15 text-error'
            : 'bg-paper-3 text-muted'
          }`}>
            {phase.status === 'done' && <span aria-hidden="true">&#10003;</span>}
            {phase.status === 'running' && <span className="inline-block h-2 w-2 rounded-full bg-current" aria-hidden="true" />}
            {phase.status === 'error' && <span aria-hidden="true">&#10007;</span>}
            {phase.label}
          </span>
        </div>
      ))}
    </div>
  )
}

function SummaryKPIs({ run }: { run: Run }) {
  if (!run.complete || !run.report) return null
  const report = run.report
  const ids = run.personas.filter((id) => report.personas[id])
  const completed = ids.filter((id) => report.personas[id].completed).length
  const total = ids.length
  const avgSteps = ids.length > 0
    ? Math.round(ids.reduce((sum, id) => sum + report.personas[id].steps_taken, 0) / ids.length)
    : 0
  const critical = run.findings.filter((f) => f.severity === 'critical').length
  const high = run.findings.filter((f) => f.severity === 'high').length
  const confirmed = run.aiReviews ? Object.values(run.aiReviews).filter((r) => r.verdict === 'confirmed').length : 0

  const cards: { label: string; value: string; detail: string; accent?: string }[] = [
    { label: 'Completion', value: `${completed}/${total}`, detail: `${completed} of ${total} personas finished`, accent: completed === total ? 'border-success' : 'border-error' },
    { label: 'Avg Steps', value: String(avgSteps), detail: 'steps per persona on average' },
    { label: 'Findings', value: String(run.findings.length), detail: `${critical} critical, ${high} high`, accent: critical > 0 ? 'border-error' : '' },
    { label: 'AI Confirmed', value: String(confirmed), detail: `of ${run.findings.length} reviewed by AI`, accent: confirmed > 0 ? 'border-success' : '' },
  ]

  return (
    <div className="enter grid grid-cols-2 gap-3 md:grid-cols-4">
      {cards.map((c) => (
        <div key={c.label} className={`border-2 border-ink bg-paper p-4 ${c.accent ? `border-l-4 ${c.accent}` : ''}`}>
          <p className="text-sm font-bold text-ink-2">{c.label}</p>
          <p className="num mt-1 text-2xl font-bold">{c.value}</p>
          <p className="mt-0.5 text-sm text-muted">{c.detail}</p>
        </div>
      ))}
    </div>
  )
}
