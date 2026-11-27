import { Fragment, useState } from 'react'
import { Shot } from './Shot'
import { PERSONA_IDS, SEVERITIES, findingPersonas, personaName, personaShort, plural } from './types'
import type { Finding, Severity, StepRef } from './types'

const SEVERITY_STYLE: Record<Severity, string> = {
  critical: 'bg-critical text-paper',
  high: 'bg-high text-ink',
  medium: 'bg-medium text-ink',
  low: 'bg-low text-paper',
}

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export const SeverityTag = ({ severity }: { severity: Severity }) => (
  <span className={`inline-block rounded-sm px-2 text-sm font-bold whitespace-nowrap ${SEVERITY_STYLE[severity]}`}>
    {sentence(severity)}
  </span>
)

export const PersonaTags = ({ ids }: { ids: string[] }) => (
  <span className="flex flex-wrap gap-1">
    {ids.map((id) => (
      <span key={id} className="rounded-sm border border-ink-2 px-1.5 text-sm whitespace-nowrap">
        {personaShort(id)}
      </span>
    ))}
  </span>
)

export function Findings(props: {
  findings: Finding[]
  merged: boolean
  running: boolean
  started: boolean
  filter: string | null
  onFilter: (persona: string | null) => void
  highlight: { ids: string[]; issue: string } | null
  onClearHighlight: () => void
  canShow: (ref: StepRef) => boolean
  onShowStep: (ref: StepRef) => void
}) {
  const { findings, merged, running, started, filter, onFilter, highlight, onClearHighlight, canShow, onShowStep } = props
  const [open, setOpen] = useState<string | null>(null)
  const marked = new Set(filter ? [] : highlight?.ids)
  const visible = findings
    .filter((f) => !filter || findingPersonas(f).includes(filter))
    .sort(
      (a, b) =>
        Number(marked.has(b.id)) - Number(marked.has(a.id)) ||
        SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) ||
        a.step - b.step,
    )
  const counts = SEVERITIES.map((s) => [s, visible.filter((f) => f.severity === s).length] as const).filter(
    ([, n]) => n > 0,
  )
  const filters: [string | null, string, number][] = [
    [null, 'All', findings.length],
    ...PERSONA_IDS.map((id) => [id, personaShort(id), findings.filter((f) => findingPersonas(f).includes(id)).length] as [string, string, number]),
  ]

  return (
    <section aria-labelledby="findings-h">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="findings-h" className="text-lg font-bold">
          Findings{merged && findings.some((f) => f.personas && f.personas.length > 1) && <span className="ml-3 text-sm font-normal text-muted">merged across personas</span>}
        </h2>
        {counts.length > 0 && (
          <p className="num text-sm text-ink-2">{counts.map(([s, n]) => `${n} ${s}`).join(', ')}</p>
        )}
      </div>

      {findings.length > 0 && (
        <div role="group" aria-label="Filter findings by persona" className="mb-3 flex flex-wrap gap-2">
          {filters.map(([id, label, n]) => (
            <button
              key={label}
              type="button"
              aria-pressed={filter === id}
              onClick={() => onFilter(id)}
              className={`seg ${filter === id ? 'seg-on' : ''}`}
            >
              {label}
              <span className="num seg-count">{n}</span>
            </button>
          ))}
        </div>
      )}

      {marked.size > 0 && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 bg-notice-wash px-3 py-2">
          <p className="text-sm wrap-break-word" role="status">
            <span className="font-bold">Highlighted at the top:</span>{' '}
            {marked.size === 1 ? 'the finding' : `the ${plural(marked.size, 'finding')}`} behind the shared problem “{highlight?.issue}”.
          </p>
          <button type="button" className="btn-text text-sm" onClick={onClearHighlight}>
            Clear
          </button>
        </div>
      )}

      {visible.length === 0 ? (
        <p className="bg-paper-2 p-6 text-muted">
          {filter && findings.length > 0
            ? `The ${personaName(filter).toLowerCase()} reported no findings.`
            : !started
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
                <th scope="col" className="hidden px-3 py-2 font-bold md:table-cell">Found by</th>
                <th scope="col" className="hidden px-3 py-2 font-bold md:table-cell">Category</th>
                <th scope="col" className="hidden px-3 py-2 text-right font-bold sm:table-cell">Step</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((f) => {
                const expanded = open === f.id
                const detailId = `finding-${f.id}`
                const who = findingPersonas(f)
                return (
                  <Fragment key={f.id}>
                    <tr className={`border-t border-rule align-top ${marked.has(f.id) ? 'bg-notice-wash' : ''}`}>
                      <td className="px-3 py-2">
                        <SeverityTag severity={f.severity} />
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
                          <span className="min-w-0 wrap-anywhere">{f.issue}</span>
                        </button>
                        <span className="flex flex-wrap items-center gap-2 pb-2 pl-6 text-sm text-muted md:hidden">
                          <PersonaTags ids={who} /> {f.category}
                        </span>
                      </td>
                      <td className="hidden px-3 py-2 md:table-cell">
                        <PersonaTags ids={who} />
                      </td>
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
                                {who.length > 1
                                  ? `Found by ${who.length} personas: ${who.map((p) => personaName(p).toLowerCase()).join(', ')}.`
                                  : `Found by the ${personaName(f.persona).toLowerCase()} at step ${f.step}.`}{' '}
                                Category: {f.category}.
                              </p>
                              {canShow({ persona: f.persona, step_num: f.step }) && (
                                <button
                                  type="button"
                                  className="btn btn-line"
                                  onClick={() => onShowStep({ persona: f.persona, step_num: f.step })}
                                >
                                  Replay step {f.step}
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
