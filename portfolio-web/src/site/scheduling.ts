/** Accepts "raj-sahoo", "cal.com/raj-sahoo", or a full https URL and returns a usable URL. */
export function normalizeCalUrl(raw: string): string {
  const v = (raw || '').trim().replace(/^@/, '')
  if (!v) return ''
  if (/^https?:\/\//i.test(v)) return v
  if (/^cal\.com\//i.test(v) || v.includes('calendly.com')) return `https://${v}`
  return `https://cal.com/${v}`
}

/** Deep link to one day. Cal.com and Calendly both read `month` and `date`. */
export function calUrlForDay(calUrl: string, day: Date): string {
  const url = new URL(calUrl)
  const iso = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
  url.searchParams.set('month', iso.slice(0, 7))
  url.searchParams.set('date', iso)
  return url.toString()
}
