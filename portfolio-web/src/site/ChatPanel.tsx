import { forwardRef, useEffect, useRef, type FormEvent } from 'react'
import type { Assistant } from './useAssistant'
import { ChatMarkdown, firstWords } from './ChatMarkdown'
import { Icon } from './Icon'

export type SlashCommand = { cmd: string; hint: string; run: () => void }

type Props = {
  chat: Assistant
  commands: SlashCommand[]
  suggestions: string[]
  onKey: (char: string) => void
  onClose?: () => void
  id: string
}

export const ChatPanel = forwardRef<HTMLInputElement, Props>(function ChatPanel(
  { chat, commands, suggestions, onKey, onClose, id }, inputRef,
) {
  const { messages, input, setInput, send, thinking, speaking, revealed, topic, setTopic } = chat
  const log = useRef<HTMLDivElement>(null)

  // Follow the conversation: show the question, then the start of its answer.
  useEffect(() => {
    const el = log.current
    if (!el || messages.length < 2) return
    const turns = el.querySelectorAll<HTMLElement>('[data-role="user"]')
    const last = turns[turns.length - 1]
    el.scrollTop = last ? last.offsetTop - 4 : el.scrollHeight
  }, [messages, thinking])

  const matches = input.startsWith('/') ? commands.filter(c => c.cmd.startsWith(input.trim().toLowerCase())) : []

  function submit(e: FormEvent) {
    e.preventDefault()
    onKey('Enter')
    if (input.startsWith('/') && matches[0]) { setInput(''); matches[0].run(); return }
    void send(input)
  }

  return (
    <section className="chat" aria-label="Chat with Chip, Raj's assistant">
      {onClose && (
        <header className="chat-head">
          <strong>Chip</strong>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close chat"><Icon name="close" /></button>
        </header>
      )}

      <div className="chat-log" ref={log} tabIndex={0} aria-label="Conversation">
        {messages.map((m, i) => {
          const live = i === messages.length - 1 && speaking
          return (
            <div key={i} data-role={m.role} className={`turn turn--${m.role}`}>
              {m.role === 'user' ? m.content : <ChatMarkdown text={live ? firstWords(m.content, revealed) : m.content} />}
            </div>
          )
        })}
        {thinking && <div className="turn turn--assistant turn--thinking">Thinking…</div>}
      </div>
      <div className="sr-only" role="status">
        {messages.length > 1 && messages[messages.length - 1].role === 'assistant' ? messages[messages.length - 1].content : ''}
      </div>

      {messages.length === 1 && (
        <div className="chat-suggest">
          {suggestions.map(s => <button key={s} type="button" className="chip-btn" onClick={() => void send(s)}>{s}</button>)}
        </div>
      )}

      {topic && (
        <p className="chat-topic">
          Talking about {topic}
          <button type="button" onClick={() => setTopic(null)} aria-label="Stop talking about this project"><Icon name="close" size={13} /></button>
        </p>
      )}

      {matches.length > 0 && (
        <div className="chat-commands">
          {matches.map(c => (
            <button key={c.cmd} type="button" onClick={() => { setInput(''); c.run() }}><b>{c.cmd}</b> {c.hint}</button>
          ))}
        </div>
      )}

      <form className="chat-form" onSubmit={submit}>
        <label className="sr-only" htmlFor={id}>Message Chip</label>
        <input
          id={id}
          ref={inputRef}
          value={input}
          maxLength={1000}
          autoComplete="off"
          enterKeyHint="send"
          placeholder="Type to Chip…"
          onChange={e => {
            const next = e.target.value
            if (next.length > input.length) onKey(next[next.length - 1])
            setInput(next)
          }}
        />
        <button type="submit" className="key key--coral key--icon" disabled={thinking || !input.trim()} aria-label="Send">
          <Icon name="enter" />
        </button>
      </form>
    </section>
  )
})
