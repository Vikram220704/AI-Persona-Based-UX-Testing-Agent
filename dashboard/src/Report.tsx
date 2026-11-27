import { Outcome } from './Feed'
import { PersonaTags, SeverityTag } from './Findings'
import { personaName, plural } from './types'
import type { Run } from './types'

export function ReportView({ run, running }: { run: Run; running: boolean }) {
  const report = run.report
  if (!report) {
    if (!run.runId || !running) return null
    return (
      <section aria-labelledby="report-h">
        <h2 id="report-h" className="mb-3 text-lg font-bold">Report</h2>
        <p className="bg-paper-2 p-6 text-muted">
          The cross-persona report appears here once every persona has finished.
        </p>
      </section>
    )
  }

  const ids = run.personas.filter((id) => report.personas[id])
  const most = Math.max(1, ...ids.map((id) => report.personas[id].steps_taken))
  const total = run.personas.length

  return (
    <section aria-labelledby="report-h" className="enter">
      <h2 id="report-h" className="mb-3 text-lg font-bold">Report</h2>
      <div className="grid gap-x-8 gap-y-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <div className="flex flex-col gap-3">
            {report.narrative.split(/\n{2,}/).map((para, i) => (
              <p key={i} className="max-w-[52ch] text-lg">{para}</p>
            ))}
          </div>

          <div>
            <h3 className="mb-2 text-base font-bold">How each persona did</h3>
            <ul className="divide-y divide-rule border-2 border-ink bg-paper">
              {ids.map((id) => {
                const p = report.personas[id]
                const pct = (p.steps_taken / most) * 100
                return (
                  <li key={id} className="grid gap-x-6 gap-y-2 p-3 md:grid-cols-[13rem_minmax(0,1fr)]">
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
                      {p.quote && <p className="bg-caption px-3 py-2 text-sm">“{p.quote}”</p>}
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        </div>

        <div className="min-w-0">
          <h3 className="mb-2 text-base font-bold">Shared problems</h3>
          {report.consensus.length === 0 ? (
            <p className="bg-paper-2 p-4 text-muted">No problem was hit by more than one persona.</p>
          ) : (
            <ul className="divide-y divide-rule border-y-2 border-ink">
              {[...report.consensus]
                .sort((a, b) => b.personas.length - a.personas.length)
                .map((c, i) => (
                  <li key={i} className="flex flex-col gap-2 py-3">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <SeverityTag severity={c.severity} />
                      <span className="num text-sm font-bold">
                        {c.personas.length} of {total} personas struggled with this
                      </span>
                    </div>
                    <p>{c.issue}</p>
                    <PersonaTags ids={c.personas} />
                  </li>
                ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  )
}
