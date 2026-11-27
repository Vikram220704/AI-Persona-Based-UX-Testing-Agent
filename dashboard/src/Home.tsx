import { useEffect, useState } from 'react'
import { Check, Cross, snippet } from './Feed'
import { SeverityTag } from './Findings'
import { Shot } from './Shot'
import { JOURNEYS, PERSONAS, PERSONA_IDS, personaName, plural } from './types'
import type { Finding, Journey, Outcome, RunListItem, Severity, Step } from './types'

interface DemoPersona {
  outcome?: Outcome
  completed?: boolean
  duration_s?: number
  steps: Step[]
  findings?: Finding[]
}

interface Demo {
  meta: { url?: string; started_at?: string; journey?: Journey }
  personas: Record<string, DemoPersona>
}

const DEMO = 'run_mock'
const STEP_MS = 3600
const initials = (id: string) => (PERSONAS[id]?.short ?? id).split(/[\s-]+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()
const pad = (n: number) => String(n).padStart(2, '0')
const worst = (fs: Finding[]): Severity | null =>
  (['critical', 'high', 'medium', 'low'] as Severity[]).find((s) => fs.some((f) => f.severity === s)) ?? null

export function Home({ history, onOpenRun, onReplay, onTestOwn, cast, onCast }: {
  history: RunListItem[]
  onOpenRun: (runId: string) => void
  onReplay: () => void
  onTestOwn: () => void
  cast: string[]
  onCast: (ids: string[]) => void
}) {
  const flip = (id: string) =>
    onCast(cast.includes(id) ? cast.filter((c) => c !== id) : PERSONA_IDS.filter((p) => p === id || cast.includes(p)))
  return (
    <>
      <section aria-labelledby="home-h" className="hero-wash">
        <div className="mx-auto flex max-w-page flex-col gap-6 px-4 pt-14 pb-10 md:px-8 md:pt-20">
          <h1 id="home-h" className="max-w-[18ch] text-[clamp(2.5rem,5.6vw,4.6rem)] leading-[1.02] font-semibold tracking-[-0.03em]">
            Watch AI personas shop your site and say what gets in the way.
          </h1>
          <p className="max-w-[60ch] text-lg text-ink-2">
            A first-time user, a low-vision user and an impatient power user each try to check out, thinking aloud at
            every step. The session below is a real recording on Sauce Demo: press play, drag the playhead, or switch
            persona.
          </p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <button type="button" className="btn btn-primary" onClick={onTestOwn}>
              Test your site
            </button>
            <button type="button" className="btn btn-line" onClick={onReplay}>
              Replay the demo live
            </button>
            <p className="text-sm text-muted">The demo replay needs no API key.</p>
          </div>
          <fieldset className="flex flex-col gap-2 border-t border-rule pt-5">
            <legend className="float-left mb-2 text-sm font-bold">Who tests your site</legend>
            <div className="clear-left flex flex-wrap gap-2">
              {PERSONA_IDS.map((id) => {
                const on = cast.includes(id)
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => flip(id)}
                    className={`flex min-h-11 items-center gap-2.5 rounded-md border px-3 py-1.5 text-left transition-colors duration-[var(--dur-micro)] ${
                      on ? 'border-ink bg-paper' : 'border-rule-strong bg-transparent text-muted hover:bg-paper'
                    }`}
                  >
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border ${on ? 'border-ink bg-ink text-paper' : 'border-rule-strong'}`}
                      aria-hidden="true"
                    >
                      {on && <Tick />}
                    </span>
                    <span className="flex flex-col">
                      <span className="text-sm font-bold">{personaName(id)}</span>
                      <span className="text-xs text-muted">{PERSONAS[id].trait}</span>
                    </span>
                  </button>
                )
              })}
            </div>
            <p className="text-sm text-muted" role="status">
              {cast.length === 0
                ? 'Pick at least one persona to start a test.'
                : `Start test runs ${cast.length === PERSONA_IDS.length ? 'all three personas' : cast.map((id) => PERSONAS[id].short.toLowerCase()).join(' and ')}, one after another.`}
            </p>
          </fieldset>
        </div>
      </section>
      <div className="mx-auto flex w-full min-w-0 max-w-page flex-col gap-20 px-4 pb-20 md:px-8">
        <Session />
        <Runs history={history} onOpenRun={onOpenRun} onReplay={onReplay} />
      </div>
    </>
  )
}

function Session() {
  const [demo, setDemo] = useState<Demo | null>(null)
  const [failed, setFailed] = useState(false)
  const [persona, setPersona] = useState(PERSONA_IDS[0])
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)

  function load() {
    setFailed(false)
    fetch(`/api/runs/${DEMO}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: Demo) => setDemo(d))
      .catch(() => setFailed(true))
  }
  useEffect(load, [])

  const ids = demo ? PERSONA_IDS.filter((id) => demo.personas[id]?.steps.length) : []
  const current = demo?.personas[persona]
  const steps = current?.steps ?? []
  const step = steps[Math.min(index, steps.length - 1)]
  const atEnd = index >= steps.length - 1

  useEffect(() => {
    if (!playing || !steps.length) return
    if (atEnd) {
      setPlaying(false)
      return
    }
    const next = steps[index + 1]?.screenshot
    if (next) new Image().src = next
    const t = setTimeout(() => setIndex((i) => i + 1), STEP_MS)
    return () => clearTimeout(t)
  }, [playing, index, persona, steps.length, atEnd])

  const choose = (id: string) => {
    setPersona(id)
    setIndex(0)
  }
  const seek = (i: number) => {
    setPlaying(false)
    setIndex(Math.max(0, Math.min(steps.length - 1, i)))
  }
  const toggle = () => {
    if (atEnd) setIndex(0)
    setPlaying((p) => !p || atEnd)
  }

  if (failed) {
    return (
      <section aria-label="Demo recording" className="window flex flex-wrap items-center justify-between gap-4 p-6">
        <p>
          <span className="font-bold">The demo recording didn’t load.</span>{' '}
          <span className="text-ink-2">Start the backend on port 8000, then try again.</span>
        </p>
        <button type="button" className="btn btn-line" onClick={load}>
          Try again
        </button>
      </section>
    )
  }

  if (!demo || !step) {
    return (
      <section aria-label="Demo recording" aria-busy="true" className="flex flex-col gap-3">
        <div className="skeleton h-11 w-96 max-w-full rounded-md" />
        <div className="window grid min-h-[30rem] lg:grid-cols-[15rem_minmax(0,1fr)]">
          <div className="hidden bg-paper-2 lg:block" />
          <div className="flex flex-col gap-4 p-6">
            <div className="skeleton h-6 w-1/3 rounded-sm" />
            <div className="skeleton aspect-[16/10] w-3/5 rounded-md" />
          </div>
        </div>
        <p className="text-sm text-muted" role="status">Loading the demo recording…</p>
      </section>
    )
  }

  const findings = current?.findings ?? []
  const here = findings.filter((f) => f.step === step.step_num)
  const flagged = [...new Set(findings.map((f) => f.step))].sort((a, b) => a - b)
  const rank = (n: number) => ['critical', 'high', 'medium', 'low'].indexOf(worst(findings.filter((f) => f.step === n)) ?? 'low')
  const chapters = [...flagged]
    .sort((a, b) => rank(a) - rank(b) || a - b)
    .slice(0, 4)
    .sort((a, b) => a - b)
    .map((n) => ({ n, list: findings.filter((f) => f.step === n) }))
  const pct = steps.length > 1 ? (index / (steps.length - 1)) * 100 : 0
  const at = (n: number) => {
    const i = steps.findIndex((s) => s.step_num === n)
    return steps.length > 1 ? (Math.max(i, 0) / (steps.length - 1)) * 100 : 0
  }
  const journey = demo.meta.journey ? JOURNEYS[demo.meta.journey] : 'full checkout'
  const site = demo.meta.url?.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') ?? 'saucedemo.com'

  return (
    <section aria-labelledby="session-h" className="flex min-w-0 flex-col gap-3">
      <h2 id="session-h" className="visually-hidden">Demo recording</h2>
      <div role="tablist" aria-label="Persona" className="flex flex-wrap gap-x-6">
        {ids.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-selected={id === persona}
            aria-controls="session-window"
            className="session-tab"
            onClick={() => choose(id)}
          >
            {personaName(id)}
            <span className="num font-mono text-xs font-normal text-muted">{plural(demo.personas[id].steps.length, 'step')}</span>
          </button>
        ))}
      </div>

      <div id="session-window" role="tabpanel" aria-labelledby={`tab-${persona}`} className="window grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className="hidden flex-col gap-6 border-r border-rule bg-paper-2 p-3 lg:flex" aria-label="Run">
          <p className="px-1.5 pt-1 font-bold">Persona UX Testing</p>
          <p className="flex items-center gap-2 rounded-md border border-rule bg-paper px-2 py-1.5 text-sm">
            <span className="avatar avatar-ink">SD</span>
            <span className="min-w-0">
              <span className="block font-bold">Sauce Demo</span>
              <span className="block truncate text-xs text-muted">{site}</span>
            </span>
          </p>
          <div className="flex flex-col gap-1">
            <p className="px-1.5 text-xs font-bold text-muted">Personas</p>
            {ids.map((id) => {
              const p = demo.personas[id]
              return (
                <button key={id} type="button" className="side-item" aria-current={id === persona} onClick={() => choose(id)}>
                  <span className="avatar">{initials(id)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{PERSONAS[id]?.short ?? id}</span>
                    <span className="num block font-mono text-xs text-muted">
                      {p.outcome === 'completed' ? `Done in ${p.steps.length}` : `Quit at step ${p.steps.length}`}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
          <dl className="mt-auto flex flex-col gap-1.5 border-t border-rule px-1.5 pt-3 text-xs">
            <Fact term="Journey" value={journey} />
            <Fact term="Findings" value={String(ids.reduce((n, id) => n + (demo.personas[id].findings?.length ?? 0), 0))} />
            {demo.meta.started_at && <Fact term="Recorded" value={shortDate(demo.meta.started_at)} />}
          </dl>
        </aside>

        <div className="flex min-w-0 flex-col">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-rule px-4 py-4 sm:px-5">
            <div className="flex min-w-0 flex-col gap-1">
              <p className="text-xs text-muted">
                Sauce Demo <span aria-hidden="true">›</span> {journey}
              </p>
              <p className="flex flex-wrap items-center gap-2">
                <span className="text-xl font-bold">{personaName(persona)}</span>
                <span className="chip num font-mono">
                  Step {pad(index + 1)} of {pad(steps.length)}
                </span>
                {current?.outcome && <OutcomeChip outcome={current.outcome} />}
              </p>
            </div>
            {here.length > 0 ? (
              <span className="chip chip-warn">
                <Warn /> {plural(here.length, 'finding')} at this step
              </span>
            ) : (
              <span className="chip">No findings at this step</span>
            )}
          </div>

          <div key={`${persona}-${step.step_num}`} className="enter grid grid-cols-[minmax(0,1fr)] items-start gap-5 p-4 sm:p-5 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="overflow-hidden rounded-md border border-rule">
              <Shot src={step.screenshot} alt={`${personaName(persona)}, step ${step.step_num}`} enlarge />
            </div>
            <div className="flex min-w-0 flex-col gap-4">
              <figure className="flex flex-col gap-2 rounded-lg border border-rule bg-paper p-4 shadow-[0_8px_24px_-12px_oklch(20%_0.01_260/0.18)]">
                <figcaption className="flex items-center gap-2 text-sm">
                  <span className="avatar">{initials(persona)}</span>
                  <span className="font-bold">{PERSONAS[persona]?.short ?? persona}</span>
                  <span className="text-muted">thinks</span>
                  <span className="num ml-auto font-mono text-xs text-muted">{pad(step.step_num)}</span>
                </figcaption>
                <blockquote className="text-lg wrap-break-word">
                  {step.thought.trim() ? `“${step.thought}”` : <span className="text-muted">No thought aloud at this step.</span>}
                </blockquote>
              </figure>
              <p className="text-sm">
                <span className="mb-1 block text-xs font-bold text-muted">Action</span>
                <code className="wrap-anywhere">{step.action}</code>
              </p>
              {here.length > 0 && (
                <ul className="flex flex-col divide-y divide-rule border-y border-rule">
                  {here.map((f) => (
                    <li key={f.id} className="flex items-start gap-2 py-2 text-sm">
                      <SeverityTag severity={f.severity} />
                      <span className="wrap-break-word">{f.issue}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-2 flex items-center gap-4">
        <button
          type="button"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-rule-strong bg-paper hover:bg-paper-2"
          aria-label={playing ? 'Pause' : atEnd ? 'Replay from the start' : 'Play'}
          onClick={toggle}
        >
          {playing ? <Pause /> : <Play />}
        </button>
        <span className="num w-6 font-mono text-sm" aria-hidden="true">{pad(index + 1)}</span>
        <div className="relative h-11 flex-1">
          <input
            type="range"
            className="scrub z-10"
            min={0}
            max={steps.length - 1}
            step={1}
            value={index}
            aria-label="Step"
            aria-valuetext={`Step ${index + 1} of ${steps.length}: ${step.action}`}
            onChange={(e) => seek(Number(e.target.value))}
          />
          <span className="absolute inset-x-0 top-1/2 h-px bg-rule-strong" aria-hidden="true" />
          {flagged.map((n) => (
            <span key={n} className="absolute top-1/2 h-2.5 w-px -translate-y-1/2 bg-muted" style={{ left: `${at(n)}%` }} aria-hidden="true" />
          ))}
          <span className="playfill absolute top-1/2 left-0 h-0.5 -translate-y-1/2 bg-accent" style={{ width: `${pct}%` }} aria-hidden="true" />
          <span
            className="playhead absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent"
            style={{ left: `${pct}%` }}
            aria-hidden="true"
          />
        </div>
        <span className="num w-6 font-mono text-sm text-muted" aria-hidden="true">{pad(steps.length)}</span>
      </div>

      {chapters.length > 0 ? (
        <ol className="grid gap-1 sm:grid-cols-2 lg:grid-cols-4" aria-label="Steps with findings">
          {chapters.map(({ n, list }) => {
            const sev = worst(list)
            return (
              <li key={n}>
                <button
                  type="button"
                  className="chapter flex w-full flex-col gap-1 rounded-md p-3 text-left"
                  onClick={() => seek(steps.findIndex((s) => s.step_num === n))}
                >
                  <span className="num font-mono text-xs text-accent-strong">Step {pad(n)}</span>
                  <span className="font-bold">{snippet(list[0].issue, 70)}</span>
                  <span className="text-sm text-muted">
                    {sev && `${sev.charAt(0).toUpperCase()}${sev.slice(1)}`}
                    {list.length > 1 && `, ${plural(list.length, 'finding')}`}
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      ) : (
        <p className="px-3 text-sm text-muted">This persona hit no findings in the demo run.</p>
      )}
    </section>
  )
}

function Runs({ history, onOpenRun, onReplay }: {
  history: RunListItem[]
  onOpenRun: (runId: string) => void
  onReplay: () => void
}) {
  const recent = [...history]
    .filter((r) => r.run_id && r.url)
    .sort((a, b) => (b.started_at ?? '').localeCompare(a.started_at ?? ''))
    .filter((r, i, arr) => r.run_id === DEMO || !arr.some((o, j) => j < i && o.url === r.url && o.started_at === r.started_at))
    .slice(0, 8)
  return (
    <section aria-labelledby="runs-h" id="runs" className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="runs-h" className="text-2xl font-semibold tracking-[-0.02em]">Earlier runs</h2>
        {recent.length > 0 && <p className="num text-sm text-muted">{plural(recent.length, 'run')}</p>}
      </div>
      {recent.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rule p-5">
          <p className="text-ink-2">No runs yet. Start a test on your site, or replay the demo to see one end to end.</p>
          <button type="button" className="btn btn-line" onClick={onReplay}>
            Replay the demo live
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-rule">
          <table className="w-full min-w-[36rem] border-collapse text-left">
            <thead>
              <tr className="border-b border-rule bg-paper-2 text-xs text-muted">
                <th scope="col" className="px-4 py-2.5 font-bold">When</th>
                <th scope="col" className="px-4 py-2.5 font-bold">Site</th>
                <th scope="col" className="px-4 py-2.5 font-bold">Status</th>
                <th scope="col" className="px-4 py-2.5"><span className="visually-hidden">Open</span></th>
              </tr>
            </thead>
            <tbody>
              {recent.map((r) => (
                <tr key={r.run_id} className="border-b border-rule last:border-b-0 hover:bg-paper-2">
                  <td className="num px-4 py-2 font-mono text-sm whitespace-nowrap text-ink-2">
                    {r.started_at ? shortDate(r.started_at) : '—'}
                  </td>
                  <td className="px-4 py-2">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="break-all">{r.url.replace(/^https?:\/\//, '')}</span>
                      {r.run_id === DEMO && <span className="chip">Demo</span>}
                    </span>
                  </td>
                  <td className="px-4 py-2"><StatusChip status={r.status} /></td>
                  <td className="px-4 py-2 text-right">
                    <button type="button" className="btn btn-line btn-sm" onClick={() => onOpenRun(r.run_id)}>
                      Open
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

const Fact = ({ term, value }: { term: string; value: string }) => (
  <div className="flex justify-between gap-2">
    <dt className="text-muted">{term}</dt>
    <dd className="text-right font-bold">{value}</dd>
  </div>
)

function OutcomeChip({ outcome }: { outcome: Outcome }) {
  if (outcome === 'completed') return <span className="chip chip-ok"><Check /> Completed</span>
  const word = { abandoned: 'Abandoned', timeout: 'Timed out', error: 'Errored' }[outcome]
  return <span className="chip chip-warn"><Cross /> {word}</span>
}

function StatusChip({ status }: { status: string | null }) {
  if (status === 'complete') return <span className="chip chip-ok"><Check /> Complete</span>
  if (status === 'running') return <span className="chip chip-live">Running</span>
  if (status === 'error') return <span className="chip chip-warn"><Cross /> Errored</span>
  return <span className="chip">{status ? status.charAt(0).toUpperCase() + status.slice(1) : 'Unknown'}</span>
}

function shortDate(s: string) {
  const d = new Date(s)
  if (Number.isNaN(d.getTime())) return s
  return `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`
}

const Tick = () => (
  <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
    <path d="M3 8.5l3.2 3L13 4.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const Play = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
    <path d="M3.5 2.2v9.6a.6.6 0 0 0 .9.5l7.6-4.8a.6.6 0 0 0 0-1L4.4 1.7a.6.6 0 0 0-.9.5z" fill="currentColor" />
  </svg>
)

const Pause = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
    <rect x="3" y="2" width="2.8" height="10" rx="0.8" fill="currentColor" />
    <rect x="8.2" y="2" width="2.8" height="10" rx="0.8" fill="currentColor" />
  </svg>
)

const Warn = () => (
  <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path d="M8 2.2 14.5 13.5h-13z" strokeLinejoin="round" />
    <path d="M8 6.5v3.2M8 11.6v.1" strokeLinecap="round" />
  </svg>
)
