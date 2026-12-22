import { useCallback, useEffect, useRef, useState } from 'react'
import { API_BASE, type Scheduling, type SocialLinks } from '../usePortfolio'
import { trackEvent } from '../reviews'
import { prefersReducedMotion } from '../motion'
import { normalizeCalUrl } from './scheduling'

export type ChatMessage = { role: 'user' | 'assistant'; content: string }
export type ContactPayload = { name: string; email: string; message: string; source: 'form' | 'chat' }

export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

export async function submitContact(payload: ContactPayload): Promise<void> {
  const res = await fetch(`${API_BASE}/contact`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) throw new Error(await res.text())
}

const GREETING = "Hi, I'm Chip, Raj's assistant. Ask me about his work, leave him a message, or book a call."

// Collecting a message for Raj happens in conversation, without calling the LLM.
type ContactFlow = { step: 'name' | 'email' | 'message'; name: string; email: string } | null

function wantsContact(text: string): boolean {
  const t = text.toLowerCase()
  return /\b(contact|reach|get in touch|email|hire|work with|message (raj|him)|(leave|send|pass|write) (raj |him )?(a |this )?(message|note)|tell raj|connect with)\b/.test(t)
    && !/\b(projects?|experience|skills?|resume|stack|tech|why|should)\b/.test(t)
}
function wantsMeeting(text: string): boolean {
  const t = text.toLowerCase()
  // "Call center" and "call recordings" are projects, not a request for a meeting.
  if (/\bcall[- ]?(cent|record|sentiment|analy)|\bprojects?\b/.test(t)) return false
  return /\b(schedule a|book|meeting|call|meet|calendar|appointment|availability|(is|when is|are) (raj|he|you) available)\b/.test(t)
}

export function useAssistant({ scheduling, socialLinks, isLive }: {
  scheduling: Scheduling
  socialLinks: SocialLinks
  isLive: boolean
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([{ role: 'assistant', content: GREETING }])
  const [input, setInput] = useState('')
  const [thinking, setThinking] = useState(false)
  const [topic, setTopic] = useState<string | null>(null)
  const [cheer, setCheer] = useState(0) // bumps when something good happens, so Chip can celebrate
  const flow = useRef<ContactFlow>(null)
  const turns = useRef(0)
  const reviewOffered = useRef(false)

  // Word-by-word reveal of the newest answer. Infinity = fully shown.
  const [revealed, setRevealed] = useState(Infinity)
  const lastIndex = useRef(0)
  const newest = messages[messages.length - 1]
  const wordCount = newest.content.split(' ').length
  useEffect(() => {
    if (messages.length - 1 === lastIndex.current) return
    lastIndex.current = messages.length - 1
    setRevealed(newest.role === 'assistant' && !prefersReducedMotion() ? 0 : Infinity)
  }, [messages, newest])
  const speaking = newest.role === 'assistant' && revealed < wordCount
  useEffect(() => {
    if (!speaking) return
    // Long answers speed up so nobody waits for the animation.
    const step = Math.max(1, Math.round(wordCount / 60))
    const id = window.setInterval(() => setRevealed(n => n + step), 45)
    return () => window.clearInterval(id)
  }, [speaking, wordCount])

  const calUrl = scheduling.enabled && scheduling.calLink ? normalizeCalUrl(scheduling.calLink) : ''

  const say = useCallback((content: string) => setMessages(prev => [...prev, { role: 'assistant', content }]), [])

  const runContactFlow = useCallback(async (msg: string) => {
    const f = flow.current
    if (!f) return
    if (/^(cancel|stop|never ?mind|quit|exit)\W*$/i.test(msg)) {
      flow.current = null
      say('No problem, nothing was sent. Ask me anything else.')
      return
    }
    if (f.step === 'name') {
      if (msg.length < 2) { say('Could you share your name so Raj knows who reached out?'); return }
      flow.current = { ...f, name: msg, step: 'email' }
      say(`Thanks, ${msg}! What's the best email to reach you at?`)
      return
    }
    if (f.step === 'email') {
      if (!EMAIL_RE.test(msg)) { say("That doesn't look like a valid email. Mind trying again?"); return }
      flow.current = { ...f, email: msg, step: 'message' }
      say('Great. What would you like to say to Raj?')
      return
    }
    if (msg.length < 2) { say("Go ahead and type your message and I'll send it along."); return }
    setThinking(true)
    try {
      await submitContact({ name: f.name, email: f.email, message: msg, source: 'chat' })
      say(`Done, I've sent your message to Raj. He'll reply to ${f.email}.${calUrl ? ` If you'd rather meet, you can also [book a call](${calUrl}).` : ''}`)
      setCheer(c => c + 1)
    } catch {
      say(`I couldn't send that just now. You can email Raj directly at ${socialLinks.email || 'his listed email'}.`)
    } finally {
      flow.current = null
      setThinking(false)
    }
  }, [calUrl, say, socialLinks.email])

  const send = useCallback(async (text: string) => {
    const msg = text.trim()
    if (!msg || thinking) return
    const history = messages.slice(1)
    setInput('')
    setMessages(prev => [...prev, { role: 'user', content: msg }])

    // Replies inside the contact flow are personal details, so they are not tracked.
    if (flow.current) { await runContactFlow(msg); return }
    trackEvent('chat_question', msg.slice(0, 120))

    if (calUrl && wantsMeeting(msg)) {
      say(`You can [book a time with Raj](${calUrl}). It checks his live calendar and sends a Google Meet link automatically.`)
      return
    }
    if (wantsContact(msg)) {
      flow.current = { step: 'name', name: '', email: '' }
      say("I'd be happy to pass a message to Raj. What's your name?")
      return
    }

    setThinking(true)
    try {
      const res = await fetch(`${API_BASE}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: msg, include_debug: false, history, active_project_title: topic }),
      })
      if (!res.ok) throw new Error(await res.text())
      let { answer } = (await res.json()) as { answer: string }
      turns.current += 1
      if (!reviewOffered.current && turns.current >= 2) {
        reviewOffered.current = true
        answer += "\n\nBy the way, if you've worked with Raj he'd really appreciate [a short review](/review?from=chat)."
      }
      say(answer)
    } catch {
      say(isLive
        ? 'Connection error. Please try again.'
        : "I'm just waking up the server (it sleeps when idle to save cost). Give me about 30 seconds and ask again.")
    } finally {
      setThinking(false)
    }
  }, [calUrl, isLive, messages, runContactFlow, say, thinking, topic])

  return { messages, input, setInput, send, say, thinking, speaking, revealed, topic, setTopic, cheer }
}

export type Assistant = ReturnType<typeof useAssistant>
