import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from "react";
import {
  setIdleDim,
  setWordCountShown,
  setWritingPrefs,
  useFont,
  useIdleDim,
  useWordCountShown,
  useWritingPrefs,
  type FocusKind,
} from "../lib/prefs";
import { FontSwitch } from "./FontSwitch";
import { HoverUnderline } from "./HoverUnderline";
import { TextSizeSlider } from "./TextSizeSlider";
import { ThemeSwitch } from "./ThemeSwitch";

const FOCUS_KINDS: { value: FocusKind; label: string }[] = [
  { value: "typewriter", label: "Steady" },
  { value: "sentence", label: "Sentence" },
  { value: "paragraph", label: "Paragraph" },
  { value: "trail", label: "Trail" },
  { value: "pixel", label: "Pixel" },
];

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-4 last:mb-0">
      <h3 className="text-muted mb-1 text-sm">{title}</h3>
      {children}
    </section>
  );
}

/** The on/off switch that sits at the right of a heading, as for Focus and Word count. */
function Switch({
  label,
  on,
  onToggle,
}: {
  label: string;
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onToggle}
      className="group/switch -mr-1 flex min-h-11 items-center pl-4 outline-none"
    >
      <span
        aria-hidden="true"
        className={`relative h-5 w-9 rounded-full transition-colors duration-150 group-focus-visible/switch:outline-2 group-focus-visible/switch:outline-offset-2 group-focus-visible/switch:outline-fg ${
          on ? "bg-fg" : "bg-dim/40"
        }`}
      >
        <span
          className={`bg-bg absolute top-0.5 left-0.5 size-4 rounded-full transition-transform duration-150 ease-out ${
            on ? "translate-x-4" : ""
          }`}
        />
      </span>
    </button>
  );
}

/** `showTextSize`: the size slider, on the desktop only for now (phones keep the default size). */
export function WritingSettings({
  showTextSize = false,
}: {
  showTextSize?: boolean;
}) {
  const [prefs] = useWritingPrefs();
  const focusOn = prefs.focus !== "off";
  const wordCount = useWordCountShown();
  const idleDim = useIdleDim();

  return (
    <div className="text-fg">
      <Group title="Font">
        <div className="flex min-h-11 items-center">
          <FontSwitch markCurrent showAll />
        </div>
      </Group>
      {showTextSize && (
        <Group title="Size">
          <TextSizeSlider />
        </Group>
      )}
      <Group title="Theme">
        <div className="flex min-h-11 items-center">
          <ThemeSwitch />
        </div>
      </Group>
      {/* On or off is the switch's alone. The kinds only choose which focus: while it is off they stay on show,
          faded, so it is clear what turning it on brings, and picking one does not turn it on. */}
      <section className="mb-4">
        <div className="flex items-center justify-between">
          <h3 className="text-muted text-sm">Focus</h3>
          <Switch
            label="Focus"
            on={focusOn}
            onToggle={() =>
              setWritingPrefs({ focus: focusOn ? "off" : prefs.lastFocus })
            }
          />
        </div>
        <div
          role="radiogroup"
          aria-label="Focus kind"
          className={`flex flex-col transition-colors duration-150 ${focusOn ? "" : "text-muted"}`}
        >
          {FOCUS_KINDS.map(({ value, label }) => {
            const checked = prefs.lastFocus === value;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={checked}
                onClick={() =>
                  setWritingPrefs(
                    focusOn ? { focus: value } : { lastFocus: value },
                  )
                }
                className="group/underline flex min-h-11 w-full items-center justify-between text-left hover:opacity-60"
              >
                <HoverUnderline>{label}</HoverUnderline>
                <span
                  aria-hidden="true"
                  className={`transition-opacity duration-150 ${checked ? "opacity-100" : "opacity-0"}`}
                >
                  ✓
                </span>
              </button>
            );
          })}
        </div>
        <p className="text-muted mt-1 text-sm">
          Keeps the line you're typing in the middle of the screen. Sentence and
          Paragraph also dim the rest. Trail shows only the last few letters;
          Pixel turns everything else into blocks, so no one can read over your
          shoulder.
        </p>
      </section>
      <section className="mb-4">
        <div className="flex items-center justify-between">
          <h3 className="text-muted text-sm">Dim when idle</h3>
          <Switch
            label="Dim when idle"
            on={idleDim}
            onToggle={() => setIdleDim(!idleDim)}
          />
        </div>
        <p className="text-muted text-sm">
          After a quiet moment, the screen fades down to the cursor.
        </p>
      </section>
      <section>
        <div className="flex items-center justify-between">
          <h3 className="text-muted text-sm">Word count</h3>
          <Switch
            label="Word count"
            on={wordCount}
            onToggle={() => setWordCountShown(!wordCount)}
          />
        </div>
        <p className="text-muted text-sm">
          Faint, and it fades with the other controls while you type.
        </p>
      </section>
    </div>
  );
}

function useEscape(onClose: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
}

export function SettingsSheet({ onClose }: { onClose: () => void }) {
  useEscape(onClose);

  // Hold the page behind still. On iOS a swipe on a fixed sheet with nothing of its own to scroll went to the page,
  // which scrolled the text behind and could pull it down to reload. The page keeps its scroll position meanwhile.
  useEffect(() => {
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = before;
    };
  }, []);

  return (
    <div
      data-testid="scrim"
      className="animate-fade-in-quick fixed inset-0 z-10 flex items-end bg-black/20"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Writing settings"
        // With the page held still, a sheet taller than a small phone's screen scrolls itself, leaving a strip of scrim
        // above it to tap closed.
        className="animate-sheet-in bg-bg ring-edge max-h-[calc(100dvh-3rem)] w-full overflow-y-auto overscroll-contain ring-1 rounded-t-2xl px-6 pt-5 pb-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-baseline justify-between">
          <p className="text-muted">Writing settings</p>
          <button
            type="button"
            onClick={onClose}
            className="group/underline text-muted hover:text-fg"
          >
            <HoverUnderline>close</HoverUnderline>
          </button>
        </div>
        <WritingSettings />
      </div>
    </div>
  );
}

/** `clickedOn` is where the pointer went down when a click outside closed it; absent for Escape. */
export function SettingsPanel({
  onClose,
}: {
  onClose: (clickedOn?: Node) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEscape(onClose);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node))
        onClose(e.target as Node);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [onClose]);

  // Picking a dyslexia font adds an item to the top bar, which pushes the Aa button, and this panel with it, sideways
  // under the pointer. Hold the panel where it opened: after each font change, and again once a web font has loaded
  // and the bar has reflowed, shift it back by however far it moved.
  const font = useFont();
  const openedAt = useRef<number | null>(null);
  const holdInPlace = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const shift = parseFloat(el.style.marginLeft) || 0;
    const unshifted = el.getBoundingClientRect().left - shift;
    if (openedAt.current === null) openedAt.current = unshifted;
    else el.style.marginLeft = `${openedAt.current - unshifted}px`;
  }, []);
  useLayoutEffect(holdInPlace, [font, holdInPlace]);
  useEffect(() => {
    const fonts = document.fonts as FontFaceSet | undefined;
    fonts?.addEventListener("loadingdone", holdInPlace);
    return () => fonts?.removeEventListener("loadingdone", holdInPlace);
  }, [holdInPlace]);

  return (
    <div
      ref={ref}
      // Not modal: the text and the bar stay usable around it, and it closes on any click outside.
      role="dialog"
      aria-label="Writing settings"
      // Under the Aa button, its text in line with "Aa", at the bar's lower edge (the bar's py-5); full-size text again.
      className="animate-drop-in bg-bg absolute top-full -left-5 z-10 mt-5 w-80 rounded-lg px-5 py-4 text-base ring-edge shadow-[0_4px_24px_var(--color-shadow)] ring-1"
    >
      <WritingSettings showTextSize />
    </div>
  );
}

/** `onToggle` runs after each click, e.g. to give the keys back to the text. */
export function WritingToggles({ onToggle }: { onToggle?: () => void }) {
  const [prefs] = useWritingPrefs();
  const focusOn = prefs.focus !== "off";

  return (
    <div className="flex gap-3 text-sm">
      <button
        type="button"
        aria-pressed={focusOn}
        onClick={() => {
          setWritingPrefs({ focus: focusOn ? "off" : prefs.lastFocus });
          onToggle?.();
        }}
        className={`group/underline ${focusOn ? "text-fg" : "text-muted hover:text-fg"}`}
      >
        <HoverUnderline>Focus</HoverUnderline>
      </button>
    </div>
  );
}
