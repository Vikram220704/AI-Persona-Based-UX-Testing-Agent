// Dev-only synthetic run in the API contract shape, loaded with ?sample=all or ?sample=mid under `npm run dev`.
// Screenshots borrow the first real run's files; every word below is illustrative, not agent output.
import type { Finding, RunEvent } from '../types'

const R = 'run_sample'
const real = [1, 2, 3, 4, 5, 7, 8]
const shot = (n: number) => (real.includes(n) ? `/api/screenshots/run_20261127_202214/first-time_step${n}.jpg` : null)

const journeys: Record<string, [string, string][]> = {
  'first-time': [
    ['Read the login page', 'Swag Labs? I expected a shop name I know. The usernames are listed at the bottom, I almost missed them.'],
    ['Type standard_user and secret_sauce, click Login', 'Big green Login button, easy enough. I hope I typed the password right.'],
    ['Click Add to cart on Sauce Labs Backpack', 'Did that work? The button now says Remove but nothing else told me.'],
    ['Click the cart icon', 'There is a tiny 1 on the cart. I only noticed it because I was looking for it.'],
    ['Click Checkout', 'Checkout is clear. I like that it shows the price again before I commit.'],
    ['Type first name', 'They want my name and postcode. No address? That feels odd for shipping.'],
    ['Click Continue with an empty postcode', 'An error at the top in red, but which box is wrong? I had to read it twice.'],
    ['Fill postcode, click Continue', 'Pony Express shipping. Is that a joke or the real carrier? I am not sure.'],
    ['Click Finish', 'Thank you for your order. Finally a clear confirmation.'],
    ['Click Back Home', 'Back to products. I would have liked an order number to keep.'],
    ['Open the menu', 'The three lines open a menu. All Items, About, Logout, Reset App State. What does reset do?'],
    ['Close the menu', 'I will leave that alone. Done.'],
  ],
  'low-vision': [
    ['Tab to the username field', 'The focus ring on the username box is very faint. I am guessing where I am.'],
    ['Type credentials, press Enter', 'The grey placeholder text is hard to read, but Enter worked.'],
    ['Tab through the product list', 'I pressed Tab six times and cannot see which product is focused.'],
    ['Zoom to read the price', 'The prices are small and light grey on white. I need to zoom to read $29.99.'],
    ['Look for the cart', 'The cart is an icon with no label. The badge number is tiny and red on green.'],
    ['Tab to Add to cart', 'I think I am on Add to cart but the focus is invisible again.'],
    ['Press Enter on the focused element', 'Something happened but I cannot tell what. Nothing was announced.'],
    ['Give up on checkout', 'I cannot tell if this is clickable. I am stopping here.'],
  ],
  'power-user': [
    ['Paste credentials, press Enter', 'Login with Enter works. Good.'],
    ['Add backpack to cart', 'One click, fine. No quantity field though.'],
    ['Open cart, click Checkout', 'Why a separate cart page? Should go straight to checkout.'],
    ['Fill form fast', 'No autofill on first name or postcode. Typing it by hand, annoying.'],
    ['Click Continue', 'A whole overview page just to show what I already know. Extra step.'],
    ['Click Finish', 'Done in six. Could have been three.'],
  ],
}

const issues: Omit<Finding, 'id'>[] = [
  { step: 3, screenshot: shot(3), issue: 'Adding to cart gives no confirmation beyond the button label changing.', severity: 'medium', persona: 'first-time', category: 'usability' },
  { step: 7, screenshot: shot(7), issue: 'Form error does not say which field is wrong or move focus to it.', severity: 'high', persona: 'first-time', category: 'usability' },
  { step: 1, screenshot: shot(1), issue: 'Focus indicator on inputs is nearly invisible.', severity: 'critical', persona: 'low-vision', category: 'accessibility' },
  { step: 4, screenshot: shot(4), issue: 'Product prices are light grey on white and fail contrast.', severity: 'high', persona: 'low-vision', category: 'accessibility' },
  { step: 5, screenshot: shot(5), issue: 'Cart icon has no text label and its badge is tiny.', severity: 'medium', persona: 'low-vision', category: 'accessibility' },
  { step: 3, screenshot: shot(3), issue: 'Separate cart page before checkout adds a step.', severity: 'low', persona: 'power-user', category: 'navigation' },
  { step: 4, screenshot: shot(4), issue: 'Checkout fields do not support browser autofill.', severity: 'medium', persona: 'power-user', category: 'usability' },
]

function build(): RunEvent[] {
  const events: RunEvent[] = [{ event: 'run_started', run_id: R, url: 'https://www.saucedemo.com', personas: Object.keys(journeys) }]
  const live: Finding[] = issues.map((f, i) => ({ ...f, id: `f-00${i + 1}` }))
  for (const [persona, steps] of Object.entries(journeys)) {
    events.push({ event: 'persona_started', run_id: R, persona })
    steps.forEach(([action, thought], i) => {
      events.push({ event: 'step', run_id: R, persona, step_num: i + 1, action, thought, screenshot: shot(i + 1) })
      for (const f of live.filter((f) => f.persona === persona && f.step === i + 1)) events.push({ event: 'finding', run_id: R, finding: f })
    })
    events.push({ event: 'persona_complete', run_id: R, persona, completed: persona !== 'low-vision', steps_taken: steps.length })
  }
  events.push({
    event: 'report',
    run_id: R,
    report: {
      narrative:
        'Two of three personas finished the purchase. The power user was done in 6 steps; the first-time user took 12, slowed by unclear feedback after adding to cart and a vague form error. The low-vision user abandoned at step 8 because focus was invisible and the cart had no label.\n\nThe shared problem is feedback: all three personas were unsure whether Add to cart worked.',
      consensus: [
        { issue: 'No clear confirmation after Add to cart', severity: 'high', personas: ['first-time', 'low-vision', 'power-user'], finding_ids: ['f-001', 'f-005', 'f-006'] },
        { issue: 'Checkout form errors and fields are hard to work with', severity: 'medium', personas: ['first-time', 'power-user'], finding_ids: ['f-002', 'f-007'] },
      ],
      personas: {
        'first-time': { completed: true, steps_taken: 12, outcome: 'completed', quote: 'Did that work? The button now says Remove but nothing else told me.' },
        'low-vision': { completed: false, steps_taken: 8, outcome: 'abandoned', quote: 'I cannot tell if this is clickable. I am stopping here.' },
        'power-user': { completed: true, steps_taken: 6, outcome: 'completed', quote: 'Done in six. Could have been three.' },
      },
      findings: [
        { ...live[2], id: 'm-001' },
        { ...live[0], id: 'm-002', severity: 'high', issue: 'No confirmation after adding to cart; the badge change is easy to miss.', personas: ['first-time', 'low-vision', 'power-user'] },
        { ...live[1], id: 'm-003', personas: ['first-time', 'power-user'] },
        { ...live[3], id: 'm-004' },
        { ...live[4], id: 'm-005' },
        { ...live[6], id: 'm-006' },
        { ...live[5], id: 'm-007' },
      ],
    },
  })
  events.push({ event: 'run_complete', run_id: R, summary: { personas: 3, findings: 7, completed: ['first-time', 'power-user'] } })
  return events
}

export const sampleEvents = build()
// Index of the low-vision user's 5th step: a mid-run moment with one persona done.
export const midpoint = sampleEvents.findIndex((e) => e.event === 'step' && e.persona === 'low-vision' && e.step_num === 5) + 1
