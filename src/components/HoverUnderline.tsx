import type { ReactNode } from 'react'

/**
 * Words that get an underline drawn in from the left while their button is hovered or keyboard-focused. The line
 * sits under the words themselves, on every line they wrap onto, not along the bottom of the button. The button
 * needs the `group/underline` class (named, so a row's own `group` hover doesn't trigger it). `on` keeps the line drawn,
 * for the chosen option in a row.
 */
export function HoverUnderline({ children, on = false }: { children: ReactNode; on?: boolean }) {
  return (
    <span
      className={`box-decoration-clone bg-[linear-gradient(currentColor,currentColor)] ${on ? 'bg-[length:100%_1px]' : 'bg-[length:0%_1px]'} bg-[position:0_100%] bg-no-repeat transition-[background-size] duration-300 ease-out-quiet group-hover/underline:bg-[length:100%_1px] group-focus-visible/underline:bg-[length:100%_1px]`}
    >
      {children}
    </span>
  )
}
