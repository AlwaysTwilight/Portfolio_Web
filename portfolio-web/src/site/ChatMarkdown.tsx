import type { ReactNode } from 'react'

// Small, safe markdown renderer for Chip's answers: **bold**, `code`, lists,
// links and paragraphs. Everything becomes React nodes, never raw HTML.
const INLINE = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\)|https?:\/\/[^\s)]+)/g
const SAFE_HREF = /^(https?:\/\/|mailto:|\/(?!\/))/i

function link(href: string, label: string, key: string): ReactNode {
  if (!SAFE_HREF.test(href)) return label
  const external = !href.startsWith('/')
  return <a key={key} href={href} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{label}</a>
}

function inline(text: string, base: string): ReactNode[] {
  return text.split(INLINE).map((tok, i) => {
    const key = `${base}-${i}`
    if (i % 2 === 0) return tok
    if (tok.startsWith('**')) return <strong key={key}>{tok.slice(2, -2)}</strong>
    if (tok.startsWith('`')) return <code key={key}>{tok.slice(1, -1)}</code>
    const md = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(tok)
    return md ? link(md[2], md[1], key) : link(tok, tok, key)
  })
}

export function ChatMarkdown({ text }: { text: string }) {
  const blocks: ReactNode[] = []
  let items: string[] = []
  let ordered = false
  const flush = () => {
    if (!items.length) return
    const key = `l${blocks.length}`
    const lis = items.map((li, i) => <li key={i}>{inline(li, `${key}-${i}`)}</li>)
    blocks.push(ordered ? <ol key={key}>{lis}</ol> : <ul key={key}>{lis}</ul>)
    items = []
  }
  for (const raw of text.split('\n')) {
    const bullet = /^\s*[-*]\s+(.*)$/.exec(raw)
    const num = /^\s*\d+[.)]\s+(.*)$/.exec(raw)
    if (bullet || num) {
      if (ordered !== !!num) flush()
      ordered = !!num
      items.push((bullet ?? num)![1])
    } else {
      flush()
      const line = raw.replace(/^#+\s*/, '').trim()
      if (line) blocks.push(<p key={`p${blocks.length}`}>{inline(line, `p${blocks.length}`)}</p>)
    }
  }
  flush()
  return <>{blocks}</>
}

/** First `n` words, without leaving half-written markdown on screen. */
export function firstWords(text: string, n: number): string {
  const words = text.split(' ')
  if (n >= words.length) return text
  let out = words.slice(0, n).join(' ')
  const open = out.lastIndexOf('[')
  if (open >= 0 && !/^\[[^\]]*\]\([^)]*\)/.test(out.slice(open))) out = out.slice(0, open)
  if ((out.match(/\*\*/g)?.length ?? 0) % 2) out += '**'
  return out
}
