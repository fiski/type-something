import type { ReactNode } from 'react'

/**
 * Words that get an underline drawn in from the left while their button is hovered or keyboard-focused. The line
 * sits under the words themselves, on every line they wrap onto, not along the bottom of the button. The button
 * needs the `group/underline` class (named, so a row's own `group` hover doesn't trigger it).
 */
export function HoverUnderline({ children }: { children: ReactNode }) {
  return (
    <span className="box-decoration-clone bg-[linear-gradient(currentColor,currentColor)] bg-[length:0%_1px] bg-[position:0_100%] bg-no-repeat transition-[background-size] duration-300 ease-out-quiet group-hover/underline:bg-[length:100%_1px] group-focus-visible/underline:bg-[length:100%_1px]">
      {children}
    </span>
  )
}
