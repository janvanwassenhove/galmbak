import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { COLORS, SHAPES } from './lib/types'

const ICONS = {
  songs: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  party: 'M4 20l5-13 8 8-13 5zM14 4c1 1 1 2 0 3M20 10c-1-1-2-1-3 0M18 3l-1 3M21 6l-3 1',
  settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  plus: 'M12 5v14M5 12h14', play: 'M8 5l11 7-11 7z', pause: 'M8 5v14M16 5v14', dice: 'M5 5h14v14H5zM9 9h.01M15 15h.01M15 9h.01M9 15h.01',
  tv: 'M3 5h18v12H3zM8 21h8M12 17v4', full: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', check: 'M5 12l5 5 9-10', close: 'M6 6l12 12M18 6L6 18',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', back: 'M15 5l-7 7 7 7', mic: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v4',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5', skip: 'M5 5l9 7-9 7zM18 5v14', again: 'M4 12a8 8 0 1 0 3-6M4 4v4h4', trophy: 'M8 4h8v6a4 4 0 0 1-8 0zM8 6H4c0 3 2 5 4 5M16 6h4c0 3-2 5-4 5M12 14v4M8 21h8',
}
export type IconName = keyof typeof ICONS
export const Icon = ({ name }: { name: IconName }) =>
  <svg className="icon" viewBox="0 0 24 24" fill={name === 'play' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={ICONS[name]} /></svg>

/** Every colour has its own shape, so nobody needs to see the colour to know who is who. */
export const Mark = ({ color }: { color: string }) => {
  const shape = SHAPES[Math.max(0, COLORS.indexOf(color))]
  return <svg className="mark" viewBox="0 0 24 24" fill={color} aria-hidden>
    {shape === 'circle' ? <circle cx="12" cy="12" r="9" /> : <path d={{ triangle: 'M12 2l11 19H1z', square: 'M3 3h18v18H3z', diamond: 'M12 1l11 11-11 11L1 12z' }[shape]} />}
  </svg>
}

/** The browser's own dialog: keeps the keyboard inside, closes on Escape, gives the focus back. */
export function Dialog({ label, className = '', onClose, children, alert = false }: { label: string; className?: string; onClose(): void; children: ReactNode; alert?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const since = useRef(0)
  // A layout effect, because its clean-up still finds the dialog on the page: only then does
  // closing it give the keyboard back to where it was.
  useLayoutEffect(() => {
    const d = ref.current!, before = document.activeElement as HTMLElement | null
    since.current = performance.now()
    if (!d.open) d.showModal()
    d.querySelector<HTMLElement>('[data-first]')?.focus()
    return () => { d.close(); before?.focus({ preventScroll: true }) }
  }, [])
  // The very Escape that opened a dialog must not close it again.
  const leave = () => { if (performance.now() - since.current > 250) onClose(); else if (!ref.current!.open) ref.current!.showModal() }
  return <dialog ref={ref} className={`card ${className}`} aria-label={label} role={alert ? 'alertdialog' : undefined}
    onCancel={e => { e.preventDefault(); leave() }} onClose={leave} onKeyDown={e => e.stopPropagation()} onClick={e => { if (e.target === ref.current) onClose() }}>
    <div className="card-in">{children}</div></dialog>
}

export function Tabs<T extends string>({ label, tabs, at, onAt }: { label: string; tabs: [T, string][]; at: T; onAt(t: T): void }) {
  const row = useRef<HTMLDivElement>(null)
  const key = (e: React.KeyboardEvent) => {
    const i = tabs.findIndex(t => t[0] === at), step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!step) return
    const next = (i + step + tabs.length) % tabs.length
    e.preventDefault(); onAt(tabs[next][0]); (row.current!.children[next] as HTMLElement).focus()
  }
  return <div className="tabs" role="tablist" aria-label={label} ref={row} onKeyDown={key}>{tabs.map(([id, name]) =>
    <button key={id} role="tab" id={`tab-${id}`} aria-selected={at === id} aria-controls={`panel-${id}`} tabIndex={at === id ? 0 : -1} onClick={() => onAt(id)}>{name}</button>)}</div>
}
export const Panel = ({ id, children }: { id: string; children: ReactNode }) => <div role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`}>{children}</div>

/** A real button that opens the file picker, so the keyboard reaches it. */
export function FilePick({ children, onFiles, disabled, ...input }: { children: ReactNode; onFiles(f: File[]): void; disabled?: boolean } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange'>) {
  const ref = useRef<HTMLInputElement>(null)
  return <><button type="button" disabled={disabled} onClick={() => ref.current!.click()}>{children}</button>
    <input {...input} ref={ref} type="file" hidden disabled={disabled} onChange={e => { const f = [...e.target.files ?? []]; e.target.value = ''; if (f.length) onFiles(f) }} /></>
}

export const Logo = () => <span className="logo"><svg viewBox="0 0 64 64" aria-hidden><defs><radialGradient id="logo-ball" cx=".35" cy=".3"><stop stopColor="#fff3c9" /><stop offset=".5" stopColor="#ffc940" /><stop offset="1" stopColor="#ff8a24" /></radialGradient></defs>
  <g transform="rotate(32 32 32)"><path d="M26 29h12l-2.6 31h-6.8z" fill="#fff" /><rect x="20" y="25" width="24" height="6" rx="3" fill="#ff5d3b" /><circle cx="32" cy="14" r="13" fill="url(#logo-ball)" /></g></svg>mITySing</span>
