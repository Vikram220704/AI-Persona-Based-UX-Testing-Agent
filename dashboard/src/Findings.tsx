import { Fragment, useState } from 'react'
import { Shot } from './Shot'
import { SEVERITIES, personaName } from './types'
import type { Finding, Severity, StepRef } from './types'

const SEVERITY_STYLE: Record<Severity, string> = {
  critical: 'bg-critical text-paper',
  high: 'bg-high text-ink',
  medium: 'bg-medium text-ink',
  low: 'bg-low text-paper',
}

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function Findings({ findings, running, started, canShow, onShowStep }: {
  findings: Finding[]
  running: boolean
  started: boolean
  canShow: (ref: StepRef) => boolean
  onShowStep: (ref: StepRef) => void
}) {
  const [open, setOpen] = useState<string | null>(null)
  const sorted = [...findings].sort(
    (a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) || a.step - b.step,
  )
  const counts = SEVERITIES.map((s) => [s, findings.filter((f) => f.severity === s).length] as const).filter(
    ([, n]) => n > 0,
  )

  return (
    <section aria-labelledby="findings-h">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="findings-h" className="text-lg font-bold">Findings</h2>
        {counts.length > 0 && (
          <p className="num text-sm text-ink-2">{counts.map(([s, n]) => `${n} ${s}`).join(', ')}</p>
        )}
      </div>

      {sorted.length === 0 ? (
        <p className="bg-paper-2 p-6 text-muted">
          {!started
            ? 'Friction the personas hit shows up here, worst first, with the screenshot of where it happened.'
            : running
              ? 'No findings yet. They appear here the moment a persona hits friction.'
              : 'This run reported no findings.'}
        </p>
      ) : (
        <div className="overflow-x-auto border-2 border-ink bg-paper">
          <table className="w-full border-collapse text-left">
            <thead className="bg-paper-2 text-sm">
              <tr>
                <th scope="col" className="w-28 px-3 py-2 font-bold">Severity</th>
                <th scope="col" className="px-3 py-2 font-bold">Issue</th>
                <th scope="col" className="hidden px-3 py-2 font-bold md:table-cell">Persona</th>
                <th scope="col" className="hidden px-3 py-2 font-bold md:table-cell">Category</th>
                <th scope="col" className="hidden px-3 py-2 text-right font-bold sm:table-cell">Step</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((f) => {
                const expanded = open === f.id
                const detailId = `finding-${f.id}`
                return (
                  <Fragment key={f.id}>
                    <tr className="border-t border-rule align-top">
                      <td className="px-3 py-2">
                        <span className={`inline-block rounded-sm px-2 text-sm font-bold ${SEVERITY_STYLE[f.severity]}`}>
                          {sentence(f.severity)}
                        </span>
                      </td>
                      <td className="px-3 py-1">
                        <button
                          type="button"
                          aria-expanded={expanded}
                          aria-controls={detailId}
                          onClick={() => setOpen(expanded ? null : f.id)}
                          className="flex min-h-10 w-full cursor-pointer items-start gap-2 py-1 text-left hover:underline"
                        >
                          <Chevron open={expanded} />
                          <span>{f.issue}</span>
                        </button>
                        <span className="block pb-1 pl-6 text-sm text-muted md:hidden">
                          {personaName(f.persona)}, {f.category}
                        </span>
                      </td>
                      <td className="hidden whitespace-nowrap px-3 py-2 text-sm md:table-cell">{personaName(f.persona)}</td>
                      <td className="hidden px-3 py-2 text-sm md:table-cell">{sentence(f.category)}</td>
                      <td className="num hidden px-3 py-2 text-right text-sm sm:table-cell">{f.step}</td>
                    </tr>
                    {expanded && (
                      <tr id={detailId} className="bg-paper-2">
                        <td colSpan={5} className="px-3 py-4">
                          <div className={`grid items-start gap-4 ${f.screenshot ? 'md:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]' : ''}`}>
                            {f.screenshot && (
                              <div className="border-2 border-ink">
                                <Shot src={f.screenshot} alt={`${personaName(f.persona)}, step ${f.step}: ${f.issue}`} enlarge />
                              </div>
                            )}
                            <div className="flex flex-col items-start gap-3">
                              <p className="num text-sm text-ink-2">
                                Found by the {personaName(f.persona).toLowerCase()} at step {f.step}. Category:{' '}
                                {f.category}.
                              </p>
                              {canShow({ persona: f.persona, step_num: f.step }) && (
                                <button
                                  type="button"
                                  className="btn btn-line"
                                  onClick={() => onShowStep({ persona: f.persona, step_num: f.step })}
                                >
                                  Show step {f.step}
                                </button>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

const Chevron = ({ open }: { open: boolean }) => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    aria-hidden="true"
    className={`mt-1 shrink-0 transition-transform duration-[var(--dur-micro)] ${open ? 'rotate-90' : ''}`}
  >
    <path d="M6 3.5L10.5 8 6 12.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)
