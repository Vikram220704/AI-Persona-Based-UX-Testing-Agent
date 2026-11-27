import { useState } from 'react'
import { SeverityTag } from './Findings'
import { BASELINE, findingPersonas, personaName, personaShort, plural } from './types'
import type { Run } from './types'

const OUTCOME: Record<string, string> = { completed: 'Completed', abandoned: 'Gave up', timeout: 'Ran out of time', error: 'Error' }
const SHOWN = 8

export function BaselineVsPersonas({ run }: { run: Run }) {
  const [all, setAll] = useState(false)
  const base = run.byPersona[BASELINE]
  const personas = run.personas.filter((p) => p !== BASELINE)

  if (!base) {
    return (
      <section aria-labelledby="baseline-h" id="baseline" className="flex flex-col gap-2">
        <h2 id="baseline-h" className="text-lg font-bold">Baseline vs personas</h2>
        <p className="rounded-lg border border-rule p-5 text-ink-2">
          This run had no Baseline tester. Include it in the next test to see what a plain scripted checkout catches
          next to the personas.
        </p>
      </section>
    )
  }

  const byBaseline = new Set(run.findings.filter((f) => findingPersonas(f).includes(BASELINE)).map((f) => f.id))
  // A persona finding the report grouped with a baseline finding is the same problem, so the baseline caught it too.
  for (const c of run.report?.consensus ?? []) {
    if (c.finding_ids.some((id) => byBaseline.has(id))) c.finding_ids.forEach((id) => byBaseline.add(id))
  }
  const missed = run.findings.filter((f) => !byBaseline.has(f.id))
  const passed = base.status === 'completed'
  const steps = base.stepsTaken ?? base.steps.length
  const categories = Object.entries(
    missed.reduce<Record<string, number>>((n, f) => ({ ...n, [f.category]: (n[f.category] ?? 0) + 1 }), {}),
  ).sort((a, b) => b[1] - a[1])

  return (
    <section aria-labelledby="baseline-h" id="baseline" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="baseline-h" className="text-lg font-bold">Baseline vs personas</h2>
        <p className="max-w-[70ch] text-sm text-ink-2">
          The Baseline tester does the same checkout the way a scripted functional test does and reports only what
          breaks. Everything the personas found beyond that is what a normal test run would miss.
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className={`flex flex-col gap-1 rounded-lg border-2 p-4 ${passed ? 'border-success' : 'border-error'}`}>
          <p className="text-xs font-bold text-muted">Baseline tester</p>
          <p className="text-2xl font-bold">{passed ? 'Passed' : OUTCOME[base.status] ?? base.status}</p>
          <p className="text-sm text-ink-2">
            {plural(steps, 'step')}, {byBaseline.size === 0 ? 'no issues reported' : `${plural(byBaseline.size, 'issue')} reported`}
          </p>
        </div>
        <div className="flex flex-col gap-1 rounded-lg border-2 border-ink p-4">
          <p className="text-xs font-bold text-muted">Personas, same journey</p>
          <p className="num text-2xl font-bold">{plural(missed.length, 'issue')} the baseline missed</p>
          <p className="flex flex-wrap gap-2 text-sm text-ink-2">
            {categories.map(([c, n]) => <span key={c} className="chip">{n} {c}</span>)}
          </p>
        </div>
      </div>

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {personas.map((p) => {
          const pr = run.byPersona[p]
          const found = missed.filter((f) => findingPersonas(f).includes(p)).length
          return (
            <li key={p} className="flex flex-col gap-1 rounded-lg border border-rule bg-paper p-4">
              <p className="text-xs font-bold text-muted">{personaName(p)}</p>
              <p className="text-sm">
                <span className="font-bold">{OUTCOME[pr?.status ?? ''] ?? '—'}</span>, {plural(pr?.stepsTaken ?? pr?.steps.length ?? 0, 'step')}
              </p>
              <p className="text-sm text-ink-2">{plural(found, 'issue')} the baseline missed</p>
            </li>
          )
        })}
      </ul>

      {missed.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="font-bold">Found only by the personas</h3>
          <ul className="flex flex-col gap-2">
            {(all ? missed : missed.slice(0, SHOWN)).map((f) => (
              <li key={f.id} className="flex flex-wrap items-start gap-2 rounded-lg border border-rule bg-paper-2 p-3 text-sm">
                <SeverityTag severity={f.severity} />
                <span className="min-w-0 flex-1 wrap-break-word">{f.issue}</span>
                <span className="text-xs text-muted">{findingPersonas(f).map(personaShort).join(', ')}, step {f.step}</span>
              </li>
            ))}
          </ul>
          {missed.length > SHOWN && (
            <button type="button" className="btn-text self-start" onClick={() => setAll(!all)}>
              {all ? 'Show fewer' : `Show all ${missed.length}`}
            </button>
          )}
        </div>
      )}
    </section>
  )
}
