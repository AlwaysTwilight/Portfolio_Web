import { useEffect, useState } from 'react'

// Separate from the admin panel's own `theme` key: the public site opens with
// the studio lights on unless the visitor has turned them off here before.
const KEY = 'site-theme'
export type SiteTheme = 'light' | 'dark'

export function useSiteTheme() {
  const [theme, setTheme] = useState<SiteTheme>(() => (localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light'))
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0f1d45' : '#aed5f7')
  }, [theme])
  const toggle = () => setTheme(t => {
    const next = t === 'dark' ? 'light' : 'dark'
    localStorage.setItem(KEY, next)
    return next
  })
  return { theme, toggle }
}
