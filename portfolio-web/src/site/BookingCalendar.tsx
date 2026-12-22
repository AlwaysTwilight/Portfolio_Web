import { useMemo } from 'react'
import { calUrlForDay } from './scheduling'
import { Icon } from './Icon'

const WEEKS = 3

/** Three weeks of weekdays; picking one opens the booking page on that day. */
export function BookingCalendar({ calUrl, headline, subtext }: { calUrl: string; headline: string; subtext: string }) {
  const { days, today } = useMemo(() => {
    const now = new Date()
    now.setHours(0, 0, 0, 0)
    const dow = now.getDay()
    const start = new Date(now)
    // Start on this week's Monday, or next week's once the weekend begins.
    start.setDate(now.getDate() + (dow === 6 ? 2 : dow === 0 ? 1 : 1 - dow))
    const list = Array.from({ length: WEEKS * 7 }, (_, i) => {
      const d = new Date(start)
      d.setDate(start.getDate() + i)
      return d
    }).filter(d => d.getDay() !== 0 && d.getDay() !== 6)
    return { days: list, today: now }
  }, [])
  const month = (d: Date) => d.toLocaleDateString('en', { month: 'short' })

  return (
    <div className="cal">
      <h3>{headline}</h3>
      <p>{subtext}</p>
      <div className="cal-grid">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map(d => <span key={d} className="cal-dow">{d}</span>)}
        {days.map((d, i) => d <= today
          ? <span key={d.getTime()} className="cal-day cal-day--past" aria-hidden>{d.getDate()}</span>
          : (
            <a
              key={d.getTime()} className="cal-day" href={calUrlForDay(calUrl, d)} target="_blank" rel="noopener noreferrer"
              aria-label={`See times on ${d.toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' })}`}
            >
              {d.getDate()}
              {(i === 0 || days[i - 1].getMonth() !== d.getMonth() || days[i - 1] <= today) && <small>{month(d)}</small>}
            </a>
          ))}
      </div>
      <a className="key" href={calUrl} target="_blank" rel="noopener noreferrer">See all open times <Icon name="out" size={16} /></a>
    </div>
  )
}
