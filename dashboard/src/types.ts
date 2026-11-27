// Event and finding shapes: DESIGN_PLAN.md "Data Schema" plus the API contract.

export type Severity = 'critical' | 'high' | 'medium' | 'low'
export type Category = 'accessibility' | 'usability' | 'content' | 'navigation' | 'performance'
export type Journey = 'full' | 'short'
export type Outcome = 'completed' | 'abandoned' | 'timeout' | 'error'

export type ReviewStatus = 'pending' | 'accepted' | 'rejected' | 'needs_info'
export type Verdict = 'confirmed' | 'disputed' | 'unsure'
export type EvidenceGrade = 'measured' | 'observed' | 'inferred'

export interface AIReview {
  finding_id: string
  verdict: Verdict
  evidence_grade?: EvidenceGrade
  rule: string
  note: string
  fix: string
}

export interface Finding {
  id: string
  step: number
  screenshot: string | null
  issue: string
  severity: Severity
  persona: string
  category: Category
  friction_code?: string | null
  suggested_fix?: string
  personas?: string[]
  review_status?: ReviewStatus
  review_notes?: string
}

export interface Step {
  persona: string
  step_num: number
  action: string
  thought: string
  screenshot: string | null
}

export interface Report {
  narrative: string
  consensus: { issue: string; severity: Severity; personas: string[]; finding_ids: string[] }[]
  personas: Record<string, { completed: boolean; steps_taken: number; outcome: Outcome; quote: string }>
  findings: Finding[]
  ai_reviews?: AIReview[]
}

export type RunEvent =
  | { event: 'run_started'; run_id: string; url: string; personas: string[]; journey?: Journey }
  | { event: 'persona_started'; run_id: string; persona: string }
  | ({ event: 'step'; run_id: string } & Step)
  | { event: 'finding'; run_id: string; finding: Finding }
  | { event: 'persona_complete'; run_id: string; persona: string; completed: boolean; steps_taken: number; outcome?: Outcome }
  | { event: 'report'; run_id: string; report: Report }
  | { event: 'ai_review'; run_id: string; reviews: AIReview[]; error?: string }
  | { event: 'run_complete'; run_id: string; summary: { personas: number; findings: number; completed?: string[] } }
  | { event: 'error'; run_id: string; message: string }

export interface RunListItem {
  run_id: string
  url: string
  started_at: string | null
  status: string | null
}

// Dashboard state built up from the event stream.
export type PersonaStatus = 'waiting' | 'running' | Outcome

export interface PersonaRun {
  status: PersonaStatus
  steps: Step[]
  stepsTaken?: number
}

export interface Run {
  runId: string
  url: string
  journey: Journey | null
  personas: string[]
  byPersona: Record<string, PersonaRun>
  findings: Finding[]
  report: Report | null
  // null until the reviewer has run; an empty object when it found nothing to review or failed
  aiReviews: Record<string, AIReview> | null
  aiReviewError: string | null
  latest: Step | null
  complete: boolean
  errors: string[]
}

export type Conn = 'idle' | 'starting' | 'connecting' | 'live' | 'reconnecting' | 'done' | 'closed'

export type StepRef = { persona: string; step_num: number }

export const PERSONAS: Record<string, { name: string; short: string; trait: string; patience?: number }> = {
  baseline: { name: 'Baseline tester', short: 'Baseline', trait: 'A plain scripted checkout: reports only what breaks the journey' },
  'first-time': { name: 'First-time user', short: 'First-time', trait: 'Reads every label, hesitates on anything unfamiliar' },
  'low-vision': { name: 'Low-vision user', short: 'Low-vision', trait: 'Needs large text and high contrast, tabs through the page' },
  'power-user': { name: 'Impatient power user', short: 'Power user', trait: 'Skips help text, wants the fewest steps to done', patience: 4 },
  elderly: { name: 'Elderly user', short: 'Elderly', trait: 'Reads slowly, needs larger text, worries about mistakes and payment safety' },
  'non-native': { name: 'Non-native English speaker', short: 'Non-native', trait: 'Reads literally, trips on idioms, jargon and vague errors' },
}
export const PERSONA_IDS = Object.keys(PERSONAS)

export interface PersonaProfile {
  id: string
  name: string
  goal: string
  traits: string
  rules: string[]
  default: boolean
}
export const BASELINE = 'baseline'
export const DEFAULT_PERSONAS = [BASELINE, 'first-time', 'low-vision', 'power-user']

export const personaName = (id: string) => PERSONAS[id]?.name ?? id
export const personaShort = (id: string) => PERSONAS[id]?.short ?? id
export const findingPersonas = (f: Finding) => (f.personas?.length ? f.personas : [f.persona])

export const JOURNEYS: Record<Journey, string> = { full: 'full checkout', short: 'short journey, login to cart' }

export const SEVERITIES: Severity[] = ['critical', 'high', 'medium', 'low']

export const VERDICT_WORD: Record<Verdict, string> = { confirmed: 'Confirmed', disputed: 'Disputed', unsure: 'Unsure' }
export const EVIDENCE_WORD: Record<EvidenceGrade, string> = { measured: 'Measured', observed: 'Observed', inferred: 'Inferred' }

// "hallmark, focus: every interactive element ..." -> "hallmark, focus"
export const ruleName = (rule: string) => rule.split(':')[0]

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
