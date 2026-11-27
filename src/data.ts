// shared by Home and the case-study pages. case-study copy is a draft until khang finalizes it.
import type { ImageMetadata } from 'astro';
import arcAgent from './assets/arc-agent.png';
import arcAsk from './assets/arc-ask.png';
import arcBrainstorm from './assets/arc-brainstorm.png';
import arcDesign from './assets/arc-design.png';
import arcHub from './assets/arc-hub.png';
import arcRun from './assets/arc-run.png';
import opalPal from './assets/opal-pal.png';
import opalToday from './assets/opal-today.png';
import opalWorkout from './assets/opal-workout.png';
import opalYou from './assets/opal-you.png';
import siemAssistant from './assets/siem-assistant.png';
import siemAttackGraph from './assets/siem-attack-graph.png';
import siemInvestigation from './assets/siem-investigation.png';

export const name = 'Khang Tran';
export const role = 'Full-stack';
export const nav = ['Projects', 'Experience', 'About', 'Hire', 'Contact'];

export const social = [
  {
    label: 'GitHub',
    href: 'https://github.com/kaeltran16',
    path: 'M12 .5C5.65.5.5 5.65.5 12a11.5 11.5 0 0 0 7.86 10.92c.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.37-3.87-1.37-.53-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.56-.29-5.25-1.28-5.25-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.38-5.26 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z',
  },
  {
    label: 'LinkedIn',
    href: 'https://www.linkedin.com/in/khangtranx',
    path: 'M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28ZM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13ZM7.12 20.45H3.56V9h3.56v11.45Z',
  },
  {
    label: 'Email',
    href: 'mailto:cktran16x2@gmail.com',
    path: 'M3 4.5h18A1.5 1.5 0 0 1 22.5 6v12a1.5 1.5 0 0 1-1.5 1.5H3A1.5 1.5 0 0 1 1.5 18V6A1.5 1.5 0 0 1 3 4.5Zm.5 3V17.5h17V7.5l-8.5 6-8.5-6Zm1.6-1 6.9 4.9 6.9-4.9H5.1Z',
  },
];

// a drawing of a product's screen, 680 design px wide: one panel lights per step while its command types in the box
// below, the steps playing on a timer (Orbit.astro). a step's panel is the one it lights, counted from 1; one
// caption per step, and its label is the name on the pill wired to that panel
type ConsoleStep<Panel> = { panel: Panel; verb: string; query: string; caption: string; label: string };
export type SiemPanel = 'agent' | 'risk' | 'intel' | 'chain' | 'alerts' | 'events';
export type ArcPanel = 'initiative' | 'run' | 'worker' | 'ask' | 'phone' | 'diff';
export type Visual =
  | { kind: 'console'; product: 'siem'; label: string; steps: ConsoleStep<SiemPanel>[] }
  | { kind: 'console'; product: 'arc'; label: string; steps: ConsoleStep<ArcPanel>[] }
  // a phone slides one screen per scroll step; a phone that does not step shows the first
  | { kind: 'phone'; screens: { name: string; image: ImageMetadata; alt: string; caption: string }[] };
// a paragraph of a case section: the 0-based index into that section's body
export type ShotPlace = { heading: string; paragraph: number };
type Project = {
  slug: string;
  title: string;
  description: string;
  visual: Visual;
  facts: { label: string; value: string; href?: string }[];
  sections: { heading: string; body: string[] }[];
  // screenshots of the real product, captured at 2x, shown beside the case text, in text order
  shots?: { image: ImageMetadata; name: string; alt: string; caption: string; at: ShotPlace; alsoAt?: ShotPlace[] }[];
};

export const projects: Project[] = [
  {
    slug: 'arc',
    title: 'Arc',
    description: 'A desktop app for running many coding agents at once without losing track of them. An idea becomes a design in a brainstorm beside the agent, the design becomes a reviewed plan, and each task gets its own agent and git worktree. Nothing lands without review and checks, and when an agent needs a decision it asks me in one place, even on my phone.',
    visual: {
      kind: 'console',
      product: 'arc',
      label: 'Arc: the cockpit, with an initiative’s plan, a run’s task graph, an agent at work, its question, the phone and its change landing',
      // one initiative told in order, on this site's own code; drawn after the dev app's cockpit
      steps: [
        { panel: 'initiative', verb: 'Open', query: 'Reading time', caption: 'Work starts as a brainstorm and a spec. What outgrows one run lives in an initiative: its chunks done, active and next.', label: 'Initiatives' },
        { panel: 'run', verb: 'Run', query: 'Reading time on case pages', caption: 'A run’s plan is reviewed first. The engine then starts each ready task, holding a worker until there is memory for it.', label: 'Orchestrator' },
        { panel: 'worker', verb: 'Watch', query: 'Case page label', caption: 'Each task gets its own agent in its own worktree, and its card shows what it read, changed and ran.', label: 'Agents' },
        { panel: 'ask', verb: 'Answer', query: '4 min read', caption: 'A decision it should not make alone comes back to me as a card, answered in place.', label: 'Questions' },
        { panel: 'phone', verb: 'Approve', query: 'npm run build', caption: 'Away from the desk, questions reach my phone, and an agent I hand over can be driven and approved from there.', label: 'Remote Mode' },
        { panel: 'diff', verb: 'Review', query: 'src/lib/reading-time.ts', caption: 'Its change opens in a diff and lands only after review and the run’s checks.', label: 'Review & Land' },
      ],
    },
    facts: [
      { label: 'Role', value: 'Solo, personal project' },
      { label: 'When', value: 'June 2026 – now' },
      { label: 'Stack', value: 'Go, TypeScript and React, Rust (Tauri), SQLite, xterm.js' },
      { label: 'Code', value: 'github.com/kaeltran16/waveterm', href: 'https://github.com/kaeltran16/waveterm' },
    ],
    sections: [
      {
        heading: 'What it is',
        body: [
          'A desktop app for supervising coding agents. It wraps the agent CLIs I already use (Claude Code and pi) rather than replacing them, and gives the work around them one window: a Hub for what is waiting on me, the agents themselves, code and diffs, past sessions, boards and token usage.',
          'It began as a fork of Wave Terminal; I moved the desktop shell from Electron to Tauri.',
        ],
      },
      {
        heading: 'Why I built it',
        body: [
          'Running more agents did not mean less work. It meant a different kind: knowing which agent was waiting on a decision, which task was blocked on another, what actually landed and whether anyone checked it. That context lived in a dozen terminal tabs and transcripts.',
          'Arc puts it next to the work. Questions and review requests surface in one place instead of disappearing into scrollback, and a run’s changes open in a diff view in the same window.',
        ],
      },
      {
        heading: 'Design before code',
        body: [
          'When an agent brainstorms, Arc draws the brainstorm in place of its terminal: the question it is waiting on, one at a time with its own pick marked, and the design’s parts as they form, with mockups beside them. Every answer reaches the agent as one line of text, so the agent stays the only writer of the brainstorm and it survives a restart.',
          'A run does not start on a guess. Each decision in the design is either mine or still the agent’s guess, waiting for That’s right or Edit. Once all of them are mine, a builder checks the design, and the approved spec becomes a plan the engine can run.',
        ],
      },
      {
        heading: 'How a run works',
        body: [
          'The main design call is a hard line between code and model. A deterministic engine owns scheduling, worktrees, merges and command execution. Agents do implementation and judgment. Anything they cannot safely decide comes to me.',
          'A run starts with a review of the plan itself: requirements, dependencies, file ownership, how each task will be verified. The engine then dispatches dependency-ready tasks into isolated git worktrees, reviews each change, merges the lanes into the run’s own branch and runs the checks before anything lands. The run shows as lanes and as a task graph, so what merged, what is working, what is asking and what failed read at a glance.',
        ],
      },
      {
        heading: 'Reading an agent',
        body: [
          'The terminal is a keystroke away, but by default Arc draws the agent’s transcript. Each turn folds into one line of what it read, changed and ran; a test run becomes a pass and fail card with the failing case; diffs and images render inline; and the charts and diagrams an agent writes are drawn.',
          'Questions and permission requests arrive as forms in the transcript and are answered in place, without hunting for the terminal that asked.',
        ],
      },
      {
        heading: 'Reviewing what changed',
        body: [
          'The Diff surface reads any agent’s, run’s or project’s changes, compares refs and marks files as reviewed. Comments left on lines go back to the agent that made the change as one prompt, and each comment follows its lines while the agent keeps working.',
        ],
      },
      {
        heading: 'Work bigger than one run',
        body: [
          'Multi-week work lives in an initiative, a list of chunks with dated notes that can start from a Jira ticket. Initiatives, notes and Arc’s settings live in a vault that syncs across my machines through git.',
        ],
      },
      {
        heading: 'Many agents, one machine',
        body: [
          'Parallel agents share one machine’s memory, and too many at once can run it out. A memory gate starts a new worker only when free memory covers what that project’s workers have needed before, the median of their recorded peaks.',
          'Under pressure it pauses the youngest worker whose memory is spiking, never a reviewer, and resumes it before its prompt cache expires, so a pause does not cost the agent a full re-read.',
        ],
      },
      {
        heading: 'Away from the desk',
        body: [
          'Questions and approvals reach an installed web app on my phone through a Cloudflare tunnel behind Cloudflare Access, and I can hand an agent to the phone and keep driving it there. Arc holds only the tunnel token, never a Cloudflare API key.',
        ],
      },
      {
        heading: 'What I learned',
        body: [
          'The useful question with agents is not what a model can do, but what it should never be asked to do. Once retries, merges and routing moved into plain code, runs became repeatable and failures became something I could read instead of something I had to reproduce.',
        ],
      },
    ],
    // captured from the dev build with fixture data (the ui scenarios' own), not my real projects
    shots: [
      {
        image: arcHub,
        name: 'Hub',
        at: { heading: 'What it is', paragraph: 0 },
        alsoAt: [{ heading: 'Work bigger than one run', paragraph: 0 }],
        alt: 'Arc’s Hub: a banner of five things waiting on me, two initiatives with progress bars, three live runs and a feed of what happened while I was away',
        caption: 'The Hub: what is waiting on me, every initiative and run, and what happened while I was away. Every Arc shot here is the dev build on test fixtures.',
      },
      {
        image: arcBrainstorm,
        name: 'Brainstorm',
        at: { heading: 'Design before code', paragraph: 0 },
        alt: 'Brainstorm mode beside an agent: question 4 of the design, when on-call should be paged, with four options and the agent’s pick marked',
        caption: 'Brainstorm mode. Before any code, the agent asks one question at a time in a pane beside its terminal, each with its own pick marked.',
      },
      {
        image: arcDesign,
        name: 'Design',
        at: { heading: 'Design before code', paragraph: 1 },
        alt: 'Confirm the design: eight decisions, three still the agent’s guess with That’s right and Edit, beside the questions decided so far and where each answer went',
        caption: 'Every decision in the design has to be mine before a run builds it. The agent’s guesses wait for That’s right or Edit, and each answer shows the decision it went into.',
      },
      {
        image: arcRun,
        name: 'Run',
        at: { heading: 'How a run works', paragraph: 1 },
        alt: 'An orchestrator run in lanes beside its lead agent: eight tasks, one merged, several working, one asking the lead, one failed, and final verification waiting',
        caption: 'A run in lanes: each task gets its own agent and worktree. One has merged, one is asking for a call, one failed, and the final verification waits for all of them.',
      },
      {
        image: arcAgent,
        name: 'Transcript',
        at: { heading: 'Reading an agent', paragraph: 0 },
        alt: 'An agent’s transcript drawn as cards: a go test card with one failed test and its message, and a git diff card with the changed lines',
        caption: 'An agent’s transcript, drawn as cards rather than terminal text: the failing test with its message, then the diff.',
      },
      {
        image: arcAsk,
        name: 'Question',
        at: { heading: 'Reading an agent', paragraph: 1 },
        alt: 'An agent asking which cases the new tests should cover, as a form with checkboxes, under a Plan, Build, Land diagram it drew',
        caption: 'A question from an agent arrives as a form in its transcript, answered in place, here under a diagram it drew.',
      },
    ],
  },
  {
    slug: 'siem',
    title: 'SIEM',
    description: 'Black Diamond, a multi-tenant security platform that collects logs from many vendors, detects threats and explains them to analysts.',
    visual: {
      kind: 'console',
      product: 'siem',
      label: 'SIEM: one console dashboard with a panel per stage, from events arriving to the AI assistant explaining the alert',
      // one attack told in order. it is invented: a documentation-range ip and a reserved domain, not customer data
      steps: [
        { panel: 'events', verb: 'Search', query: 'VPN logins, last 24 hours', caption: 'Logs arrive from firewalls, AD, VPN and EDR. The AI parser maps each new source onto one schema, with no hand-written parser.', label: 'SIEM' },
        { panel: 'risk', verb: 'Score', query: '203.0.113.61', caption: 'Anomaly detection scores 203.0.113.61 against the tenant’s baseline: off-hours, one service, one country.', label: 'Anomaly Detection' },
        { panel: 'intel', verb: 'Look up', query: '203.0.113.61', caption: 'Threat intelligence checks the address, domain and file hash it touched.', label: 'Threat Intelligence' },
        { panel: 'chain', verb: 'Link', query: 'j.doe', caption: 'The correlation engine joins night probes, failed logins and a j.doe login into one VPN break-in.', label: 'Correlation Engine' },
        { panel: 'alerts', verb: 'Filter', query: 'Today’s alerts', caption: 'The analyst gets one high warning. Whitelists, dedup and suppression keep the rest out.', label: 'Alerts & Response' },
        { panel: 'agent', verb: 'Ask', query: 'Why was this raised?', caption: 'Asked why it was raised, the AI assistant answers in plain language.', label: 'AI Agent' },
      ],
    },
    facts: [
      { label: 'Role', value: 'Full-stack engineer, MozoX' },
      { label: 'When', value: 'April 2023 – now' },
      { label: 'Stack', value: 'Next.js and React, Java, Python, PostgreSQL, Elasticsearch' },
      { label: 'Product', value: 'blackdiamond.biglabs.net', href: 'https://blackdiamond.biglabs.net/' },
      { label: 'Try it', value: 'Console on demo data', href: 'https://blackdiamond.biglabs.net/playground/' },
    ],
    sections: [
      {
        heading: 'What it is',
        body: [
          'A security information and event management platform for enterprise customers. It takes logs from sources such as Check Point, F5, CrowdStrike and VMware ESXi, maps them onto one schema and flags the activity worth an analyst’s time, at around a thousand events a second across tenants.',
        ],
      },
      {
        heading: 'What I worked on',
        body: [
          'The AI log parser: a model maps a new log source onto the platform’s schema, so onboarding a source no longer starts with a hand-written parser.',
          'Anomaly detection: Isolation Forest, an autoencoder, Z-scores, first-seen and peer comparison score users, hosts and IPs against each tenant’s normal, and every score lists the detectors that built it.',
          'The AI correlation engine: an AI review investigates the strongest anomalies and proposes a correlation rule, tested on seven days of logs before an analyst switches it on. It maps what it finds to MITRE ATT&CK and covers 25+ attack scenarios, from impossible travel and MFA fatigue to DCSync and Kerberoasting.',
          'The cyber assistant: analysts ask in plain language, and it turns the question into a query, runs it and explains why an alert was raised. It also writes executive reports in several languages.',
          'The attack story on the product site, “It called the break-in. 19 hours early.”, is these three together: anomaly detection notices the night probes, the AI review proposes the rule, the rule fires on the login, and the assistant explains the warning.',
          'Full-stack work across the management panel, vendor log integrations and MITRE ATT&CK dashboards, plus a modernization effort I started that upgraded the web app without disrupting the live system.',
        ],
      },
      {
        heading: 'How it works',
        body: [
          'The model is used where the input is unpredictable and kept out of the hot path. Mapping an unfamiliar log format is a judgment call, so the model does it once per source; parsing a thousand events a second is not, so that stays deterministic.',
        ],
      },
      {
        heading: 'Outcome',
        body: [
          'Onboarding a new log source went from about a week to minutes, and around a fifth of all log volume now goes through the AI parsing pipeline.',
          'On two production tenants over 30 days, grouping detections cut the analyst triage queue by 95–97%.',
        ],
      },
    ],
    shots: [
      {
        image: siemInvestigation,
        name: 'AI review',
        at: { heading: 'What I worked on', paragraph: 2 },
        alt: 'An AI investigation of a detection: real threat, 13 tool calls and 9 model calls, 10 claims with 2 marked unsupported, a 9-step route, the engine’s conclusion and the rule it proposes, which passed its checks',
        caption: 'The AI review on a production detection. It made 13 tool calls, marked 2 of its 10 claims as unsupported by them, and proposed a rule that passed its checks. Customer names, addresses and hosts replaced.',
      },
      {
        image: siemAssistant,
        name: 'Assistant',
        at: { heading: 'What I worked on', paragraph: 3 },
        alt: 'The assistant answering whether any connection from an address got through: none did, all were failed TCP connections from one country, and the events carry no blacklist field to judge by, followed by a table of the targeted addresses',
        caption: 'The assistant on a live search. It answers from the events and says what they cannot tell it, here whether the address is blacklisted. Customer addresses replaced.',
      },
      {
        image: siemAttackGraph,
        name: 'Attack graph',
        at: { heading: 'What I worked on', paragraph: 4 },
        alt: 'An attack graph: 203.0.113.61 with 20 denied connections to vpn-gw-01 and one allowed login as j.doe',
        caption: 'The correlation engine joins one source’s denied probes and its one successful login into a single story. Demo data from the public playground.',
      },
    ],
  },
  {
    slug: 'opal',
    title: 'opal',
    description: 'An iOS app for money, movement and daily rituals, with Pal, an LLM assistant that logs what I tell it, plans my day and finds the patterns between them.',
    // captured from the web build with seed data (dart_defines/dev.json), not real personal data; the Pal screen's
    // reply is the live model's, through the Worker
    visual: {
      kind: 'phone',
      screens: [
        {
          name: 'Today',
          image: opalToday,
          alt: "opal's Today screen: Pal suggests moving leg day to Friday because of rain, above the day's rituals",
          caption: 'Pal plans the day and leads with the one thing worth doing now: leg day moves to Friday, clear of the rain. Code checks each proposal before it shows.',
        },
        {
          name: 'Pal',
          image: opalPal,
          alt: "Pal answering 'Lunch at Tartine was $18, then a 40 min run': it logs the lunch against today's budget and the run against the move goal, each with Undo and Edit",
          caption: 'One line to Pal becomes two entries. The model answers with tool calls, each checked against a schema before it is saved, and each can be undone.',
        },
        {
          name: 'Workout',
          image: opalWorkout,
          alt: "opal's Workout screen: Push Day A is done, two of five workouts this week, with volume, time and a new record",
          caption: 'Workout keeps the week’s sessions, volume and records, and marks a new best when one lands.',
        },
        {
          name: 'You',
          image: opalYou,
          alt: "opal's You screen: Pal noticed mood runs higher on ritual days, above other patterns in spending and sleep",
          caption: 'You shows what Pal found across areas, like mood running higher on ritual days. Code proves the pattern; the model only puts it into words.',
        },
      ],
    },
    facts: [
      { label: 'Role', value: 'Solo, personal project' },
      { label: 'When', value: 'June 2026 – now' },
      { label: 'Stack', value: 'Flutter, Riverpod, Drift; a Cloudflare Worker and D1 backend in TypeScript; an LLM through OpenRouter' },
    ],
    sections: [
      {
        heading: 'What it is',
        body: [
          'An iOS app that keeps spending, workouts, nutrition, mood, sleep and daily rituals in one place, with Pal, an assistant that reads across them.',
          'A small Cloudflare Worker holds what the phone cannot: the model API key and a little server-side state for the widget, the Health shortcut and Pal’s memory.',
        ],
      },
      {
        heading: 'Why I built it',
        body: [
          'I tracked spending in one app, workouts in another and habits in a third, and none of them knew about the others. The interesting questions sit between them: whether a rainy day should move leg day, or what a heavy week did to sleep.',
          'One app with one assistant that can read across all of it was the simplest way to ask those questions.',
        ],
      },
      {
        heading: 'Pal, the assistant',
        body: [
          'Pal is an LLM behind the Worker, reached through OpenRouter. A line like “12k coffee, then a 40 minute run” becomes an expense and a workout: the model answers with tool calls, and each call is checked against a schema before anything is saved, so a malformed one is dropped rather than written. The same calls log meals with a calorie estimate, set goals and build a workout routine from my own exercise library.',
          'It plans as well as logs: the day’s agenda, the next workout, a new routine. Code checks what the model claims against the data before it shows. A workout suggestion that says I skipped legs when I trained them yesterday is drawn again, then replaced by a computed reason; a routine whose rationale names muscles its exercises do not work loses the rationale; a reply that thinks aloud is asked for again.',
          'Patterns follow one rule: code finds them, the model narrates them. A correlation engine on the phone tests every pair of areas against a strict statistical bar, and only the strongest relationship that clears it reaches Pal, with a computed sentence as the fallback. It replaced earlier pattern notes that cited counts the data did not hold.',
          'Pal keeps up to 20 lasting facts about me, which it remembers and forgets through the same tool calls. Spending also arrives from receipt emails, with card numbers, phone numbers and addresses masked before the text reaches the model.',
        ],
      },
      {
        heading: 'How it works',
        body: [
          'opal is local-first: everything lives on the phone in SQLite through Drift and works offline. The Worker only holds what the phone cannot, so it stays small and the app still runs against a mock backend.',
          'Live Activities, Siri shortcuts and notifications are native iOS. The app is sideloaded with a free Apple ID, which rules out HealthKit, so health features degrade gracefully without it.',
          'The design follows Oura’s approach rather than a dashboard: Today leads with the one thing that matters right now, and detail is always one tap away.',
        ],
      },
      {
        heading: 'What I learned',
        body: [
          'Designing for one user, me, made the trade-offs honest. Every feature had to earn a place on a screen I open every morning, and most of the work turned out to be cutting things.',
        ],
      },
    ],
  },
];
