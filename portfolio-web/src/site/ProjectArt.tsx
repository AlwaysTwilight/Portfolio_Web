import type { ProjectCard } from '../usePortfolio'

// One small diagram per kind of project, showing what the system actually does.
// Projects come from the admin panel, so the kind is inferred from the text and
// anything unrecognised gets keycaps made from its own tech stack.

type Kind = 'schedule' | 'router' | 'chatbot' | 'calls' | 'sql' | 'leaves' | 'stack'

export function projectKind(p: ProjectCard): Kind {
  const t = p.title.toLowerCase()
  if (/plant|leaf|crop/.test(t)) return 'leaves'
  if (/sentiment|call/.test(t)) return 'calls'
  if (/mcp|sql|crm/.test(t)) return 'sql'
  if (/multi-?agent|assistant|router/.test(t)) return 'router'
  if (/schedul/.test(t)) return 'schedule'
  if (/chatbot|chat|support/.test(t)) return 'chatbot'
  return 'stack'
}

function Schedule() {
  const bars = [[150, 34, 150], [226, 68, 118], [300, 102, 172], [318, 136, 96], [420, 170, 120], [470, 204, 92]]
  const critical = [0, 2, 4]
  return (
    <>
      {[0, 1, 2].map(i => (
        <g key={i} transform={`translate(${28 + i * 9} ${64 + i * 13}) rotate(${-7 + i * 6})`}>
          <rect width="78" height="100" rx="7" className="a-paper" />
          {[18, 32, 46, 60, 74].map((y, k) => <rect key={y} x="12" y={y} width={k % 2 ? 38 : 54} height="5" rx="2.5" className="a-faint" />)}
        </g>
      ))}
      {[180, 260, 340, 420, 500].map(x => <path key={x} d={`M${x} 22V236`} className="a-grid" />)}
      <path d="M300 45h9v57M472 113h-20v57" className="a-link" />
      {bars.map(([x, y, w], i) => (
        <rect key={y} x={x} y={y} width={w} height="22" rx="6" className={`a-grow ${critical.includes(i) ? 'a-hot' : 'a-main'}`} style={{ animationDelay: `${i * 90}ms` }} />
      ))}
    </>
  )
}

function Router() {
  const lanes = [['Greet', 56], ['Answer', 125], ['Edit', 194]] as const
  return (
    <>
      <rect x="26" y="98" width="150" height="54" rx="14" className="a-paper" />
      <text x="101" y="131" textAnchor="middle" className="a-ink">“Move the pour”</text>
      {lanes.map(([l, y]) => <path key={l} d={`M176 125H236C330 125 320 ${y} 400 ${y}`} className={l === 'Edit' ? 'a-wire a-wire--on' : 'a-wire'} />)}
      <rect x="222" y="97" width="56" height="56" rx="12" transform="rotate(45 250 125)" className="a-main" />
      <text x="250" y="131" textAnchor="middle" className="a-on">route</text>
      {lanes.map(([l, y]) => (
        <g key={l}>
          <rect x="400" y={y - 25} width="128" height="50" rx="14" className={l === 'Edit' ? 'a-hot' : 'a-paper'} />
          <text x="464" y={y + 6} textAnchor="middle" className="a-ink">{l}</text>
        </g>
      ))}
    </>
  )
}

function Chatbot() {
  return (
    <>
      <path d="M52 40h210a18 18 0 0 1 18 18v26a18 18 0 0 1-18 18H76l-24 18z" className="a-paper" />
      <rect x="76" y="60" width="164" height="8" rx="4" className="a-faint" />
      <rect x="76" y="77" width="110" height="8" rx="4" className="a-faint" />
      <path d="M508 122H226a18 18 0 0 0-18 18v52a18 18 0 0 0 18 18h258l24 18z" className="a-main" />
      {[[232, 142, 236], [232, 160, 198], [232, 178, 120]].map(([x, y, w], i) => (
        <rect key={y} x={x} y={y} width={w} height="8" rx="4" className="a-onfill a-grow" style={{ animationDelay: `${i * 220}ms` }} />
      ))}
      <rect x="376" y="172" width="92" height="24" rx="12" className="a-hot" />
      <text x="422" y="189" textAnchor="middle" className="a-ink a-sm">source</text>
      <text x="410" y="86" className="a-big">1–3s</text>
    </>
  )
}

function Calls() {
  const n = 46
  return (
    <>
      {Array.from({ length: n }, (_, i) => {
        const h = 16 + Math.abs(Math.sin(i * 0.55) * Math.cos(i * 0.21 + 0.4)) * 150
        const cls = i > 15 && i < 25 ? 'a-hot' : i > 32 ? 'a-paper' : 'a-main'
        return <rect key={i} x={30 + i * 11} y={125 - h / 2} width="6.500" height={h} rx="3.250" className={`${cls} a-pulse`} style={{ animationDelay: `${i * -70}ms` }} />
      })}
    </>
  )
}

function Sql() {
  const rows = [['SELECT', true], ['UPDATE', false], ['DELETE', false]] as const
  return (
    <>
      <path d="M40 34h232a16 16 0 0 1 16 16v28a16 16 0 0 1-16 16H64l-24 16z" className="a-paper" />
      <text x="62" y="70" className="a-ink">Which clients went quiet?</text>
      {rows.map(([w, ok], i) => (
        <g key={w} transform={`translate(${212 + i * 24} ${108 + i * 42})`} opacity={ok ? 1 : 0.62}>
          <rect width="240" height="34" rx="9" className={ok ? 'a-main' : 'a-outline'} />
          <text x="16" y="23" className={ok ? 'a-on' : 'a-tx'}>{w}</text>
          {ok ? <path d="M206 17l6 6 11-12" className="a-tick" /> : <path d="M12 17H92" className="a-strike" />}
        </g>
      ))}
    </>
  )
}

function Leaves() {
  return (
    <>
      {Array.from({ length: 38 }, (_, i) => {
        const c = i % 10, r = Math.floor(i / 10)
        const cls = i === 23 ? 'a-hot' : (i * 7) % 5 === 0 ? 'a-paper' : 'a-main'
        return (
          <g key={i} transform={`translate(${40 + c * 41} ${40 + r * 56}) rotate(${((i * 37) % 50) - 25})`}>
            <path d="M0 20C-17 8-15-13 0-22 15-13 17 8 0 20z" className={cls} />
            <path d="M0 22V-10" className="a-vein" />
          </g>
        )
      })}
      <text x="548" y="222" textAnchor="end" className="a-big">96.6%</text>
    </>
  )
}

function Stack({ tech }: { tech: string[] }) {
  return (
    <>
      {tech.slice(0, 6).map((t, i) => (
        <g key={t} transform={`translate(${30 + (i % 3) * 170} ${58 + Math.floor(i / 3) * 74})`}>
          <rect width="156" height="58" rx="12" className={i === 4 ? 'a-hot' : 'a-paper'} />
          <text x="78" y="35" textAnchor="middle" className="a-ink">{t.length > 15 ? `${t.slice(0, 14)}…` : t}</text>
        </g>
      ))}
    </>
  )
}

export function ProjectArt({ project }: { project: ProjectCard }) {
  const art = {
    schedule: <Schedule />, router: <Router />, chatbot: <Chatbot />, calls: <Calls />,
    sql: <Sql />, leaves: <Leaves />, stack: <Stack tech={project.techStack ?? []} />,
  }[projectKind(project)]
  return <svg className="art" viewBox="0 0 560 250" aria-hidden>{art}</svg>
}
