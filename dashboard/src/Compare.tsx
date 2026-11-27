import { useEffect, useState } from 'react'
import { SeverityTag } from './Findings'
import { plural } from './types'
import type { Finding, RunListItem, Severity } from './types'

interface KPIs {
  completion_rate: number
  total_personas: number
  completed: number
  avg_steps: number
  finding_count: number
  critical: number
  high: number
}

interface CompareResult {
  before: { run_id: string; meta: Record<string, string>; kpis: KPIs }
  after: { run_id: string; meta: Record<string, string>; kpis: KPIs }
  diff: { resolved: Finding[]; new: Finding[]; persistent: Finding[] }
}

function Delta({ before, after, label, lower_is_better = true }: {
  before: number; after: number; label: string; lower_is_better?: boolean
}) {
  const delta = after - before
  if (delta === 0) return <span className="text-ink-2">no change</span>
  const good = lower_is_better ? delta < 0 : delta > 0
  return (
    <span className={good ? 'font-bold text-success' : 'font-bold text-error'}>
      {delta > 0 ? '+' : ''}{label === 'completion' ? `${Math.round(delta * 100)}pp` : delta} {label}
    </span>
  )
}

export function CompareView({ history }: { history: RunListItem[] }) {
  const completed = history.filter((r) => r.status === 'complete')
  const [before, setBefore] = useState('')
  const [after, setAfter] = useState('')
  const [result, setResult] = useState<CompareResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (completed.length >= 2) {
      setBefore(completed[1].run_id)
      setAfter(completed[0].run_id)
    }
  }, [history])

  async function compare() {
    if (!before || !after || before === after) return
    setLoading(true)
    setError('')
    try {
      const res = await fetch(`/api/runs/compare?before=${encodeURIComponent(before)}&after=${encodeURIComponent(after)}`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      setResult(await res.json())
    } catch (e) {
      setError(String(e))
    } finally {
      setLoading(false)
    }
  }

  if (completed.length < 2) return null

  const label = (r: RunListItem) =>
    `${r.run_id === 'run_mock' ? 'Demo' : r.run_id.replace('run_', '')} — ${r.url}`

  return (
    <section aria-labelledby="compare-h">
      <h2 id="compare-h" className="mb-3 text-lg font-bold">Before / After Comparison</h2>

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm">
          Before (v1)
          <select value={before} onChange={(e) => setBefore(e.target.value)} className="notes">
            {completed.map((r) => <option key={r.run_id} value={r.run_id}>{label(r)}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          After (v2)
          <select value={after} onChange={(e) => setAfter(e.target.value)} className="notes">
            {completed.map((r) => <option key={r.run_id} value={r.run_id}>{label(r)}</option>)}
          </select>
        </label>
        <button type="button" className="btn btn-line" onClick={compare} disabled={loading || before === after}>
          {loading ? 'Comparing…' : 'Compare'}
        </button>
      </div>

      {error && <p className="mb-3 text-sm font-bold text-error">{error}</p>}

      {result && (
        <div className="flex flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <KPICard
              title="Completion rate"
              before={`${Math.round(result.before.kpis.completion_rate * 100)}%`}
              after={`${Math.round(result.after.kpis.completion_rate * 100)}%`}
              delta={<Delta before={result.before.kpis.completion_rate} after={result.after.kpis.completion_rate} label="completion" lower_is_better={false} />}
            />
            <KPICard
              title="Avg steps"
              before={String(result.before.kpis.avg_steps)}
              after={String(result.after.kpis.avg_steps)}
              delta={<Delta before={result.before.kpis.avg_steps} after={result.after.kpis.avg_steps} label="steps" />}
            />
            <KPICard
              title="Findings"
              before={String(result.before.kpis.finding_count)}
              after={String(result.after.kpis.finding_count)}
              delta={<Delta before={result.before.kpis.finding_count} after={result.after.kpis.finding_count} label="findings" />}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <DiffList title="Resolved" findings={result.diff.resolved} accent="text-success" />
            <DiffList title="New issues" findings={result.diff.new} accent="text-error" />
            <DiffList title="Persistent" findings={result.diff.persistent} accent="text-ink-2" />
          </div>
        </div>
      )}
    </section>
  )
}

function KPICard({ title, before, after, delta }: {
  title: string; before: string; after: string; delta: React.ReactNode
}) {
  return (
    <div className="border-2 border-ink bg-paper p-4">
      <p className="text-sm font-bold text-ink-2">{title}</p>
      <div className="mt-2 flex items-baseline gap-4">
        <span className="text-2xl font-bold num">{before}</span>
        <span className="text-ink-2" aria-hidden="true">&rarr;</span>
        <span className="text-2xl font-bold num">{after}</span>
      </div>
      <p className="mt-1 text-sm">{delta}</p>
    </div>
  )
}

function DiffList({ title, findings, accent }: { title: string; findings: Finding[]; accent: string }) {
  return (
    <div>
      <h3 className={`mb-2 font-bold ${accent}`}>{title} ({findings.length})</h3>
      {findings.length === 0 ? (
        <p className="text-sm text-muted">None</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {findings.map((f, i) => (
            <li key={i} className="border border-rule bg-paper-2 px-3 py-2 text-sm">
              <div className="flex items-start gap-2">
                <SeverityTag severity={f.severity} />
                <span className="wrap-break-word">{f.issue}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
