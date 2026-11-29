import { useEffect, useState } from 'react'

/** Global keyboard shortcuts that the user can remap (stored locally). Editors keep their own fixed shortcuts. */
export type ShortcutId = 'palette' | 'help' | 'closeTab' | 'prevTab' | 'nextTab'

export const DEFAULTS: Record<ShortcutId, string> = {
  palette: 'Mod+K',
  help: '?',
  closeTab: 'Alt+W',
  prevTab: 'Alt+ArrowLeft',
  nextTab: 'Alt+ArrowRight',
}

const KEY = 'edavio-shortcuts'
const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform)

function load(): Partial<Record<ShortcutId, string>> {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') } catch { return {} }
}

export const getBinding = (id: ShortcutId): string => load()[id] || DEFAULTS[id]

export function setBinding(id: ShortcutId, combo: string | null) {
  const cur = load()
  if (combo && combo !== DEFAULTS[id]) cur[id] = combo
  else delete cur[id]
  try { localStorage.setItem(KEY, JSON.stringify(cur)) } catch { /* ignore */ }
  window.dispatchEvent(new Event('edavio:shortcuts-changed'))
}

/** "Mod+Shift+K" built from a keydown event, or null while only a modifier is held. */
export function comboOf(e: KeyboardEvent): string | null {
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return null
  const parts: string[] = []
  if (e.ctrlKey || e.metaKey) parts.push('Mod')
  if (e.altKey) parts.push('Alt')
  // "?" already implies Shift on most layouts
  if (e.shiftKey && e.key.length > 1) parts.push('Shift')
  parts.push(e.key.length === 1 ? e.key.toUpperCase() : e.key)
  return parts.join('+')
}

export const matches = (e: KeyboardEvent, id: ShortcutId) => comboOf(e) === getBinding(id)

export function formatCombo(combo: string): string[] {
  return combo.split('+').map((p) => (p === 'Mod' ? (isMac ? '⌘' : 'Ctrl') : p === 'ArrowLeft' ? '←' : p === 'ArrowRight' ? '→' : p === 'Alt' && isMac ? '⌥' : p))
}

export const isTypingTarget = (el: EventTarget | null) => {
  const e = el as HTMLElement | null
  return !!e && (e.tagName === 'INPUT' || e.tagName === 'TEXTAREA' || e.tagName === 'SELECT' || e.isContentEditable)
}

/** Re-renders when a binding changes. */
export function useBindingVersion(): number {
  const [v, setV] = useState(0)
  useEffect(() => {
    const f = () => setV((x) => x + 1)
    window.addEventListener('edavio:shortcuts-changed', f)
    return () => window.removeEventListener('edavio:shortcuts-changed', f)
  }, [])
  return v
}
