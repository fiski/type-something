import { useCallback, useSyncExternalStore } from 'react'

/** Larger than a phone: controls sit at the window edges, the column holds only the prompt and the text. */
export const WIDE_QUERY = '(min-width: 40rem)'
/** With a mouse, controls stay gone while typing until it moves (iA-style); without one they come back on a pause. */
export const MOUSE_QUERY = '(hover: hover) and (pointer: fine)'
/** The OS asks for dark. What the System theme follows. */
export const DARK_QUERY = '(prefers-color-scheme: dark)'

/** Whether a CSS media query matches, kept current as the window changes. False where matchMedia is missing. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (typeof window.matchMedia !== 'function') return () => {}
      const list = window.matchMedia(query)
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    [query],
  )
  return useSyncExternalStore(subscribe, () => typeof window.matchMedia === 'function' && window.matchMedia(query).matches)
}
