import type { ExperienceItem } from '../usePortfolio'
import { experienceDetail, experienceTeaser } from '../portfolioRender'

// Raj builds schedule generators, so the career history is drawn as a schedule.

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** "May 2026" → months since year 0. */
function monthIndex(s: string): number | null {
  if (/present|current|now/i.test(s)) { const d = new Date(); return d.getFullYear() * 12 + d.getMonth() }
  const m = /([a-z]{3})[a-z]*\s+(\d{4})/i.exec(s)
  const month = m ? MONTHS.indexOf(m[1].toLowerCase()) : -1
  return m && month >= 0 ? Number(m[2]) * 12 + month : null
}
function range(e: ExperienceItem): [number, number] | null {
  const [a, ...b] = (e.dateRange ?? '').split(/[-–—]/)
  const from = monthIndex(a), to = monthIndex(b.join('-'))
  return from !== null && to !== null && to >= from ? [from, to] : null
}

export function totalExperience(items: ExperienceItem[]): string | null {
  const rs = items.map(range).filter((r): r is [number, number] => !!r)
  if (!rs.length) return null
  const months = Math.max(...rs.map(r => r[1])) - Math.min(...rs.map(r => r[0])) + 1
  if (months < 12) return `${months} months`
  const y = Math.round(months / 6) / 2
  return `${y} ${y === 1 ? 'year' : 'years'}`
}

export function Experience({ items }: { items: ExperienceItem[] }) {
  const rs = items.map(range)
  const known = rs.filter((r): r is [number, number] => !!r)
  const from = known.length ? Math.min(...known.map(r => r[0])) : 0
  const to = known.length ? Math.max(...known.map(r => r[1])) + 1 : 1
  const span = to - from
  const pct = (m: number) => ((m - from) / span) * 100
  const years: number[] = []
  for (let y = Math.ceil(from / 12); y * 12 < to; y++) years.push(y)

  return (
    <div className="gantt">
      {known.length > 0 && (
        <div className="gantt-chart" aria-hidden>
          {years.map(y => <span key={y} className="gantt-year" style={{ left: `${pct(y * 12)}%` }}>{y}</span>)}
          {/* Oldest first, the way a schedule reads. */}
          {items.map((e, i) => ({ e, r: rs[i], i })).reverse().map(({ e, r, i }) => r && (
            <div key={i} className={`gantt-bar ${/present|current/i.test(e.dateRange ?? '') ? 'gantt-bar--now' : ''}`} style={{ marginLeft: `${pct(r[0])}%`, width: `${pct(r[1] + 1) - pct(r[0])}%` }}>
              {e.company}
            </div>
          ))}
        </div>
      )}
      {items.map((e, i) => {
        const t = experienceTeaser(e), d = experienceDetail(e)
        return (
          <article className="job" key={`${e.company}-${i}`}>
            <header>
              <h3>{t.company}</h3>
              <p>{t.role}</p>
              {t.dateRange && <p>{t.dateRange}</p>}
            </header>
            <div>
              <p className="job-lead">{d.summary || t.blurb}</p>
              <ul>{(d.highlights.length ? d.highlights : t.tags).map(h => <li key={h}>{h}</li>)}</ul>
            </div>
          </article>
        )
      })}
    </div>
  )
}
