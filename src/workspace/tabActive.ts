import { createContext, useContext, useRef } from 'react'

/** True while the editor's tab is the one on screen (every open editor stays mounted). */
export const TabActiveContext = createContext(true)

const dialogOpen = () => !!document.querySelector('[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]')

/**
 * For window-level listeners (keyboard, clipboard): returns a function telling whether this editor
 * should react, i.e. its tab is on screen and no dialog covers it.
 */
export function useTabListening(): () => boolean {
  const active = useContext(TabActiveContext)
  const ref = useRef(active)
  ref.current = active
  return useRef(() => ref.current && !dialogOpen()).current
}
