// Event and finding shapes: DESIGN_PLAN.md "Data Schema" plus the API contract.

export type Severity = 'critical' | 'high' | 'medium' | 'low'
export type Category = 'accessibility' | 'usability' | 'content' | 'navigation' | 'performance'

export interface Finding {
  id: string
  step: number
  screenshot: string | null
  issue: string
  severity: Severity
  persona: string
  category: Category
}

export interface Step {
  persona: string
  step_num: number
  action: string
  thought: string
  screenshot: string | null
}

export type RunEvent =
  | { event: 'run_started'; run_id: string; url: string; personas: string[] }
  | { event: 'persona_started'; run_id: string; persona: string }
  | ({ event: 'step'; run_id: string } & Step)
  | { event: 'finding'; run_id: string; finding: Finding }
  | { event: 'persona_complete'; run_id: string; persona: string; completed: boolean; steps_taken: number }
  | { event: 'run_complete'; run_id: string; summary: { personas: number; findings: number; completed?: string[] } }
  | { event: 'error'; run_id: string; message: string }

export interface RunListItem {
  run_id: string
  url: string
  started_at: string
  status: string
}

// Dashboard state built up from the event stream.
export type PersonaStatus = 'waiting' | 'running' | 'completed' | 'abandoned'

export interface PersonaRun {
  status: PersonaStatus
  steps: Step[]
  stepsTaken?: number
}

export interface Run {
  runId: string
  url: string
  personas: string[]
  byPersona: Record<string, PersonaRun>
  findings: Finding[]
  latest: Step | null
  complete: boolean
  error: string | null
}

export type Conn = 'idle' | 'starting' | 'connecting' | 'live' | 'reconnecting' | 'done' | 'closed'

export type StepRef = { persona: string; step_num: number }

export const PERSONAS: Record<string, { name: string; trait: string }> = {
  'first-time': { name: 'First-time user', trait: 'Reads every label, hesitates on anything unfamiliar' },
  'low-vision': { name: 'Low-vision user', trait: 'Needs large text and high contrast, tabs through the page' },
  'power-user': { name: 'Impatient power user', trait: 'Skips help text, wants the fewest steps to done' },
}

export const personaName = (id: string) => PERSONAS[id]?.name ?? id

export const SEVERITIES: Severity[] = ['critical', 'high', 'medium', 'low']
