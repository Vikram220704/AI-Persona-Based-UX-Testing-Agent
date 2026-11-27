import { useEffect, useState } from 'react'
import { Check, Cross } from './Feed'
import { PERSONAS, PERSONA_IDS, personaName, plural } from './types'
import type { PersonaProfile, RunListItem } from './types'

const DEMO = 'run_mock'
const initials = (id: string) => (PERSONAS[id]?.short ?? id).split(/[\s-]+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()
const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`)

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
        <div className="mx-auto flex max-w-page flex-col gap-6 px-4 pt-14 pb-12 md:px-8 md:pt-20">
          <h1 id="home-h" className="max-w-[18ch] text-[clamp(2.5rem,5.6vw,4.6rem)] leading-[1.02] font-semibold tracking-[-0.03em]">
            Watch AI personas shop your site and say what gets in the way.
          </h1>
          <p className="max-w-[60ch] text-lg text-ink-2">
            Each persona tries to check out on your site, thinking aloud at every step, and reports what slowed it
            down. Choose who tests below, or replay a recorded run on Sauce Demo to watch one end to end.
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
        </div>
      </section>
      <div className="mx-auto flex w-full min-w-0 max-w-page flex-col gap-20 px-4 pt-12 pb-20 md:px-8">
        <Library cast={cast} onFlip={flip} />
        <Runs history={history} onOpenRun={onOpenRun} onReplay={onReplay} />
      </div>
    </>
  )
}

function Library({ cast, onFlip }: { cast: string[]; onFlip: (id: string) => void }) {
  const [library, setLibrary] = useState<PersonaProfile[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    fetch('/api/personas')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(setLibrary, () => setFailed(true))
  }, [])
  return (
    <section aria-labelledby="library-h" id="library" className="flex min-w-0 scroll-mt-6 flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="library-h" className="text-2xl font-semibold tracking-[-0.02em]">Persona library</h2>
        <p className="max-w-[65ch] text-ink-2">
          Each persona is a goal, the abilities it shops with and the rules it follows. The agent reads these word for
          word, so they decide when a persona slows down, complains or gives up.
        </p>
        <p className="text-sm font-bold" role="status">
          {cast.length === 0
            ? 'Include at least one persona to start a test.'
            : `Start test runs ${list(cast.map((id) => PERSONAS[id]?.short.toLowerCase() ?? id))}, one after another${
                cast.length > 3 ? ', so expect a longer run' : ''
              }.`}
        </p>
      </div>
      {failed ? (
        <p className="rounded-lg border border-rule p-5 text-ink-2">
          The persona library could not load. Restart the backend so it serves /api/personas, then reload this page.
        </p>
      ) : !library ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-busy="true">
          {[0, 1, 2].map((i) => <div key={i} className="h-72 animate-pulse rounded-lg bg-paper-2" />)}
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {library.map((p) => {
            const on = cast.includes(p.id)
            return (
              <li key={p.id} className="flex min-w-0 flex-col gap-4 rounded-lg border border-rule bg-paper p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="avatar avatar-ink" aria-hidden="true">{initials(p.id)}</span>
                    <h3 className="font-bold">{PERSONAS[p.id] ? personaName(p.id) : p.name}</h3>
                  </div>
                  <button
                    type="button"
                    className={`btn btn-sm shrink-0 ${on ? 'btn-primary' : 'btn-line'}`}
                    onClick={() => onFlip(p.id)}
                  >
                    {on ? <><Tick /> Included</> : 'Include in test'}
                  </button>
                </div>
                <dl className="flex flex-col gap-3 text-sm">
                  <div className="flex flex-col gap-1">
                    <dt className="text-xs font-bold text-muted">Goal</dt>
                    <dd>{p.goal}</dd>
                  </div>
                  <div className="flex flex-col gap-1">
                    <dt className="text-xs font-bold text-muted">Abilities</dt>
                    <dd className="text-ink-2">{p.traits}</dd>
                  </div>
                  <div className="flex flex-col gap-1">
                    <dt className="text-xs font-bold text-muted">Behaviours</dt>
                    <dd>
                      <ul className="flex list-disc flex-col gap-1 pl-4 text-ink-2 marker:text-muted">
                        {p.rules.map((r) => <li key={r}>{r}</li>)}
                      </ul>
                    </dd>
                  </div>
                </dl>
              </li>
            )
          })}
        </ul>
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
