import type { ExperienceItem, ProjectCard } from './usePortfolio'

// ── Shared teaser/detail shaping — single place that decides how much of a
//    project/experience entry shows at "card" depth vs "full detail" depth,
//    so the classic page and the 3D room never render diverging amounts of
//    text for the same data. ───────────────────────────────────────────────

const MAX_CARD_TAGS = 3

function firstSentence(text: string): string {
  const match = text.match(/^[^.!?]+[.!?]?/)
  return (match?.[0] ?? text).trim()
}

export type ProjectTeaser = {
  title: string
  blurb: string
  topTags: string[]
  moreCount: number
}

export function projectTeaser(p: ProjectCard): ProjectTeaser {
  const tags = p.techStack ?? []
  return {
    title: p.title,
    blurb: p.blurb || firstSentence(p.summary),
    topTags: tags.slice(0, MAX_CARD_TAGS),
    moreCount: Math.max(0, tags.length - MAX_CARD_TAGS),
  }
}

export type ProjectDetail = {
  title: string
  summary: string
  whatItDoes: string[]
  techStack: string[]
}

export function projectDetail(p: ProjectCard): ProjectDetail {
  return {
    title: p.title,
    summary: p.summary,
    whatItDoes: p.whatItDoes ?? [],
    techStack: p.techStack ?? [],
  }
}

export type ExperienceTeaser = {
  role: string
  company: string
  dateRange?: string
  blurb: string
  tags: string[]
}

export function experienceTeaser(e: ExperienceItem): ExperienceTeaser {
  return {
    role: e.role || e.company,
    company: e.company,
    dateRange: e.dateRange,
    blurb: e.blurb || (e.summary ? firstSentence(e.summary) : ''),
    tags: e.items ?? [],
  }
}

export type ExperienceDetail = {
  summary?: string
  highlights: string[]
}

export function experienceDetail(e: ExperienceItem): ExperienceDetail {
  return {
    summary: e.summary,
    highlights: e.highlights ?? [],
  }
}
