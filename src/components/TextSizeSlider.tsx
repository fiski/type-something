import { applyTextSize, setTextSize, TEXT_SIZES, useTextSize } from '../lib/prefs'

/** The thumb's width in px. The stops sit inset by half of it, where the thumb's centre can actually reach. */
const THUMB = 14

// A native range keeps the keyboard (arrows, Home, End) and screen readers; its own track is hidden and drawn here.
const THUMB_STYLE = [
  '[&::-webkit-slider-thumb]:size-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full',
  '[&::-webkit-slider-thumb]:bg-fg [&::-webkit-slider-thumb]:transition-transform',
  'active:[&::-webkit-slider-thumb]:scale-110',
  '[&::-moz-range-thumb]:size-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0',
  '[&::-moz-range-thumb]:bg-fg [&::-moz-range-track]:bg-transparent',
].join(' ')

/** Seven fixed sizes, a small circle at each stop. The write page re-centres the text itself when the size changes. */
export function TextSizeSlider() {
  const size = useTextSize()
  const index = TEXT_SIZES.indexOf(size)
  const last = TEXT_SIZES.length - 1

  return (
    <div className="flex min-h-11 items-center gap-3">
      <span aria-hidden="true" className="text-muted text-xs">
        A
      </span>
      <div className="relative h-5 flex-1">
        <div aria-hidden="true" className="absolute inset-y-0" style={{ left: THUMB / 2, right: THUMB / 2 }}>
          <div className="bg-muted absolute inset-x-0 top-1/2 h-px -translate-y-1/2 opacity-50" />
          {TEXT_SIZES.map((stop, i) => (
            <span
              key={stop}
              className={`absolute top-1/2 size-1.5 -translate-1/2 rounded-full ${i <= index ? 'bg-fg' : 'bg-muted'}`}
              style={{ left: `${(i / last) * 100}%` }}
            />
          ))}
        </div>
        <input
          type="range"
          min={0}
          max={last}
          step={1}
          value={index}
          aria-label="Text size"
          aria-valuetext={`${size} pixels`}
          onChange={(e) => {
            const next = TEXT_SIZES[Number(e.target.value)]
            setTextSize(next)
            applyTextSize(next)
          }}
          className={`relative block h-5 w-full cursor-pointer appearance-none bg-transparent outline-none focus-visible:[&::-webkit-slider-thumb]:ring-2 focus-visible:[&::-webkit-slider-thumb]:ring-caret ${THUMB_STYLE}`}
        />
      </div>
      <span aria-hidden="true" className="text-muted text-lg">
        A
      </span>
      <span className="text-muted w-10 text-right text-sm tabular-nums">{size}px</span>
    </div>
  )
}
