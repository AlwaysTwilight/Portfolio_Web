const PATHS = {
  close: 'M18 6 6 18M6 6l12 12',
  enter: 'M20 5v7a3 3 0 0 1-3 3H5M9 11l-4 4 4 4',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  person: 'M15 20v-1.5A3.5 3.5 0 0 0 11.500 15h-5A3.500 3.500 0 0 0 3 18.500V20M9 11.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7M18 8v6M21 11h-6',
  moon: 'M20.500 13.500A8.500 8.500 0 1 1 10.500 3.500a7 7 0 0 0 10 10z',
  sun: 'M12 16.500a4.500 4.500 0 1 0 0-9 4.500 4.500 0 0 0 0 9M12 2v2M12 20v2M4.900 4.900l1.500 1.500M17.600 17.600l1.500 1.500M2 12h2M20 12h2M4.900 19.100l1.500-1.500M17.600 6.400l1.500-1.500',
  out: 'M7 17 17 7M9 7h8v8',
  menu: 'M4 7h16M4 12h16M4 17h16',
  pen: 'M4 20l1-4L16.500 4.500a2.100 2.100 0 0 1 3 3L8 19z',
  check: 'M5 12.500l4.500 4.500L19 7.500',
} as const

export function Icon({ name, size = 18 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2.400" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  )
}
