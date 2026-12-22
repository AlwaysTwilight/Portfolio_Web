import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import '@fontsource-variable/anek-latin/wdth.css'
import '@fontsource/jetbrains-mono/latin-500.css'
import './site/site.css'
import type { ChipEngine } from './chip/engine'
import { prefersReducedMotion } from './motion'
import { projectDetail, projectTeaser } from './portfolioRender'
import ReviewsCarousel from './ReviewsCarousel'
import { fetchPublicReviews, trackEvent, type Review } from './reviews'
import { injectReviewSchema } from './seo'
import { BookingCalendar } from './site/BookingCalendar'
import { ChatPanel, type SlashCommand } from './site/ChatPanel'
import { Experience, totalExperience } from './site/Experience'
import { Guestbook } from './site/Guestbook'
import { Icon } from './site/Icon'
import { Logo } from './site/Logo'
import { ProjectArt } from './site/ProjectArt'
import { normalizeCalUrl } from './site/scheduling'
import { useSiteTheme } from './site/theme'
import { EMAIL_RE, submitContact, useAssistant } from './site/useAssistant'
import { cleanProjects, usePortfolio, type ProjectCard } from './usePortfolio'

const RESUME_URL = '/Raj_Sahoo_Resume.pdf'
const SUGGESTIONS = ['What has Raj built?', 'What is he working on now?', 'Is he open to work?', 'Leave Raj a message']

export default function PortfolioPage() {
  const { portfolio, isLive } = usePortfolio()
  const { theme, toggle: toggleTheme } = useSiteTheme()
  const { profile } = portfolio
  const projects = useMemo(() => cleanProjects(portfolio.projects), [portfolio.projects])
  const skills = profile.skills ?? []
  const experience = profile.experience ?? []
  const social = profile.socialLinks ?? {}
  const scheduling = portfolio.scheduling ?? {}
  const calUrl = scheduling.enabled && scheduling.calLink ? normalizeCalUrl(scheduling.calLink) : ''
  const isOn = (id: string) => portfolio.sections?.find(s => s.id === id)?.visible !== false
  const location = profile.currentLocation || profile.location
  const [firstName, ...restName] = profile.name.split(' ')

  const chat = useAssistant({ scheduling, socialLinks: social, isLive })

  // ── Reviews ──
  const [reviews, setReviews] = useState<Review[]>([])
  const [endorsements, setEndorsements] = useState<Record<string, number>>({})
  useEffect(() => {
    let alive = true
    void fetchPublicReviews().then(d => {
      if (!alive) return
      setReviews(d.reviews)
      setEndorsements(d.endorsements)
      injectReviewSchema(d.reviews)
    })
    return () => { alive = false }
  }, [])

  // ── Chip: one 3D character that lives in the hero, then docks in the corner ──
  const engine = useRef<ChipEngine | null>(null)
  const [chipState, setChipState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const hero = useRef<HTMLElement>(null)
  const heroStage = useRef<HTMLDivElement>(null)
  const dockStage = useRef<HTMLDivElement>(null)
  const heroInput = useRef<HTMLInputElement>(null)
  const dockInput = useRef<HTMLInputElement>(null)
  const [docked, setDocked] = useState(false)
  const [dockOpen, setDockOpen] = useState(false)
  const themeRef = useRef(theme)
  themeRef.current = theme

  useEffect(() => {
    let gone = false
    void (async () => {
      try {
        const { createChip } = await import('./chip/engine')
        const e = await createChip({ reducedMotion: prefersReducedMotion(), night: themeRef.current === 'dark' })
        if (gone) { e.dispose(); return }
        engine.current = e
        setChipState('ready')
        window.setTimeout(() => e.nod(), 700)
      } catch (err) {
        // No WebGL or a failed download: the still image stays and chat works as normal.
        console.warn('Chip could not start in 3D', err)
        if (!gone) setChipState('failed')
      }
    })()
    return () => { gone = true; engine.current?.dispose(); engine.current = null }
  }, [])

  useEffect(() => {
    const el = hero.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setDocked(!e.isIntersecting), { rootMargin: '-35% 0px 0px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  useEffect(() => {
    const stage = docked ? dockStage.current : heroStage.current
    if (chipState === 'ready' && stage) engine.current?.attach(stage, docked ? 'head' : 'full')
    if (!docked) setDockOpen(false)
  }, [docked, chipState])

  useEffect(() => { engine.current?.setNight(theme === 'dark') }, [theme, chipState])
  const [celebrating, setCelebrating] = useState(false)
  useEffect(() => {
    if (!chat.cheer) return
    setCelebrating(true)
    const t = window.setTimeout(() => setCelebrating(false), 3200)
    return () => window.clearTimeout(t)
  }, [chat.cheer])
  useEffect(() => {
    engine.current?.setText(chat.input)
    engine.current?.setMood(
      chat.thinking ? 'thinking' : chat.input ? 'typing' : celebrating ? 'happy' : chat.speaking ? 'talking' : 'idle',
    )
  }, [chat.input, chat.thinking, chat.speaking, celebrating, chipState])

  const pressKey = useCallback((char: string) => engine.current?.press(char), [])

  /** Clicking Chip's keyboard types on it; clicking anywhere else on Chip says hello. */
  function clickChip(e: React.MouseEvent) {
    // Keyboard activation has no pointer position, so it just moves focus to the input.
    const hit = e.detail > 0 ? engine.current?.pick(e.clientX, e.clientY) : null
    if (hit === 'ENTER') { pressKey('Enter'); void chat.send(chat.input) } else if (hit && hit !== 'BODY') {
      const char = hit === 'SPACE' ? ' ' : hit.toLowerCase()
      pressKey(char)
      chat.setInput(v => v + char)
    } else engine.current?.nod()
    // On touch screens, focusing would throw the on-screen keyboard over Chip's own.
    if (!hit || hit === 'BODY' || !window.matchMedia('(pointer: coarse)').matches) heroInput.current?.focus({ preventScroll: true })
  }

  // Start typing anywhere in the hero and it goes to Chip.
  useEffect(() => {
    if (docked) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || !/^[a-z0-9]$/i.test(e.key)) return
      const el = document.activeElement
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || document.querySelector('dialog[open]')) return
      heroInput.current?.focus({ preventScroll: true })
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [docked])

  const openChat = useCallback(() => {
    if (docked) { setDockOpen(true); window.setTimeout(() => dockInput.current?.focus(), 60) } else heroInput.current?.focus()
  }, [docked])
  const go = useCallback((id: string) => {
    setMenu(false)
    setDockOpen(false)
    document.getElementById(id)?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }, [])
  const openResume = () => { trackEvent('resume_download'); window.open(RESUME_URL, '_blank', 'noopener') }

  const commands: SlashCommand[] = [
    { cmd: '/projects', hint: 'see the work', run: () => go('projects') },
    { cmd: '/experience', hint: 'where Raj has worked', run: () => go('experience') },
    { cmd: '/skills', hint: 'tools he uses', run: () => go('skills') },
    { cmd: '/contact', hint: 'write or book a call', run: () => go('contact') },
    { cmd: '/cv', hint: 'open the résumé', run: openResume },
  ]

  // ── Project dialog ──
  const dialog = useRef<HTMLDialogElement>(null)
  const [project, setProject] = useState<ProjectCard | null>(null)
  function openProject(p: ProjectCard) {
    setProject(p)
    trackEvent('project_click', p.title)
    dialog.current?.showModal()
  }
  function askAboutProject() {
    if (!project) return
    dialog.current?.close()
    chat.setTopic(project.title)
    chat.say(`What would you like to know about ${project.title}?`)
    openChat()
  }

  // ── Contact form ──
  const [form, setForm] = useState({ name: '', email: '', message: '' })
  const [formStatus, setFormStatus] = useState<'idle' | 'sending' | 'sent'>('idle')
  const [formError, setFormError] = useState('')
  async function submitForm(e: FormEvent) {
    e.preventDefault()
    const v = { name: form.name.trim(), email: form.email.trim(), message: form.message.trim() }
    if (!v.name) { setFormError('Please enter your name.'); return }
    if (!EMAIL_RE.test(v.email)) { setFormError('Please enter a valid email.'); return }
    if (v.message.length < 2) { setFormError('Please write a short message.'); return }
    setFormError('')
    setFormStatus('sending')
    try {
      await submitContact({ ...v, source: 'form' })
      setFormStatus('sent')
      setForm({ name: '', email: '', message: '' })
    } catch {
      setFormStatus('idle')
      setFormError(`That didn't send. Please email ${social.email || 'me'} directly instead.`)
    }
  }

  function downloadVCard() {
    const lines = [
      'BEGIN:VCARD', 'VERSION:3.0', `FN:${profile.name}`, `N:${restName.join(' ')};${firstName};;;`, `TITLE:${profile.headline}`,
      social.email && `EMAIL;TYPE=INTERNET:${social.email}`,
      social.linkedin && `URL;TYPE=LinkedIn:${social.linkedin}`,
      social.github && `URL;TYPE=GitHub:${social.github}`,
      'END:VCARD',
    ].filter(Boolean)
    const url = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/vcard' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: `${profile.name.replace(/\s+/g, '_')}.vcf` })
    a.click()
    URL.revokeObjectURL(url)
    trackEvent('vcard_download')
  }

  const [menu, setMenu] = useState(false)
  const nav = [
    ['projects', 'Projects'], ['experience', 'Experience'], ['skills', 'Skills'], ['reviews', 'Reviews'], ['resume', 'Résumé'], ['contact', 'Contact'],
  ].filter(([id]) => isOn(id) || (id === 'contact' && calUrl))
  const years = totalExperience(experience)
  const showContact = isOn('contact')
  const showCalendar = isOn('scheduling') && !!calUrl
  const detail = project && projectDetail(project)
  const poster = <img className="chip-poster" src="/models/chip/poster.webp" alt="" onError={e => { e.currentTarget.hidden = true }} />

  return (
    <div className="site">
      <a className="skip" href="#projects">Skip to projects</a>

      <header className={`nav ${docked ? 'nav--solid' : ''}`}>
        <button type="button" className="nav-home" onClick={() => window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })}>
          {profile.name}
        </button>
        <nav id="site-nav" className={menu ? 'is-open' : ''} aria-label="Sections">
          {nav.map(([id, label]) => <a key={id} href={`#${id}`} onClick={e => { e.preventDefault(); go(id) }}>{label}</a>)}
        </nav>
        <button type="button" className="icon-btn" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Turn the studio lights on' : 'Turn the studio lights off'}>
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
        </button>
        <button type="button" className="icon-btn nav-menu" onClick={() => setMenu(m => !m)} aria-expanded={menu} aria-controls="site-nav" aria-label="Menu">
          <Icon name={menu ? 'close' : 'menu'} />
        </button>
      </header>

      <main>
        <section className="hero" ref={hero} aria-label="Introduction">
          <h1 className="hero-name">
            <span className="hero-first">{firstName}</span> <span className="hero-last">{restName.join(' ')}</span>
          </h1>

          <div className="hero-chip">
            <div className="chip-stage" ref={heroStage}>{chipState !== 'ready' && poster}</div>
            <button type="button" className="chip-hit" onClick={clickChip} aria-label="Chip, Raj's assistant robot. Activate to type to it." />
          </div>

          <div className="hero-intro">
            <p className="hero-about">{profile.about}</p>
            <p className="hero-facts">
              {location}
              {profile.openToWork && <><br /><b>Open to work</b>{profile.desiredLocations?.length ? `: ${profile.desiredLocations.join(', ')}` : ''}</>}
            </p>
            <div className="row">
              <button type="button" className="key" onClick={() => go('projects')}>See projects</button>
              <a className="key key--bone" href={RESUME_URL} download="Raj_Sahoo_Resume.pdf" onClick={() => trackEvent('resume_download')}>
                <Icon name="download" /> Résumé
              </a>
            </div>
          </div>

          <div className="hero-chat">
            <ChatPanel ref={heroInput} id="chip-hero-input" chat={chat} commands={commands} suggestions={SUGGESTIONS} onKey={pressKey} />
          </div>
        </section>

        {isOn('projects') && projects.length > 0 && (
          <section id="projects" className="band">
            <h2>Things I've shipped</h2>
            <div className="projects">
              {projects.map((p, i) => {
                const t = projectTeaser(p)
                return (
                  <article key={p.id} className={`project project--${i % 6}`}>
                    <ProjectArt project={p} />
                    <h3><button type="button" onClick={() => openProject(p)}>{t.title}</button></h3>
                    <p>{t.blurb}</p>
                  </article>
                )
              })}
            </div>
          </section>
        )}

        {isOn('experience') && experience.length > 0 && (
          <section id="experience" className="band">
            <h2>{years ? `${years} of production AI` : 'Experience'}</h2>
            <Experience items={experience} />
          </section>
        )}

        <section id="resume" className="band band--tight">
          <div className="resume">
            <div>
              <h2>The one-page version</h2>
              <p>Experience, projects and stack on a single PDF, ready to forward.</p>
            </div>
            <div className="row">
              <a className="key" href={RESUME_URL} download="Raj_Sahoo_Resume.pdf" onClick={() => trackEvent('resume_download')}>
                <Icon name="download" /> Download résumé
              </a>
              <button type="button" className="key key--bone" onClick={downloadVCard}><Icon name="person" /> Save my contact</button>
            </div>
          </div>
        </section>

        {isOn('skills') && skills.length > 0 && (
          <section id="skills" className="band">
            <div className="board">
              <h2>Press a key</h2>
              <p>Chip will tell you how I've used it.</p>
              {skills.map(cat => (
                <div className="board-row" key={cat.category}>
                  <h3>{cat.category}</h3>
                  <div>
                    {cat.items.map(item => (
                      <button
                        key={item} type="button" className="key key--cap" disabled={chat.thinking}
                        onClick={() => { openChat(); void chat.send(`How has Raj used ${item} in his projects?`) }}
                      ><Logo name={item} />{item}</button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <section id="reviews" className="band">
          <div className="reviews-head">
            <h2>{reviews.length > 0 ? 'From people I’ve worked with' : 'Say something nice'}</h2>
            <a className="key key--bone" href="/review" onClick={() => trackEvent('review_start', 'portfolio')}>
              <Icon name="pen" /> Worked with me? Leave a review
            </a>
          </div>
          {reviews.length > 0 && <ReviewsCarousel reviews={reviews} endorsements={endorsements} />}
          <Guestbook />
        </section>

        {(showContact || showCalendar) && (
          <section id="contact" className="contact">
            <h2>Let's build something</h2>
            <div className="contact-grid">
              {showCalendar && (
                <div id="scheduling">
                  <BookingCalendar
                    calUrl={calUrl}
                    headline={scheduling.headline || 'Schedule a call'}
                    subtext={scheduling.subtext || "Pick a day that works and you'll get a Google Meet link automatically."}
                  />
                </div>
              )}
              {showContact && (
                <div className="write">
                  <h3>Write to me</h3>
                  {formStatus === 'sent' ? (
                    <div role="status">
                      <p>Message sent. Thanks for reaching out, I'll reply soon.</p>
                      <button className="key" type="button" onClick={() => setFormStatus('idle')}>Write another</button>
                    </div>
                  ) : (
                    <form onSubmit={submitForm} noValidate>
                      <div className="field-row">
                        <label className="field">Name
                          <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} autoComplete="name" required />
                        </label>
                        <label className="field">Email
                          <input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} autoComplete="email" required />
                        </label>
                      </div>
                      <label className="field">Message
                        <textarea rows={5} value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} required />
                      </label>
                      {formError && <p className="form-error" role="alert">{formError}</p>}
                      <button className="key" disabled={formStatus === 'sending'}>{formStatus === 'sending' ? 'Sending…' : 'Send message'}</button>
                    </form>
                  )}
                </div>
              )}
            </div>
            <footer className="foot">
              {social.email && <a href={`mailto:${social.email}`}>{social.email}</a>}
              {social.linkedin && <a href={social.linkedin} target="_blank" rel="noopener noreferrer">LinkedIn</a>}
              {social.github && <a href={social.github} target="_blank" rel="noopener noreferrer">GitHub</a>}
              <span>© {new Date().getFullYear()} {profile.name}, {location}</span>
            </footer>
          </section>
        )}
      </main>

      <div className={`dock ${docked ? 'is-on' : ''}`}>
        {dockOpen && (
          <ChatPanel
            ref={dockInput} id="chip-dock-input" chat={chat} commands={commands} suggestions={SUGGESTIONS}
            onKey={pressKey} onClose={() => { setDockOpen(false); chat.setTopic(null) }}
          />
        )}
        <button type="button" className="dock-btn" onClick={() => (dockOpen ? setDockOpen(false) : openChat())} aria-expanded={dockOpen} aria-label="Chat with Chip">
          <span className="chip-stage" ref={dockStage}>{chipState === 'failed' && poster}</span>
        </button>
      </div>

      <dialog ref={dialog} className="sheet" aria-labelledby="sheet-title" onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close() }}>
        {detail && project && (
          <div className="sheet-in">
            <button type="button" className="icon-btn sheet-close" onClick={() => dialog.current?.close()} aria-label="Close"><Icon name="close" /></button>
            <div className={`sheet-art project--${projects.indexOf(project) % 6}`}><ProjectArt project={project} /></div>
            <h2 id="sheet-title">{detail.title}</h2>
            <p>{detail.summary}</p>
            {detail.whatItDoes.length > 0 && <><h3>What it does</h3><ul>{detail.whatItDoes.map(l => <li key={l}>{l}</li>)}</ul></>}
            {detail.techStack.length > 0 && <><h3>Built with</h3><ul className="tech">{detail.techStack.map(t => <li key={t}><Logo name={t} />{t}</li>)}</ul></>}
            <button type="button" className="key" onClick={askAboutProject}>Ask Chip about this</button>
          </div>
        )}
      </dialog>
    </div>
  )
}
