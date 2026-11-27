import { useEffect, useReducer, useRef, useState } from 'react'
import { Feed } from './Feed'
import { Findings } from './Findings'
import type { Conn, PersonaRun, Run, RunEvent, RunListItem, Step, StepRef } from './types'

const emptyRun = (): Run => ({
  runId: '', url: '', personas: [], byPersona: {}, findings: [], latest: null, complete: false, error: null,
})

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
        ...p, status: e.completed ? 'completed' : 'abandoned', stepsTaken: e.steps_taken,
      }))
    case 'run_complete':
      return { ...run, complete: true }
    case 'error':
      return { ...run, error: e.message }
    default:
      return run
  }
}

type Notice = { kind: 'busy' | 'down' | 'error'; text: string; runningId?: string } | null

const DOWN: Notice = {
  kind: 'down',
  text: 'Can’t reach the test server. Start the backend on port 8000, then try again.',
}

export default function App() {
  const [url, setUrl] = useState('https://www.saucedemo.com')
  const [run, dispatch] = useReducer(apply, undefined, emptyRun)
  const [conn, setConn] = useState<Conn>('idle')
  const [notice, setNotice] = useState<Notice>(null)
  const [history, setHistory] = useState<RunListItem[]>([])
  const [pinned, setPinned] = useState<StepRef | null>(null)
  const source = useRef<EventSource | null>(null)

  useEffect(() => {
    loadHistory()
    const linked = new URLSearchParams(location.search).get('run')
    if (linked) watch(linked)
    return () => source.current?.close()
  }, [])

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
    setNotice(null)
    setConn('connecting')
    window.history.replaceState(null, '', runId ? `?run=${encodeURIComponent(runId)}` : location.pathname)
    const es = new EventSource(runId ? `/api/runs/stream?run_id=${encodeURIComponent(runId)}` : '/api/runs/stream')
    source.current = es
    let received = false
    let failed = false
    es.onopen = () => setConn('live')
    es.onmessage = (m) => {
      const e = JSON.parse(m.data) as RunEvent
      received = true
      dispatch(e)
      if (e.event === 'error') failed = true
      if (e.event === 'run_complete') {
        es.close()
        setConn('done')
        loadHistory()
      }
    }
    es.onerror = () => {
      if (es.readyState !== EventSource.CLOSED && !failed) {
        setConn('reconnecting')
        return
      }
      es.close()
      setConn('closed')
      if (!received) setNotice(runId ? { kind: 'error', text: 'That run could not be found on the server.' } : DOWN)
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
        body: JSON.stringify(mock ? { url, mock: true } : { url }),
      })
    } catch {
      setConn('idle')
      setNotice(DOWN)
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
      const running = history.find((r) => r.status === 'running')?.run_id ?? (await findRunning())
      setNotice({ kind: 'busy', text: 'Another test is already running. Only one live run can go at a time.', runningId: running })
    } else if (res.status >= 500) {
      setNotice(DOWN)
    } else {
      setNotice({ kind: 'error', text: `The server rejected this test (HTTP ${res.status}). Check the URL and try again.` })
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

  const findStep = (ref: StepRef | null) =>
    ref ? run.byPersona[ref.persona]?.steps.find((s) => s.step_num === ref.step_num) ?? null : null
  const shown = findStep(pinned) ?? run.latest
  const busy = conn === 'starting' || conn === 'connecting' || conn === 'live' || conn === 'reconnecting'

  function showStep(ref: StepRef) {
    setPinned(ref)
    document.getElementById('now-h')?.scrollIntoView({ block: 'start' })
  }

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <header className="bg-ink text-paper">
        <div className="mx-auto flex max-w-page flex-col gap-x-8 gap-y-3 px-4 py-4 md:px-8 lg:flex-row lg:items-end">
          <h1 className="text-lg font-bold whitespace-nowrap lg:pb-1.5">Persona UX Testing</h1>
          <form
            className="flex min-w-0 flex-wrap items-end gap-2 lg:flex-1"
            onSubmit={(e) => {
              e.preventDefault()
              start(false)
            }}
          >
            <label className="flex basis-full flex-col gap-1 text-sm text-bar-muted sm:basis-auto sm:flex-1">
              Site to test
              <input
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                disabled={busy}
                className="field text-base"
                spellCheck={false}
              />
            </label>
            <button type="submit" className="btn btn-primary flex-1 sm:flex-none" disabled={busy} aria-busy={conn === 'starting'}>
              {conn === 'starting' ? 'Starting…' : 'Start test'}
            </button>
            <button type="button" className="btn btn-bar flex-1 sm:flex-none" disabled={busy} onClick={() => start(true)}>
              Replay demo run
            </button>
          </form>
        </div>
      </header>

      <StatusBar run={run} conn={conn} />

      <main className="mx-auto flex max-w-page flex-col gap-10 px-4 py-6 md:px-8 md:py-8">
        {notice && (
          <div
            role="alert"
            className={`flex flex-wrap items-center justify-between gap-3 border-2 p-4 ${
              notice.kind === 'busy' ? 'border-ink bg-notice-wash' : 'border-error bg-error-wash'
            }`}
          >
            <p className={notice.kind === 'busy' ? '' : 'font-bold text-error'}>{notice.text}</p>
            <div className="flex gap-2">
              {notice.runningId && (
                <button type="button" className="btn btn-line" onClick={() => watch(notice.runningId)}>
                  Watch the running test
                </button>
              )}
              <button type="button" className="btn-text" onClick={() => setNotice(null)}>
                Dismiss
              </button>
            </div>
          </div>
        )}
        {run.error && (
          <div role="alert" className="border-2 border-error bg-error-wash p-4">
            <p className="font-bold text-error">The run hit an error</p>
            <p className="mt-1 text-sm">{run.error}</p>
          </div>
        )}

        <Feed
          run={run}
          conn={conn}
          history={history}
          shown={shown}
          pinned={findStep(pinned) ? pinned : null}
          onPin={setPinned}
          onOpenRun={watch}
        />
        <Findings
          findings={run.findings}
          running={busy}
          started={!!run.runId}
          canShow={(ref) => !!findStep(ref)}
          onShowStep={showStep}
        />
      </main>
    </div>
  )
}

function StatusBar({ run, conn }: { run: Run; conn: Conn }) {
  const total = run.personas.length
  const text = {
    idle: 'No test running.',
    starting: 'Starting the test…',
    connecting: 'Connecting to the test server…',
    live: run.runId ? `Testing ${run.url} with ${total} persona${total === 1 ? '' : 's'}.` : 'Connected. Waiting for the run to start…',
    reconnecting: 'Connection dropped. Reconnecting…',
    done: `Finished testing ${run.url}.`,
    closed: run.runId ? `The stream for ${run.url} closed before the run finished.` : 'Not connected.',
  }[conn]
  return (
    <div className="border-b border-rule bg-paper-2">
      <p role="status" className="mx-auto max-w-page px-4 py-2 text-sm text-ink-2 md:px-8">
        <span className="break-all">{text}</span>
      </p>
    </div>
  )
}
