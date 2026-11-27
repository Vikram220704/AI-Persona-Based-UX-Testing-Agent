import { Outcome, snippet } from './Feed'
import { PersonaTags, SeverityTag } from './Findings'
import { SEVERITIES, personaName, personaShort, plural } from './types'
import type { Finding, Run } from './types'

export function ReportView({ run, running, onShowFindings }: {
  run: Run
  running: boolean
  onShowFindings: (ids: string[], issue: string) => void
}) {
  const report = run.report
  if (!report) {
    if (!run.runId || !running) return null
    const writing = run.personas.length > 0 && run.personas.every((id) => {
      const s = run.byPersona[id]?.status
      return s && s !== 'waiting' && s !== 'running'
    })
    return (
      <section aria-labelledby="report-h">
        <h2 id="report-h" className="mb-3 text-lg font-bold">Report</h2>
        <p className={`bg-paper-2 p-6 ${writing ? 'font-bold text-ink-2' : 'text-muted'}`} role="status" aria-busy={writing}>
          {writing
            ? 'Every persona has finished. Comparing their sessions and writing the cross-persona report…'
            : 'The cross-persona report appears here once every persona has finished.'}
        </p>
      </section>
    )
  }

  const ids = run.personas.filter((id) => report.personas[id])
  const most = Math.max(1, ...ids.map((id) => report.personas[id].steps_taken))
  const total = run.personas.length || ids.length
  const known = new Set(run.findings.map((f) => f.id))
  const consensus = [...report.consensus].sort((a, b) => b.personas.length - a.personas.length)

  return (
    <section aria-labelledby="report-h" className="enter flex flex-col gap-8">
      <h2 id="report-h" className="-mb-5 text-lg font-bold">Report</h2>

      {consensus.length > 0 && (
        <div>
          <h3 className="mb-3 text-base font-bold">Shared problems</h3>
          <ul className="divide-y-2 divide-ink border-2 border-ink bg-paper">
            {consensus.map((c, i) => {
              const linked = c.finding_ids.filter((id) => known.has(id))
              return (
                <li key={i} className="grid gap-x-6 gap-y-3 p-4 md:grid-cols-[9rem_minmax(0,1fr)] md:items-start">
                  <p className="flex items-baseline gap-2 md:flex-col md:gap-0">
                    <span className="num text-2xl font-bold" aria-hidden="true">
                      {c.personas.length}/{total}
                    </span>
                    <span className="visually-hidden">{c.personas.length} of {total}</span>
                    <span className="text-sm font-bold">personas struggled with this</span>
                  </p>
                  <div className="flex min-w-0 flex-col items-start gap-3">
                    <p className={`max-w-[60ch] wrap-break-word ${c.issue.length > 160 ? 'text-lg' : 'text-xl'}`}>{c.issue}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <SeverityTag severity={c.severity} />
                      <PersonaTags ids={c.personas} />
                    </div>
                    {linked.length > 0 && (
                      <button type="button" className="btn btn-line" onClick={() => onShowFindings(linked, c.issue)}>
                        Show {linked.length === 1 ? 'the finding' : `the ${plural(linked.length, 'finding')}`}
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      <div className="grid gap-x-8 gap-y-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="flex min-w-0 flex-col gap-3">
          <h3 className="text-base font-bold">What happened</h3>
          {(report.narrative || 'The report came back without a narrative.').split(/\n{2,}/).map((para, i) => (
            <p key={i} className="max-w-[52ch] text-lg wrap-break-word">{para}</p>
          ))}
          {consensus.length === 0 && (
            <p className="text-muted">No problem was hit by more than one persona.</p>
          )}
        </div>

        <div className="min-w-0">
          <h3 className="mb-2 text-base font-bold">How each persona did</h3>
          <ul className="divide-y divide-rule border-2 border-ink bg-paper">
            {ids.map((id) => {
              const p = report.personas[id]
              const pct = (p.steps_taken / most) * 100
              return (
                <li key={id} className="grid gap-x-6 gap-y-2 p-3 md:grid-cols-[12rem_minmax(0,1fr)]">
                  <div className="flex flex-col gap-1">
                    <span className="font-bold">{personaName(id)}</span>
                    <span className="text-sm"><Outcome status={p.outcome} /></span>
                  </div>
                  <div className="flex min-w-0 flex-col gap-2">
                    <div className="flex items-center gap-3">
                      <div className="h-2.5 flex-1 bg-paper-3" aria-hidden="true">
                        <div
                          className={`h-full ${p.outcome === 'completed' ? 'bg-ink' : 'bg-error'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="num w-28 shrink-0 text-right text-sm font-bold">
                        {p.outcome === 'completed' ? plural(p.steps_taken, 'step') : `at step ${p.steps_taken}`}
                      </span>
                    </div>
                    {p.quote && <p className="bg-caption px-3 py-2 text-sm wrap-break-word">“{snippet(p.quote, 320)}”</p>}
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      </div>

      <JourneyHeatmap run={run} />
    </section>
  )
}

const HEAT_STYLE = [
  'bg-[oklch(95%_0.005_240)]',
  'bg-[oklch(88%_0.06_90)]',
  'bg-[oklch(74%_0.14_60)]',
  'bg-[oklch(55%_0.19_30)]',
]
const HEAT_LABEL = ['No issues', 'Low friction', 'Moderate friction', 'High friction']

const SEV_LABEL: Record<string, string> = { critical: 'critical', high: 'high', medium: 'medium', low: 'low' }

interface StepInfo { count: number; details: string[] }

const MAX_COLS = 15

interface Bucket { from: number; to: number }

function bucketize(maxStep: number): Bucket[] {
  if (maxStep <= MAX_COLS) return Array.from({ length: maxStep }, (_, i) => ({ from: i + 1, to: i + 1 }))
  const size = Math.ceil(maxStep / MAX_COLS)
  const buckets: Bucket[] = []
  for (let i = 1; i <= maxStep; i += size) buckets.push({ from: i, to: Math.min(i + size - 1, maxStep) })
  return buckets
}

function JourneyHeatmap({ run }: { run: Run }) {
  const report = run.report
  if (!report) return null
  const ids = run.personas.filter((id) => report.personas[id])
  if (ids.length === 0) return null

  const maxStep = Math.max(1, ...ids.map((id) => report.personas[id].steps_taken))
  const buckets = bucketize(maxStep)

  const frictionAt: Record<string, Record<number, StepInfo>> = {}
  for (const id of ids) frictionAt[id] = {}
  for (const f of run.findings) {
    const who = f.personas?.length ? f.personas : [f.persona]
    for (const p of who) {
      if (!frictionAt[p]) continue
      if (!frictionAt[p][f.step]) frictionAt[p][f.step] = { count: 0, details: [] }
      frictionAt[p][f.step].count++
      frictionAt[p][f.step].details.push(`${SEV_LABEL[f.severity] ?? f.severity}: ${f.issue.length > 60 ? f.issue.slice(0, 57) + '…' : f.issue}`)
    }
  }

  const bucketInfo = (id: string, b: Bucket): StepInfo => {
    const merged: StepInfo = { count: 0, details: [] }
    for (let s = b.from; s <= b.to; s++) {
      const info = frictionAt[id][s]
      if (info) { merged.count += info.count; merged.details.push(...info.details) }
    }
    return merged
  }

  const maxCount = Math.max(1, ...ids.flatMap((id) => buckets.map((b) => bucketInfo(id, b).count)))

  const abandonStep: Record<string, number> = {}
  for (const id of ids) {
    const p = report.personas[id]
    if (p.outcome !== 'completed') abandonStep[id] = p.steps_taken
  }

  return (
    <div>
      <h3 className="mb-2 text-base font-bold">Journey friction heatmap</h3>
      <div className="mb-3 flex flex-wrap items-center gap-4">
        <p className="text-sm text-muted">
          {buckets[0].from === buckets[0].to
            ? 'Each cell is one step.'
            : `Steps grouped into ranges of ${buckets[0].to - buckets[0].from + 1}.`}{' '}
          Color intensity shows how many issues were found.
        </p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" aria-label="Legend">
          {HEAT_STYLE.map((cls, i) => (
            <span key={i} className="flex items-center gap-1">
              <span className={`inline-block h-4 w-4 border border-rule ${cls}`} />
              <span className="text-muted">{HEAT_LABEL[i]}</span>
            </span>
          ))}
          <span className="flex items-center gap-1">
            <span className="inline-block h-4 w-4 border border-rule ring-2 ring-inset ring-error bg-paper" />
            <span className="text-muted">Abandoned / timed out</span>
          </span>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="border-collapse text-sm">
          <thead>
            <tr>
              <th className="px-2 py-1 text-left font-bold">Persona</th>
              {buckets.map((b) => (
                <th key={b.from} className="num w-10 px-1 py-1 text-center font-normal text-ink-2">
                  {b.from === b.to ? b.from : `${b.from}–${b.to}`}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ids.map((id) => (
              <tr key={id}>
                <td className="whitespace-nowrap px-2 py-1 font-bold">{personaShort(id)}</td>
                {buckets.map((b) => {
                  const info = bucketInfo(id, b)
                  const count = info.count
                  const level = count === 0 ? 0 : Math.min(3, Math.ceil((count / maxCount) * 3))
                  const stepsReached = report.personas[id].steps_taken
                  const past = b.from > stepsReached
                  const hasAbandon = abandonStep[id] !== undefined && abandonStep[id] >= b.from && abandonStep[id] <= b.to
                  const tip = past
                    ? 'Not reached'
                    : hasAbandon
                      ? `${report.personas[id].outcome === 'timeout' ? 'Timed out' : 'Abandoned'} here${count ? ` — ${plural(count, 'finding')}` : ''}`
                      : count
                        ? `${plural(count, 'finding')}:\n${info.details.join('\n')}`
                        : 'No issues'
                  return (
                    <td
                      key={b.from}
                      className={`w-10 h-7 ${past ? 'bg-paper' : HEAT_STYLE[level]} ${hasAbandon ? 'ring-2 ring-inset ring-error' : ''}`}
                      title={tip}
                    />
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
