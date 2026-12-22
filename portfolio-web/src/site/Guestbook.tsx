import { useEffect, useState, type FormEvent } from 'react'
import { API_BASE } from '../usePortfolio'

type GuestNote = { note_id: string; name: string; note: string; created_at: string }

/** Visitors leave a short note; it appears once Raj approves it in the admin panel. */
export function Guestbook() {
  const [notes, setNotes] = useState<GuestNote[]>([])
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const [website, setWebsite] = useState('') // honeypot
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')

  useEffect(() => {
    let alive = true
    fetch(`${API_BASE}/guestbook`)
      .then(r => (r.ok ? r.json() : { notes: [] }))
      .then((d: { notes?: GuestNote[] }) => { if (alive) setNotes(d.notes ?? []) })
      .catch(() => {})
    return () => { alive = false }
  }, [])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (website.trim()) return
    setStatus('sending')
    try {
      const res = await fetch(`${API_BASE}/guestbook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), note: note.trim(), website }),
      })
      if (!res.ok) throw new Error()
      setStatus('sent')
      setName('')
      setNote('')
    } catch { setStatus('error') }
  }

  return (
    <div className={`guest ${notes.length ? 'guest--notes' : ''}`}>
      <div className="guest-sign">
        <h3>Sign the guest book</h3>
        {status === 'sent' ? (
          <p role="status">Thanks for signing. Your note goes up once Raj approves it.</p>
        ) : (
          <form onSubmit={submit}>
            <label className="field">Name
              <input value={name} onChange={e => setName(e.target.value)} maxLength={80} required autoComplete="name" />
            </label>
            <label className="field">Note
              <textarea value={note} onChange={e => setNote(e.target.value)} minLength={2} maxLength={280} rows={3} required />
            </label>
            <input className="honeypot" value={website} onChange={e => setWebsite(e.target.value)} tabIndex={-1} autoComplete="off" aria-hidden />
            {status === 'error' && <p className="form-error" role="alert">That didn't go through. Please try again in a minute.</p>}
            <button className="key" disabled={status === 'sending'}>{status === 'sending' ? 'Sending…' : 'Sign it'}</button>
          </form>
        )}
      </div>
      {notes.length > 0 && (
        <ul className="notes">
          {notes.map(n => <li key={n.note_id}><p>{n.note}</p><span>{n.name}</span></li>)}
        </ul>
      )}
    </div>
  )
}
