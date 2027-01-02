import type { Settings } from './store'

const root = () => document.documentElement

/** Puts the display choices on the page, where the stylesheet and the canvases find them. */
export function applyLook(s: Settings) {
  root().dataset.text = s.textSize
  root().classList.toggle('contrast', s.contrast)
  root().classList.toggle('calm', s.calm || matchMedia('(prefers-reduced-motion: reduce)').matches)
}
export const isCalm = () => root().classList.contains('calm')
export const textScale = () => ({ normal: 1, large: 1.18, huge: 1.36 }[root().dataset.text ?? 'normal'] ?? 1)
