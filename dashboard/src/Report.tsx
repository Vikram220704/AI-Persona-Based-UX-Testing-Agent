import { Outcome, snippet } from './Feed'
import { PersonaTags, SeverityTag } from './Findings'
import { personaName, plural } from './types'
import type { Run } from './types'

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
    </section>
  )
}
