import { useEffect, useState } from 'react'
import { SeverityTag } from './Findings'
import { findingPersonas, personaShort, plural } from './types'
import type { Run } from './types'

interface Impact {
  finding_id: string
  before: string
  after: string
  steps_saved: number
  unblocks: boolean
}

const PROJECT_DELAY_MS = 1200

export function FixImpact({ run, accepted }: { run: Run; accepted: string[] }) {
  const [impacts, setImpacts] = useState<Record<string, Impact> | null>(null)
  const [projecting, setProjecting] = useState(false)
  const [failed, setFailed] = useState(false)
  const key = [...accepted].sort().join(',')
  const base = `/api/runs/${encodeURIComponent(run.runId)}/fix-impact`

  useEffect(() => {
    setFailed(false)
    if (!key) {
      setImpacts({})
      return
    }
    let gone = false
    const keep = (body: { impacts: Impact[] | null }) => {
      if (!gone) setImpacts(Object.fromEntries((body.impacts ?? []).map((i) => [i.finding_id, i])))
    }
    const timer = setTimeout(async () => {
      try {
        const cached = await fetch(base).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        if (cached.impacts) return keep(cached)
        if (gone) return
        setProjecting(true)
        const res = await fetch(base, { method: 'POST' })
        if (!res.ok) throw new Error(String(res.status))
        keep(await res.json())
      } catch {
        if (!gone) setFailed(true)
      } finally {
        if (!gone) setProjecting(false)
      }
    }, PROJECT_DELAY_MS)
    return () => {
      gone = true
      clearTimeout(timer)
    }
  }, [key, base])

  const chosen = run.findings.filter((f) => accepted.includes(f.id))
  const fix = (id: string) => run.findings.find((f) => f.id === id)?.suggested_fix || run.aiReviews?.[id]?.fix || ''
  const gaveUp = run.personas.filter((p) => {
    const s = run.byPersona[p]?.status
    return s && s !== 'completed' && s !== 'waiting' && s !== 'running'
  })
  const shown = impacts ? chosen.map((f) => impacts[f.id]).filter(Boolean) : []
  const saved = shown.reduce((n, i) => n + i.steps_saved, 0)
  const unblocked = gaveUp.filter((p) => chosen.some((f) => impacts?.[f.id]?.unblocks && findingPersonas(f).includes(p)))

  return (
    <section aria-labelledby="impact-h" id="impact" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="impact-h" className="text-lg font-bold">Before and after the accepted fixes</h2>
        <p className="max-w-[70ch] text-sm text-ink-2">
          Before is what each persona went through. After is projected from that persona's own session: what it would
          most likely have done at that step with the fix in place. Re-run the test on the fixed site to confirm it.
        </p>
      </div>

      {chosen.length === 0 ? (
        <p className="rounded-lg border border-rule p-5 text-ink-2">
          Accept a finding above and it appears here, with how fixing it would change that persona's journey.
        </p>
      ) : (
        <>
          {impacts && !projecting && (saved > 0 || unblocked.length > 0) && (
            <p className="font-bold">
              {[
                saved > 0 && `These fixes would save ${plural(saved, 'step')}`,
                unblocked.length > 0 &&
                  `${saved > 0 ? 'and get' : 'These fixes would get'} ${unblocked.map(personaShort).join(', ')} past the point where ${unblocked.length === 1 ? 'they' : 'they each'} gave up`,
              ].filter(Boolean).join(' ')}.
            </p>
          )}
          {failed && (
            <p className="text-sm font-bold text-error" role="alert">
              The projection failed. Check the backend log, then accept or reject a finding to try again.
            </p>
          )}
          <ul className="flex flex-col gap-3" aria-busy={projecting}>
            {chosen.map((f) => {
              const i = impacts?.[f.id]
              const who = findingPersonas(f).map(personaShort).join(', ')
              return (
                <li key={f.id} className="grid overflow-hidden rounded-lg border border-rule md:grid-cols-2">
                  <div className="flex flex-col gap-2 border-b border-rule bg-paper-2 p-4 md:border-r md:border-b-0">
                    <p className="text-xs font-bold text-muted">Before · {who}, step {f.step}</p>
                    <div className="flex items-start gap-2">
                      <SeverityTag severity={f.severity} />
                      <p className="font-bold">{f.issue}</p>
                    </div>
                    {i && <p className="text-sm text-ink-2">{i.before}</p>}
                  </div>
                  <div className="flex flex-col gap-2 bg-paper p-4">
                    <p className="text-xs font-bold text-muted">After the fix</p>
                    {fix(f.id) && <p className="text-sm"><span className="font-bold">Fix:</span> {fix(f.id)}</p>}
                    {i ? (
                      <>
                        <p className="text-sm text-ink-2">{i.after}</p>
                        <p className="flex flex-wrap gap-2">
                          {i.steps_saved > 0 && <span className="chip chip-ok">Saves {plural(i.steps_saved, 'step')}</span>}
                          {i.unblocks && <span className="chip chip-ok">Unblocks the journey</span>}
                        </p>
                      </>
                    ) : (
                      <p className="text-sm text-muted">{projecting ? 'Projecting the outcome…' : failed ? 'No projection.' : 'Waiting…'}</p>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}