import { useEffect, useRef } from 'react'
import { Shot } from './Shot'
import { PERSONAS, personaName } from './types'
import type { Conn, PersonaRun, Run, RunListItem, Step, StepRef } from './types'

interface Props {
  run: Run
  conn: Conn
  history: RunListItem[]
  shown: Step | null
  pinned: StepRef | null
  onPin: (ref: StepRef | null) => void
  onOpenRun: (runId: string) => void
}

const streaming = (c: Conn) => c === 'starting' || c === 'connecting' || c === 'live' || c === 'reconnecting'
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export function Feed(props: Props) {
  const { run, conn, pinned } = props
  const title = pinned ? 'Selected step' : streaming(conn) || !run.runId ? 'Live view' : 'Last step'
  return (
    <>
      <section aria-labelledby="now-h" className="grid gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <h2 id="now-h" className="mb-3 text-lg font-bold">{title}</h2>
          <NowPanel {...props} />
        </div>
        <aside aria-labelledby="personas-h" className="min-w-0">
          <h2 id="personas-h" className="mb-3 text-lg font-bold">Personas</h2>
          <Roster run={run} conn={conn} />
        </aside>
      </section>
      <section aria-labelledby="strips-h">
        <h2 id="strips-h" className="mb-3 text-lg font-bold">Steps by persona</h2>
        <Strips {...props} />
      </section>
    </>
  )
}

function NowPanel({ run, conn, history, shown, pinned, onPin, onOpenRun }: Props) {
  if (shown) {
    const live = !pinned && conn === 'live'
    const label = `${personaName(shown.persona)}, step ${shown.step_num}`
    return (
      <article
        id="now"
        key={`${shown.persona}-${shown.step_num}`}
        className={`enter grid items-start gap-4 ${shown.screenshot ? 'md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]' : ''}`}
      >
        {shown.screenshot && (
          <div className="border-2 border-ink">
            <Shot src={shown.screenshot} alt={label} enlarge />
          </div>
        )}
        <div className="flex min-w-0 flex-col gap-3">
          <p className="flex flex-wrap items-baseline gap-x-3 text-sm text-ink-2">
            <span className="font-bold text-ink">{personaName(shown.persona)}</span>
            <span className="num">Step {shown.step_num}</span>
            {live && <span className="font-bold text-accent">Live</span>}
          </p>
          <blockquote className={`caption max-w-[40rem] px-4 py-3 ${shown.screenshot ? 'text-xl' : 'px-5 py-4 text-2xl'}`}>
            <p>“{shown.thought}”</p>
          </blockquote>
          {!shown.screenshot && <p className="text-sm text-muted">No screenshot was taken at this step.</p>}
          <p className="text-sm">
            <span className="text-muted">Action </span>
            <code className="break-words">{shown.action}</code>
          </p>
          {pinned && (
            <button type="button" className="btn btn-line self-start" onClick={() => onPin(null)}>
              {streaming(conn) ? 'Back to live' : 'Back to last step'}
            </button>
          )}
        </div>
      </article>
    )
  }

  if (streaming(conn)) {
    return (
      <div className="grid items-start gap-4 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]" aria-busy="true">
        <div className="skeleton aspect-[16/10]" />
        <div className="flex flex-col gap-3">
          <div className="skeleton h-4 w-1/3" />
          <div className="skeleton h-24" />
          <p className="text-sm text-muted" role="status">
            {run.runId ? 'Waiting for the first step…' : 'Connecting to the test server…'}
          </p>
        </div>
      </div>
    )
  }

  if (run.runId) return <p className="bg-paper-2 p-6 text-muted">This run ended before any steps arrived.</p>

  const recent = [...history].sort((a, b) => b.started_at.localeCompare(a.started_at)).slice(0, 5)
  return (
    <div className="flex flex-col gap-5 bg-paper-2 p-6">
      <p className="max-w-[60ch] text-lg">
        Start a test to watch each persona shop the site and think aloud at every step. Replay the demo run if no
        Gemini key is set up.
      </p>
      {recent.length > 0 && (
        <div>
          <h3 className="mb-2 text-base font-bold">Earlier runs</h3>
          <ul className="divide-y divide-rule border-y border-rule">
            {recent.map((r) => (
              <li key={r.run_id} className="flex flex-wrap items-center justify-between gap-x-4 py-1">
                <span className="min-w-0">
                  <span className="break-all">{r.url}</span>{' '}
                  <span className="text-sm text-muted">
                    {formatDate(r.started_at)}, {r.status}
                  </span>
                </span>
                <button type="button" className="btn-text" onClick={() => onOpenRun(r.run_id)}>
                  Open
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function Roster({ run, conn }: { run: Run; conn: Conn }) {
  const ran = run.personas.length
  const finished = run.personas.filter((id) => run.byPersona[id]?.status === 'completed').length
  return (
    <div className="flex flex-col gap-3">
      <ul className="divide-y divide-rule border-2 border-ink bg-paper">
        {Object.entries(PERSONAS).map(([id, info]) => (
          <li key={id} className="flex flex-col gap-1 p-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="font-bold">{info.name}</span>
              <PersonaState pr={run.runId ? run.byPersona[id] : undefined} started={!!run.runId} conn={conn} />
            </div>
            <p className="text-sm text-muted">{info.trait}</p>
          </li>
        ))}
      </ul>
      {run.complete && (
        <div className="bg-paper-2 p-3" role="status">
          <p className="font-bold">Run complete</p>
          <p className="text-sm">
            {finished} of {ran} personas finished the journey. {plural(run.findings.length, 'finding')}.
          </p>
        </div>
      )}
    </div>
  )
}

function PersonaState({ pr, started, conn }: { pr?: PersonaRun; started: boolean; conn: Conn }) {
  const last = pr?.stepsTaken ?? pr?.steps.at(-1)?.step_num ?? 0
  if (!started) return <span className="text-sm text-muted">Ready</span>
  if (!pr) return <span className="text-sm text-muted">Not in this run</span>
  switch (pr.status) {
    case 'waiting':
      return <span className="text-sm text-muted">{streaming(conn) ? 'Waiting' : 'Did not run'}</span>
    case 'running':
      return streaming(conn) ? (
        <span className="num text-sm font-bold text-accent">Testing now, step {last}</span>
      ) : (
        <span className="num text-sm text-muted">Stopped at step {last}</span>
      )
    case 'completed':
      return (
        <span className="num inline-flex items-center gap-1 text-sm font-bold text-success">
          <Check /> Completed in {plural(last, 'step')}
        </span>
      )
    case 'abandoned':
      return (
        <span className="num inline-flex items-center gap-1 text-sm font-bold text-error">
          <Cross /> Abandoned at step {last}
        </span>
      )
  }
}

function Strips({ run, shown, pinned, onPin }: Props) {
  if (!run.runId) {
    return <p className="text-muted">Each persona’s steps line up here as panels, in order, while the run goes.</p>
  }
  return (
    <div className="flex flex-col gap-6">
      {run.personas.map((id) => (
        <PersonaStrip key={id} id={id} pr={run.byPersona[id]} shown={shown} follow={!pinned} onPin={onPin} />
      ))}
    </div>
  )
}

function PersonaStrip({ id, pr, shown, follow, onPin }: {
  id: string
  pr: PersonaRun
  shown: Step | null
  follow: boolean
  onPin: (ref: StepRef) => void
}) {
  const list = useRef<HTMLOListElement>(null)
  const count = pr.steps.length
  const ended = pr.status === 'completed' || pr.status === 'abandoned'
  const last = pr.stepsTaken ?? pr.steps.at(-1)?.step_num ?? 0

  useEffect(() => {
    const el = list.current
    if (!el || !follow) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollTo({ left: el.scrollWidth, behavior: reduce ? 'auto' : 'smooth' })
  }, [count, ended, follow])

  return (
    <div>
      <h3 className="mb-2 flex flex-wrap items-baseline gap-x-3 text-base font-bold">
        {personaName(id)}
        <span className="num text-sm font-normal text-muted">{count > 0 ? plural(count, 'step') : ''}</span>
      </h3>
      {count === 0 ? (
        <p className="text-sm text-muted">{pr.status === 'waiting' ? 'Waiting for its turn.' : 'Starting…'}</p>
      ) : (
        <ol ref={list} className="strip flex gap-2 overflow-x-auto pb-2" aria-label={`${personaName(id)} steps`}>
          {pr.steps.map((s) => {
            const on = shown?.persona === id && shown.step_num === s.step_num
            return (
              <li key={s.step_num} className="enter flex w-52 shrink-0">
                <button
                  type="button"
                  aria-pressed={on}
                  aria-label={`Step ${s.step_num}: ${s.thought}`}
                  onClick={() => onPin({ persona: id, step_num: s.step_num })}
                  className={`tile flex w-full flex-col border-2 bg-paper text-left ${on ? 'border-accent' : 'border-ink'}`}
                >
                  <Shot src={s.screenshot} alt="" />
                  <span className="line-clamp-4 border-y-2 border-ink bg-caption px-2 py-1.5 text-sm">
                    “{s.thought}”
                  </span>
                  <span className="mt-auto flex min-w-0 gap-2 px-2 py-1.5 text-xs text-muted">
                    <span className="num shrink-0 font-bold text-ink">Step {s.step_num}</span>
                    <code className="truncate">{s.action}</code>
                  </span>
                </button>
              </li>
            )
          })}
          {ended && (
            <li className="enter flex w-40 shrink-0 flex-col justify-center gap-1 bg-paper-2 p-3 text-sm">
              {pr.status === 'completed' ? (
                <>
                  <span className="inline-flex items-center gap-1 font-bold text-success"><Check /> Completed</span>
                  <span className="num text-muted">in {plural(last, 'step')}</span>
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1 font-bold text-error"><Cross /> Abandoned</span>
                  <span className="num text-muted">at step {last}</span>
                </>
              )}
            </li>
          )}
        </ol>
      )}
    </div>
  )
}

function formatDate(s: string) {
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? s : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

const Check = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.25" aria-hidden="true">
    <path d="M3 8.5l3.2 3L13 4.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const Cross = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.25" aria-hidden="true">
    <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
  </svg>
)
