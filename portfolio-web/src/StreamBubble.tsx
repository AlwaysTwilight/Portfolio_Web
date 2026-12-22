import { useEffect, useMemo, useState } from 'react'

/** LLM-style speech bubble: reveals its text word by word with a caret. */
export function StreamBubble({ text, className = 'avatar-bubble' }: { text: string; className?: string }) {
  const words = useMemo(() => text.split(' '), [text])
  const [n, setN] = useState(0)
  useEffect(() => {
    const id = window.setInterval(() => setN(v => {
      if (v >= words.length) { window.clearInterval(id); return v }
      return v + 1
    }), 60)
    return () => window.clearInterval(id)
  }, [words])
  return (
    <div className={className}>
      <span className="avatar-bubble-tag"><i />raj.ai</span>
      <span aria-hidden>{words.slice(0, n).join(' ')}{n < words.length && <span className="avatar-caret">▍</span>}</span>
      <span className="sr-only" role="status">{text}</span>
    </div>
  )
}
