import { useEffect, useRef, useState } from 'react'
import { Shot } from './Shot'
import { EVIDENCE_WORD, PERSONAS, PERSONA_IDS, VERDICT_WORD, personaName, plural, ruleName } from './types'
import type { Conn, EvidenceGrade, Finding, PersonaRun, PersonaStatus, Run, RunListItem, Step, StepRef } from './types'

interface Props {
  run: Run
  conn: Conn
  shown: Step | null
  pinned: StepRef | null
  onPin: (ref: StepRef | null) => void
}

const stepFindings = (findings: Finding[], persona: string, step: number) =>
  findings.filter((f) => f.persona === persona && f.step === step)

export const streaming = (c: Conn) => c === 'starting' || c === 'connecting' || c === 'live' || c === 'reconnecting'

// The step viewer doubles as the replay gallery: it follows the live step until the visitor navigates.
export function Feed(props: Props) {
  const { run, conn, pinned } = props
  const { shown, onPin } = props
  const title = pinned || !streaming(conn) ? 'Replay' : 'Live view'
  return (
    <section aria-labelledby="now-h" className="grid gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <div className="min-w-0 lg:col-start-1 lg:row-start-1">
        <h2 id="now-h" className="mb-3 text-lg font-bold">{title}</h2>
        {shown ? <Viewer {...props} shown={shown} /> : <Placeholder {...props} />}
      </div>
      {shown && (
        <div className="min-w-0 lg:col-span-2">
          <Filmstrip
            steps={run.byPersona[shown.persona]?.steps ?? []}
            findings={run.findings}
            shown={shown}
            ended={run.byPersona[shown.persona]}
            onPin={onPin}
          />
        </div>
      )}
      <aside aria-labelledby="personas-h" className="min-w-0 lg:col-start-2 lg:row-start-1">
        <h2 id="personas-h" className="mb-3 text-lg font-bold">Personas</h2>
        <Roster run={run} conn={conn} />
      </aside>
    </section>
  )
}

function Viewer({ run, conn, shown, pinned, onPin }: Props & { shown: Step }) {
  const steps = run.byPersona[shown.persona]?.steps ?? []
  const index = steps.findIndex((s) => s.step_num === shown.step_num)
  const following = !pinned && conn === 'live'
  const live = following && run.byPersona[shown.persona]?.status === 'running'
  const starting = following ? run.personas.find((id) => id !== shown.persona && run.byPersona[id]?.status === 'running') : undefined
  const label = `${personaName(shown.persona)}, step ${shown.step_num}`
  const long = shown.thought.length > 220

  const go = (delta: number) => {
    const next = steps[index + delta]
    if (next) onPin({ persona: next.persona, step_num: next.step_num })
  }
  const choose = (id: string) => {
    const first = run.byPersona[id]?.steps[0]
    if (streaming(conn) && run.latest?.persona === id) onPin(null)
    else if (first) onPin({ persona: id, step_num: first.step_num })
  }

  const goRef = useRef(go)
  goRef.current = go
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      if (e.altKey || e.ctrlKey || e.metaKey || document.querySelector('dialog[open]')) return
      const t = e.target as HTMLElement
      if (t.closest('input, select, textarea, [contenteditable="true"]')) return
      e.preventDefault()
      goRef.current(e.key === 'ArrowLeft' ? -1 : 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label="Persona to replay" className="flex flex-wrap gap-2">
        {run.personas.map((id) => {
          const count = run.byPersona[id]?.steps.length ?? 0
          const on = id === shown.persona
          return (
            <button
              key={id}
              type="button"
              aria-pressed={on}
              disabled={count === 0}
              onClick={() => choose(id)}
              className={`seg ${on ? 'seg-on' : ''}`}
            >
              {personaName(id)}
              <span className="num seg-count">
                {count > 0 ? plural(count, 'step') : streaming(conn) ? 'no steps yet' : 'no steps'}
              </span>
            </button>
          )
        })}
      </div>

      {starting && (
        <p className="bg-paper-2 px-3 py-2 text-sm font-bold text-ink-2" role="status">
          Starting the {personaName(starting).toLowerCase()}. Their first step appears here when it arrives.
        </p>
      )}

      <article
        key={`${shown.persona}-${shown.step_num}`}
        aria-live={live ? 'polite' : 'off'}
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
            <span className="num">
              Step {shown.step_num} of {steps.length}
            </span>
            {live && <span className="font-bold text-accent">Live</span>}
            {live && <Since key={`${shown.persona}-${shown.step_num}`} />}
          </p>
          <div className="flex max-w-[40rem] flex-col">
            {shown.thought.trim() ? (
              <blockquote
                className={`caption wrap-break-word ${
                  !shown.screenshot ? 'px-5 py-4 text-2xl' : long ? 'px-4 py-3 text-lg' : 'px-4 py-3 text-xl'
                }`}
              >
                <p>“{shown.thought}”</p>
              </blockquote>
            ) : (
              <p className="bg-paper-2 px-4 py-3 text-muted">The persona did not think aloud at this step.</p>
            )}
            <ReviewerSubtitle run={run} findings={stepFindings(run.findings, shown.persona, shown.step_num)} />
          </div>
          {!shown.screenshot && <p className="text-sm text-muted">No screenshot was taken at this step.</p>}
          <p className="text-sm">
            <span className="text-muted">Action </span>
            <code className="wrap-anywhere">{shown.action}</code>
          </p>
        </div>
      </article>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-line" disabled={index <= 0} onClick={() => go(-1)}>
          Previous
        </button>
        <button type="button" className="btn btn-line" disabled={index >= steps.length - 1} onClick={() => go(1)}>
          Next
        </button>
        {pinned && streaming(conn) && (
          <button type="button" className="btn-text" onClick={() => onPin(null)}>
            Back to live
          </button>
        )}
        <p className="ml-auto hidden text-sm text-muted md:block">
          <kbd>Left</kbd> and <kbd>Right</kbd> arrow keys step through
        </p>
      </div>
    </div>
  )
}

// The AI design reviewer's verdict, set under the persona's thought like a film subtitle.
function ReviewerSubtitle({ run, findings }: { run: Run; findings: Finding[] }) {
  if (findings.length === 0) return null
  if (!run.aiReviews) {
    if (run.complete) return null
    return (
      <p className="subtitle subtitle-muted px-4 py-2 text-sm">
        {findings.length === 1 ? 'A finding came from this step.' : `${plural(findings.length, 'finding')} came from this step.`}{' '}
        The AI design reviewer checks it once every persona has finished.
      </p>
    )
  }
  const reviewed = findings.flatMap((f) => (run.aiReviews?.[f.id] ? [run.aiReviews[f.id]] : []))
  if (reviewed.length === 0) return null
  return (
    <div className="subtitle divide-y divide-bar-rule" aria-label="AI design reviewer">
      {reviewed.map((r) => (
        <div key={r.finding_id} className="flex flex-col gap-1 px-4 py-3">
          <p className="flex flex-wrap items-center gap-2 text-sm font-bold">
            <span>AI design reviewer: {VERDICT_WORD[r.verdict].toLowerCase()}</span>
            {r.evidence_grade && (
              <span className={`rounded-sm px-1.5 text-xs ${r.evidence_grade === 'measured' ? 'bg-success text-paper' : r.evidence_grade === 'observed' ? 'bg-medium text-ink' : 'bg-paper-3 text-ink-2'}`}>
                {EVIDENCE_WORD[r.evidence_grade]}
              </span>
            )}
          </p>
          <p className="wrap-break-word">{r.note}</p>
          <p className="subtitle-muted text-sm wrap-break-word">Fix: {r.fix}</p>
          <p className="subtitle-muted text-sm">Rule: {ruleName(r.rule)}</p>
        </div>
      ))}
    </div>
  )
}

function Filmstrip({ steps, findings, shown, ended, onPin }: {
  steps: Step[]
  findings: Finding[]
  shown: Step
  ended?: PersonaRun
  onPin: (ref: StepRef) => void
}) {
  const list = useRef<HTMLOListElement>(null)
  const done = ended && ended.status !== 'running' && ended.status !== 'waiting'

  useEffect(() => {
    const el = list.current
    const item = el?.querySelector<HTMLElement>('[aria-current="step"]')
    if (!el || !item) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollTo({ left: item.offsetLeft - (el.clientWidth - item.clientWidth) / 2, behavior: reduce ? 'auto' : 'smooth' })
  }, [shown.persona, shown.step_num, steps.length])

  return (
    <ol ref={list} className="strip relative flex gap-2 overflow-x-auto pb-2" aria-label={`${personaName(shown.persona)} steps`}>
      {steps.map((s) => {
        const on = s.step_num === shown.step_num
        const found = stepFindings(findings, s.persona, s.step_num).length
        return (
          <li key={s.step_num} className="enter flex w-44 shrink-0">
            <button
              type="button"
              aria-current={on ? 'step' : undefined}
              aria-label={`Step ${s.step_num}: ${s.action}`}
              title={s.thought.trim() || undefined}
              onClick={() => onPin({ persona: s.persona, step_num: s.step_num })}
              className={`tile flex w-full flex-col border-2 bg-paper text-left ${on ? 'border-accent' : 'border-ink'}`}
            >
              <Shot src={s.screenshot} alt="" />
              <span className="flex-1 border-y-2 border-ink bg-caption px-2 py-1.5 text-sm wrap-anywhere">
                {s.thought.trim() ? `“${snippet(s.thought)}”` : <span className="text-muted">No thought aloud</span>}
              </span>
              <span className="num px-2 py-1.5 text-xs font-bold">
                Step {s.step_num}
                {found > 0 && <span className="font-normal">, {plural(found, 'finding')}</span>}
              </span>
            </button>
          </li>
        )
      })}
      {done && ended && (
        <li className="enter flex w-36 shrink-0 flex-col justify-center gap-1 bg-paper-2 p-3 text-sm">
          <Outcome status={ended.status} />
          <span className="num text-muted">
            {ended.status === 'completed' ? 'in ' : 'at step '}
            {ended.status === 'completed' ? plural(ended.stepsTaken ?? steps.length, 'step') : (ended.stepsTaken ?? steps.length)}
          </span>
        </li>
      )}
    </ol>
  )
}

// Steps on the free tier can be 10 to 30 seconds apart; a ticking count shows the run has not stalled.
function Since() {
  const [start] = useState(Date.now)
  const [now, setNow] = useState(start)
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  const s = Math.floor((now - start) / 1000)
  return s < 5 ? null : <span className="num text-muted">{s}s since this step, next one on its way</span>
}

function Placeholder({ run, conn }: Props) {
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

  return <p className="bg-paper-2 p-6 text-muted">This run ended before any steps arrived.</p>
}

export function Idle({ history, onOpenRun, onReplay }: {
  history: RunListItem[]
  onOpenRun: (runId: string) => void
  onReplay: () => void
}) {
  const recent = [...history]
    .filter((r) => r.run_id && r.url)
    .sort((a, b) => (b.started_at ?? '').localeCompare(a.started_at ?? ''))
    .filter((r, i, arr) => r.run_id === 'run_mock' || !arr.some((o, j) => j < i && o.url === r.url && o.started_at === r.started_at))
    .slice(0, 5)
  return (
    <section aria-labelledby="start-h" className="flex flex-col gap-8">
      <div className="flex flex-col gap-4 border-2 border-ink bg-paper p-6 md:p-8">
        <h2 id="start-h" className="text-2xl font-bold">Test any site with three AI personas</h2>
        <p className="max-w-[60ch] text-lg">
          A first-time user, a low-vision user, and an impatient power user each navigate your site and think aloud.
          An AI reviewer grades every friction point. You accept or reject each finding.
        </p>
        <div className="mt-2 grid gap-4 sm:grid-cols-3">
          <div className="flex flex-col gap-1 border-l-2 border-accent pl-3">
            <span className="text-sm font-bold text-ink-2">Step 1</span>
            <span>Enter a URL and start</span>
          </div>
          <div className="flex flex-col gap-1 border-l-2 border-accent pl-3">
            <span className="text-sm font-bold text-ink-2">Step 2</span>
            <span>Watch personas navigate live</span>
          </div>
          <div className="flex flex-col gap-1 border-l-2 border-accent pl-3">
            <span className="text-sm font-bold text-ink-2">Step 3</span>
            <span>Review prioritized findings</span>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" className="btn btn-primary" onClick={onReplay}>
            Replay demo run
          </button>
          <p className="max-w-[52ch] text-sm text-muted">
            See all three personas on Sauce Demo, replayed at live pace. No API key needed.
          </p>
        </div>
      </div>
      {recent.length > 0 && (
        <div>
          <h3 className="mb-2 text-base font-bold">Earlier runs</h3>
          <ul className="divide-y divide-rule border-y border-rule">
            {recent.map((r) => (
              <li key={r.run_id} className="flex flex-wrap items-center justify-between gap-x-4 py-1">
                <span className="min-w-0">
                  {r.run_id === 'run_mock' && (
                    <span className="mr-1.5 inline-block rounded-sm bg-ink px-1.5 text-xs font-bold text-paper">Demo</span>
                  )}
                  <span className="break-all">{r.url}</span>{' '}
                  <span className="text-sm text-muted">
                    {[r.started_at && formatDate(r.started_at), r.status].filter(Boolean).join(' · ')}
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
    </section>
  )
}

function Roster({ run, conn }: { run: Run; conn: Conn }) {
  const ran = run.personas.length
  const finished = run.personas.filter((id) => run.byPersona[id]?.status === 'completed').length
  return (
    <div className="flex flex-col gap-3">
      <ul className="divide-y divide-rule border-2 border-ink bg-paper">
        {(run.personas.length ? run.personas.filter((id) => PERSONAS[id]) : PERSONA_IDS).map((id) => (
          <li key={id} className="flex flex-col gap-1 p-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="font-bold">{PERSONAS[id].name}</span>
              <PersonaState pr={run.runId ? run.byPersona[id] : undefined} started={!!run.runId} conn={conn} />
            </div>
            <p className="text-sm text-muted">
              {PERSONAS[id].trait}
              {PERSONAS[id].patience != null && (
                <span className="ml-1 text-ink-2">(abandons after {PERSONAS[id].patience} redundant steps)</span>
              )}
            </p>
          </li>
        ))}
      </ul>
      {run.complete && (
        <div className="bg-paper-2 p-3" role="status">
          <p className="font-bold">Run complete</p>
          <p className="text-sm">
            {finished} of {ran} personas finished the journey. {plural(run.findings.length, 'finding')}.
          </p>
          {finished < ran && (
            <p className="mt-1 text-sm text-muted">
              Personas that didn't finish reveal the hardest friction points — where real users would leave.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

function PersonaState({ pr, started, conn }: { pr?: PersonaRun; started: boolean; conn: Conn }) {
  const last = pr?.stepsTaken ?? pr?.steps.at(-1)?.step_num ?? 0
  if (!started) return <span className="text-sm text-muted">Ready</span>
  if (!pr) return <span className="text-sm text-muted">Not in this run</span>
  if (pr.status === 'waiting') return <span className="text-sm text-muted">{streaming(conn) ? 'Waiting' : 'Did not run'}</span>
  if (pr.status === 'running') {
    return streaming(conn) ? (
      <span className="num text-sm font-bold text-accent">{last > 0 ? `Testing now, step ${last}` : 'Starting…'}</span>
    ) : (
      <span className="num text-sm text-muted">Stopped at step {last}</span>
    )
  }
  return (
    <span className="num inline-flex flex-wrap items-center gap-x-1 text-sm">
      <Outcome status={pr.status} />
      <span className="font-bold">{pr.status === 'completed' ? `in ${plural(last, 'step')}` : `at step ${last}`}</span>
    </span>
  )
}

const OUTCOME_WORD: Record<string, string> = {
  completed: 'Completed', abandoned: 'Abandoned', timeout: 'Timed out', error: 'Errored',
}

const OUTCOME_EXPLAIN: Record<string, string> = {
  completed: 'Finished the full journey.',
  abandoned: 'Gave up due to too much friction — this is itself a UX finding.',
  timeout: 'Hit the step/time limit before finishing — the journey may have too many steps.',
  error: 'The persona hit a technical error during the test.',
}

export function Outcome({ status }: { status: PersonaStatus }) {
  const ok = status === 'completed'
  return (
    <span className={`inline-flex items-center gap-1 font-bold ${ok ? 'text-success' : 'text-error'}`} title={OUTCOME_EXPLAIN[status] ?? ''}>
      {ok ? <Check /> : <Cross />} {OUTCOME_WORD[status] ?? status}
    </span>
  )
}

export function snippet(s: string, max = 80) {
  if (s.length <= max) return s
  const cut = s.lastIndexOf(' ', max)
  return `${s.slice(0, cut > max / 2 ? cut : max).trimEnd()}…`
}

function formatDate(s: string) {
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? s : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

export const Check = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.25" aria-hidden="true">
    <path d="M3 8.5l3.2 3L13 4.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

export const Cross = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.25" aria-hidden="true">
    <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
  </svg>
)
