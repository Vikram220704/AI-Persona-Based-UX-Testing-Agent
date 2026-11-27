import { useEffect, useState } from 'react'

// Event shapes: DESIGN_PLAN.md "SSE Event Types"
type RunEvent = { event: string; [key: string]: unknown }

export default function App() {
  const [events, setEvents] = useState<RunEvent[]>([])

  useEffect(() => {
    const source = new EventSource('/api/runs/stream')
    source.onmessage = (e) => {
      const event: RunEvent = JSON.parse(e.data)
      setEvents((prev) => [...prev, event])
      if (event.event === 'run_complete') source.close()
    }
    return () => source.close()
  }, [])

  return (
    <main className="mx-auto max-w-3xl p-8 font-sans">
      <h1 className="mb-6 text-2xl font-semibold">Persona UX Testing</h1>
      <ol className="space-y-2">
        {events.map((e, i) => (
          <li key={i} className="rounded border border-gray-200 p-3 text-sm">
            <span className="mr-2 font-mono font-semibold">{e.event}</span>
            {e.event === 'step' && `${e.persona} #${e.step_num}: ${e.action} — "${e.thought}"`}
            {e.event === 'finding' && JSON.stringify(e.finding)}
          </li>
        ))}
      </ol>
    </main>
  )
}
