import { Fragment, useEffect, useState } from 'react'
import { Check, Cross, snippet } from './Feed'
import { Shot } from './Shot'
import { EVIDENCE_WORD, PERSONA_IDS, SEVERITIES, VERDICT_WORD, findingPersonas, personaName, personaShort, plural, ruleName } from './types'
import type { AIReview, EvidenceGrade, Finding, ReviewStatus, Severity, StepRef, Verdict } from './types'

const SEVERITY_STYLE: Record<Severity, string> = {
  critical: 'bg-critical text-paper',
  high: 'bg-high text-ink',
  medium: 'bg-medium text-ink',
  low: 'bg-low text-paper',
}

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const FRICTION: Record<string, string> = {
  F1: 'Dead end', F2: 'Confusing label', F3: 'Too many steps',
  F4: 'Unclear error', F5: 'Abandonment', F6: 'Missing feedback',
}

const DECISIONS: [Exclude<ReviewStatus, 'pending'>, string][] = [
  ['accepted', 'Accept'],
  ['rejected', 'Reject'],
  ['needs_info', 'Needs info'],
]

export type Review = { status: ReviewStatus; notes: string }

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

const VERDICT_STYLE: Record<Verdict, string> = { confirmed: 'text-success', disputed: 'text-error', unsure: 'text-ink-2' }

const VerdictTag = ({ verdict }: { verdict: Verdict }) => (
  <span className={`inline-flex items-center gap-1 font-bold whitespace-nowrap ${VERDICT_STYLE[verdict]}`}>
    {verdict === 'confirmed' ? <Check /> : verdict === 'disputed' ? <Cross /> : null}
    AI reviewer: {VERDICT_WORD[verdict].toLowerCase()}
  </span>
)

const EVIDENCE_STYLE: Record<EvidenceGrade, string> = {
  measured: 'bg-success text-paper',
  observed: 'bg-medium text-ink',
  inferred: 'bg-paper-3 text-ink-2',
}

const EvidenceBadge = ({ grade }: { grade: EvidenceGrade }) => (
  <span className={`inline-block rounded-sm px-1.5 text-xs font-bold whitespace-nowrap ${EVIDENCE_STYLE[grade]}`}>
    {EVIDENCE_WORD[grade]}
  </span>
)

export function Findings(props: {
  findings: Finding[]
  aiReviews: Record<string, AIReview> | null
  aiReviewError: string | null
  merged: boolean
  running: boolean
  runId: string
  filter: string | null
  onFilter: (persona: string | null) => void
  highlight: { ids: string[]; issue: string } | null
  onClearHighlight: () => void
  canShow: (ref: StepRef) => boolean
  onShowStep: (ref: StepRef) => void
  onReviews?: (reviews: Record<string, Review>) => void
}) {
  const { findings, aiReviews, aiReviewError, merged, running, runId, filter, onFilter, highlight, onClearHighlight, canShow, onShowStep, onReviews } = props
  const [open, setOpen] = useState<string | null>(null)
  const [reviews, setReviews] = useState<Record<string, Review>>({})
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState<string | null>(null)
  const [failed, setFailed] = useState<string | null>(null)

  useEffect(() => {
    if (!runId) return
    fetch(`/api/runs/${encodeURIComponent(runId)}/reviews`)
      .then((r) => (r.ok ? r.json() : {}))
      .then(setReviews)
      .catch(() => {})
  }, [runId])

  useEffect(() => onReviews?.(reviews), [reviews, onReviews])

  async function decide(id: string, status: ReviewStatus, notes = drafts[id] ?? reviews[id]?.notes ?? '') {
    setSaving(id)
    setFailed(null)
    try {
      const res = await fetch(`/api/runs/${encodeURIComponent(runId)}/findings/${encodeURIComponent(id)}/review`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, notes }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const saved = (await res.json()) as Review
      setReviews((prev) => ({ ...prev, [id]: saved }))
    } catch {
      setFailed(id)
    } finally {
      setSaving(null)
    }
  }

  const decided = (id: string) => reviews[id] && reviews[id].status !== 'pending'
  const reviewed = findings.filter((f) => decided(f.id)).length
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
    ...PERSONA_IDS.map((id) => [id, personaShort(id), findings.filter((f) => findingPersonas(f).includes(id)).length] as [string, string, number])
      .filter(([id, , n]) => n > 0 || id === filter),
  ]

  return (
    <section aria-labelledby="findings-h">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="findings-h" className="text-lg font-bold">
          Review queue{merged && findings.some((f) => f.personas && f.personas.length > 1) && <span className="ml-3 text-sm font-normal text-muted">merged across personas</span>}
        </h2>
        {findings.length > 0 && (
          <p className="num text-sm text-ink-2">
            <span className="font-bold text-ink" role="status">{reviewed} of {findings.length} reviewed</span>
            {counts.length > 0 && <span>, {counts.map(([s, n]) => `${n} ${s}`).join(', ')}</span>}
          </p>
        )}
      </div>

      {findings.length > 0 && merged && !aiReviews && running && (
        <p className="mb-3 bg-paper-2 px-3 py-2 text-sm font-bold text-ink-2" role="status" aria-busy="true">
          The AI design reviewer is checking each finding against its screenshot…
        </p>
      )}
      {aiReviewError && (
        <p className="mb-3 border-2 border-error bg-error-wash px-3 py-2 text-sm" role="alert">
          The AI design reviewer could not check these findings ({snippet(aiReviewError, 160)}). You can still accept or
          reject each one.
        </p>
      )}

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
            : running
              ? 'No findings yet. They appear here for review the moment a persona hits friction.'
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
                <th scope="col" className="hidden px-3 py-2 text-right font-bold sm:table-cell">Step</th>
                <th scope="col" className="px-3 py-2 font-bold">Your decision</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((f) => {
                const expanded = open === f.id
                const detailId = `finding-${f.id}`
                const who = findingPersonas(f)
                const ai = aiReviews?.[f.id]
                const status = reviews[f.id]?.status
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
                        <div className="flex flex-col gap-1 pb-2 pl-6 text-sm">
                          {ai && (
                            <p className="max-w-[70ch] wrap-break-word">
                              <VerdictTag verdict={ai.verdict} />{' '}
                              {ai.evidence_grade && <EvidenceBadge grade={ai.evidence_grade} />}{' '}
                              <span className="text-ink-2">{ai.note}</span>
                            </p>
                          )}
                          <span className="flex flex-wrap items-center gap-2 text-muted">
                            <span className="md:hidden"><PersonaTags ids={who} /></span>
                            {sentence(f.category)}
                            {f.friction_code && (
                              <span className="rounded-sm bg-ink px-1 text-xs font-bold text-paper" title={FRICTION[f.friction_code]}>
                                {f.friction_code}
                              </span>
                            )}
                          </span>
                        </div>
                      </td>
                      <td className="hidden px-3 py-2 md:table-cell">
                        <PersonaTags ids={who} />
                      </td>
                      <td className="num hidden px-3 py-2 text-right text-sm sm:table-cell">{f.step}</td>
                      <td className="px-3 py-2">
                        <div role="group" aria-label={`Decision on: ${snippet(f.issue, 60)}`} className="flex flex-wrap gap-1 xl:flex-nowrap">
                          {DECISIONS.map(([value, label]) => {
                            const on = status === value
                            const color = on
                              ? value === 'accepted' ? 'bg-success text-paper border-success'
                              : value === 'rejected' ? 'bg-error text-paper border-error'
                              : 'bg-medium text-ink border-medium'
                              : ''
                            return (
                              <button
                                key={value}
                                type="button"
                                aria-pressed={on}
                                disabled={saving === f.id}
                                onClick={() => decide(f.id, value)}
                                className={`seg px-2.5 text-sm ${on ? color : ''}`}
                              >
                                {on && value === 'accepted' && <Check />}
                                {on && value === 'rejected' && <Cross />}
                                {label}
                              </button>
                            )
                          })}
                        </div>
                        {saving === f.id && (
                          <p className="mt-1 text-sm text-muted" role="status">Saving…</p>
                        )}
                        {failed === f.id && (
                          <p className="mt-1 text-sm font-bold text-error" role="alert">Not saved. Try again.</p>
                        )}
                        {status && status !== 'pending' && saving !== f.id && failed !== f.id && (
                          <p className="mt-1 text-sm text-success" role="status">Saved</p>
                        )}
                      </td>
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
                                {f.friction_code && ` Friction: ${f.friction_code}, ${FRICTION[f.friction_code].toLowerCase()}.`}
                              </p>
                              {ai && (
                                <div className="flex w-full max-w-[70ch] flex-col gap-1 border-t border-rule pt-3">
                                  <p className="flex flex-wrap items-center gap-2">
                                    <VerdictTag verdict={ai.verdict} />
                                    {ai.evidence_grade && <EvidenceBadge grade={ai.evidence_grade} />}
                                  </p>
                                  <p className="wrap-break-word">{ai.note}</p>
                                  <p className="text-sm wrap-break-word"><span className="font-bold">Suggested fix:</span> {ai.fix}</p>
                                  <p className="text-sm text-ink-2 wrap-break-word">
                                    <span className="font-bold">Rule:</span> {ruleName(ai.rule)}
                                    {ai.rule.includes(':') && `, ${ai.rule.slice(ai.rule.indexOf(':') + 1).trim()}`}
                                  </p>
                                </div>
                              )}
                              {!ai && f.suggested_fix && (
                                <p className="max-w-[70ch] text-sm wrap-break-word">
                                  <span className="font-bold">Suggested fix:</span> {f.suggested_fix}
                                </p>
                              )}
                              {canShow({ persona: f.persona, step_num: f.step }) && (
                                <button
                                  type="button"
                                  className="btn btn-line"
                                  onClick={() => onShowStep({ persona: f.persona, step_num: f.step })}
                                >
                                  Replay step {f.step}
                                </button>
                              )}
                              <label className="flex w-full max-w-[70ch] flex-col gap-1 border-t border-rule pt-3 text-sm font-bold">
                                Reviewer notes
                                <input
                                  type="text"
                                  value={drafts[f.id] ?? reviews[f.id]?.notes ?? ''}
                                  onChange={(e) => setDrafts((prev) => ({ ...prev, [f.id]: e.target.value }))}
                                  onBlur={(e) => {
                                    if (decided(f.id) && e.target.value !== (reviews[f.id]?.notes ?? '')) decide(f.id, status!, e.target.value)
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' && decided(f.id)) {
                                      e.preventDefault()
                                      const val = (e.target as HTMLInputElement).value
                                      if (val !== (reviews[f.id]?.notes ?? '')) decide(f.id, status!, val)
                                    }
                                  }}
                                  placeholder={decided(f.id) ? 'Type and press Enter or leave the field to save' : 'Pick a decision first, then add notes'}
                                  disabled={!decided(f.id)}
                                  className="notes"
                                />
                                {!decided(f.id) && (
                                  <span className="font-normal text-muted">Accept or reject this finding first to enable notes.</span>
                                )}
                              </label>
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
