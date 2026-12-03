# Dyslexia-friendly fonts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Offer Atkinson Hyperlegible Next, Atkinson Hyperlegible Mono and Lexend as font choices, in a "For dyslexia" row next to Mono, Duo and Quattro.

**Architecture:** The font stays one stored setting (`ts.font`) applied as `data-font` on `<html>`; CSS maps each value to `--font-text`. Atkinson ships as self-hosted `.woff2` in `public/fonts/`; Lexend's Google Fonts stylesheet is injected by `applyFont` only when Lexend is chosen. `FontSwitch` gains a `showAll` mode for the settings panel; top bars stay compact.

**Tech Stack:** React 19, TypeScript, Tailwind 4, Vite + vite-plugin-pwa (Workbox), Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-03-dyslexia-fonts-design.md`

## Global Constraints

- Work on a branch `dyslexia-fonts`, not `main`.
- `FontChoice` values exactly: `'mono' | 'duo' | 'quattro' | 'atkinson' | 'atkinson-mono' | 'lexend'`. Default stays `'duo'`; storage key stays `ts.font`.
- Labels exactly: `Atkinson`, `Atkinson Mono`, `Lexend`. Row label exactly: `For dyslexia`.
- Only weights 400 and 700, upright and italic, for Atkinson. Lexend: 400 and 700 only.
- Lexend URL exactly: `https://fonts.googleapis.com/css2?family=Lexend:wght@400;700&display=swap`.
- No em-dashes in UI copy, comments or docs.
- No Microsoft/Fluent fonts anywhere.

## Review Focus

- **Reload with a dyslexia font stored:** `main.tsx` calls `applyFont(getFont())`, so a stored `lexend` must inject the Lexend link at startup. Pinned in Task 2 (`applyFont('lexend')` injects the link).
- **Switching away from a dyslexia font in the top bar:** the fourth item must disappear once a main font is picked. Pinned in Task 3.
- **Top bar and settings panel open at once:** picking Lexend in the panel must show it, selected, in the top bar. Pinned in Task 3.
- **Picking Lexend repeatedly:** must not stack duplicate `<link>` tags. Pinned in Task 2.
- **Screen reader users:** the dyslexia buttons must be findable as a named group. Pinned in Task 3 (`role="group"` named `For dyslexia`).

---

### Task 1: Atkinson font files and `@font-face` rules

**Files:**
- Create: `public/fonts/atkinson-hyperlegible-next/` (4 `.woff2` + `OFL.txt`)
- Create: `public/fonts/atkinson-hyperlegible-mono/` (4 `.woff2` + `OFL.txt`)
- Delete: `public/fonts/Atkinson Hyperlegible Next/`, `public/fonts/Atkinson Hyperlegible Mono/`, `public/fonts/Atkinson-Hyperlegible-Font-Print-and-Web-2020-0514/`, `public/fonts/.DS_Store`
- Modify: `public/fonts/fonts.css`
- Also commit: `docs/superpowers/specs/2026-12-03-dyslexia-fonts-design.md`, this plan

**Interfaces:**
- Produces: CSS font families `"Atkinson Hyperlegible Next"` and `"Atkinson Hyperlegible Mono"`, weights 400/700, styles normal/italic.

- [ ] **Step 1: Create branch** `git switch -c dyslexia-fonts`.
- [ ] **Step 2: Copy the woff2 files.** From each `.../For Professional Use Only/Web Fonts/WOFF2/` take `-Regular`, `-RegularItalic`, `-Bold`, `-BoldItalic` into the new lowercase folder, same filenames.
- [ ] **Step 3: Add `OFL.txt`** to both folders: the SIL Open Font License 1.1 text, copyright line `Copyright 2020 Braille Institute of America, Inc.` (Fetch from https://openfontlicense.org or the googlefonts Atkinson repo.)
- [ ] **Step 4: Delete the three original folders and `.DS_Store`.** Verify: `ls public/fonts` shows only `atkinson-hyperlegible-mono atkinson-hyperlegible-next fonts.css ia-writer-duo ia-writer-mono ia-writer-quattro`.
- [ ] **Step 5: Add 8 `@font-face` rules** to `public/fonts/fonts.css`, same shape as the iA ones (`font-display: swap`, woff2 only). Map Regular→400 normal, RegularItalic→400 italic, Bold→700 normal, BoldItalic→700 italic. Update the header comment to name Atkinson and its license.
- [ ] **Step 6: Verify build** `npm run build`. Expected: succeeds; `dist/fonts/atkinson-hyperlegible-next/` contains the 4 woff2 files.
- [ ] **Step 7: Commit** spec, plan, fonts and `fonts.css`: `Add Atkinson Hyperlegible Next and Mono web fonts`.

### Task 2: Font choices, CSS mapping and Lexend loading

**Files:**
- Modify: `src/lib/prefs.ts:3-6,47-49`
- Modify: `src/index.css:105-113`
- Modify: `vite.config.ts` (workbox block)
- Test: `src/lib/prefs.test.ts`

**Interfaces:**
- Consumes: font families from Task 1.
- Produces: `type FontChoice = 'mono' | 'duo' | 'quattro' | 'atkinson' | 'atkinson-mono' | 'lexend'`; exported `MAIN_FONTS: FontChoice[] = ['mono', 'duo', 'quattro']` and `DYSLEXIA_FONTS: FontChoice[] = ['atkinson', 'atkinson-mono', 'lexend']`; `applyFont(font: FontChoice): void` (unchanged signature).

- [ ] **Step 1: Write failing tests** in `src/lib/prefs.test.ts`. Add `document.head.querySelectorAll('link[data-font-link]').forEach((l) => l.remove())` to `afterEach`.

```ts
test('remembers a dyslexia font', () => {
  setFont('lexend')
  resetFontForTests()
  expect(getFont()).toBe('lexend')
})

test('applyFont lexend adds the Google Fonts link once', () => {
  applyFont('lexend')
  applyFont('lexend')
  const links = document.head.querySelectorAll('link[data-font-link="lexend"]')
  expect(links).toHaveLength(1)
  expect(links[0]).toHaveAttribute('href', 'https://fonts.googleapis.com/css2?family=Lexend:wght@400;700&display=swap')
  expect(links[0]).toHaveAttribute('rel', 'stylesheet')
  expect(document.documentElement.dataset.font).toBe('lexend')
})

test('other fonts make no request to Google', () => {
  applyFont('atkinson')
  applyFont('mono')
  expect(document.head.querySelector('link[data-font-link]')).toBeNull()
})
```

- [ ] **Step 2: Run** `npx vitest run src/lib/prefs.test.ts`. Expected: FAIL (type error / no link).
- [ ] **Step 3: Implement** in `prefs.ts`: widen `FontChoice`, define `MAIN_FONTS` and `DYSLEXIA_FONTS`, set `FONTS = [...MAIN_FONTS, ...DYSLEXIA_FONTS]`. In `applyFont`, when `font === 'lexend'` and no `link[data-font-link="lexend"]` exists, append `<link rel="stylesheet" data-font-link="lexend" href=...>` to `document.head`. Never remove it on switching away. Comment why: only Lexend pickers contact Google.
- [ ] **Step 4: Run** `npx vitest run src/lib/prefs.test.ts`. Expected: PASS.
- [ ] **Step 5: CSS** in `src/index.css`, after the quattro block:
  - `atkinson`: `"Atkinson Hyperlegible Next", ui-sans-serif, sans-serif`
  - `atkinson-mono`: `"Atkinson Hyperlegible Mono", ui-monospace, monospace`
  - `lexend`: `"Lexend", ui-sans-serif, sans-serif`
- [ ] **Step 6: Workbox runtime caching** in `vite.config.ts` `workbox`:

```ts
// Lexend comes from Google Fonts: keep it after the first load so it works offline.
runtimeCaching: [
  {
    urlPattern: /^https:\/\/fonts\.googleapis\.com\//,
    handler: 'StaleWhileRevalidate',
    options: { cacheName: 'google-fonts-css' },
  },
  {
    urlPattern: /^https:\/\/fonts\.gstatic\.com\//,
    handler: 'CacheFirst',
    options: {
      cacheName: 'google-fonts-files',
      cacheableResponse: { statuses: [0, 200] },
      expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
    },
  },
],
```

- [ ] **Step 7: Run** `npm test && npm run lint && npm run build`. Expected: all pass.
- [ ] **Step 8: Commit** `Add Atkinson, Atkinson Mono and Lexend font choices`.

### Task 3: "For dyslexia" row in the font switch

**Files:**
- Modify: `src/components/FontSwitch.tsx`
- Modify: `src/components/WritingSettings.tsx:33`
- Test: `src/components/FontSwitch.test.tsx`, `src/components/WritingSettings.test.tsx`

**Interfaces:**
- Consumes: `FontChoice`, `MAIN_FONTS`, `DYSLEXIA_FONTS`, `applyFont`, `setFont`, `useFont` from `src/lib/prefs.ts`.
- Produces: `FontSwitch({ markCurrent?: boolean, showAll?: boolean })`.

Behavior:
- `showAll` false (top bars): buttons for Mono, Duo, Quattro; if the current font is a dyslexia font, its button follows as a fourth, `aria-pressed="true"`.
- `showAll` true (settings panel): first row Mono, Duo, Quattro; below it a quiet `text-muted` "For dyslexia" label and a row of Atkinson, Atkinson Mono, Lexend inside `role="group"` with `aria-label="For dyslexia"`. The visible label is `aria-hidden` so it isn't read twice.

- [ ] **Step 1: Write failing tests** in `FontSwitch.test.tsx` (also remove `link[data-font-link]` in `afterEach`):

```ts
test('compact switch shows only the main fonts by default', () => {
  render(<FontSwitch />)
  expect(screen.queryByRole('button', { name: 'Lexend' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Atkinson' })).toBeNull()
})

test('showAll lists the dyslexia fonts in a named group', () => {
  render(<FontSwitch showAll />)
  const group = screen.getByRole('group', { name: 'For dyslexia' })
  for (const name of ['Atkinson', 'Atkinson Mono', 'Lexend'])
    expect(within(group).getByRole('button', { name })).toHaveAttribute('aria-pressed', 'false')
})

test('picking a dyslexia font in settings shows it, selected, in the top bar', async () => {
  render(
    <>
      <div data-testid="bar"><FontSwitch /></div>
      <div data-testid="panel"><FontSwitch showAll markCurrent /></div>
    </>,
  )
  await userEvent.click(within(screen.getByTestId('panel')).getByRole('button', { name: 'Atkinson Mono' }))
  expect(document.documentElement.dataset.font).toBe('atkinson-mono')
  const bar = screen.getByTestId('bar')
  expect(within(bar).getByRole('button', { name: 'Atkinson Mono' })).toHaveAttribute('aria-pressed', 'true')
  expect(within(bar).queryByRole('button', { name: 'Lexend' })).toBeNull()
})

test('picking a main font removes the extra item from the top bar', async () => {
  localStorage.setItem('ts.font', 'lexend')
  render(<FontSwitch />)
  expect(screen.getByRole('button', { name: 'Lexend' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Quattro' }))
  expect(screen.queryByRole('button', { name: 'Lexend' })).toBeNull()
})
```

In `WritingSettings.test.tsx`, extend `'font choices are in the settings'` to also assert `screen.getByRole('button', { name: 'Lexend' })` is present.

- [ ] **Step 2: Run** `npx vitest run src/components/FontSwitch.test.tsx src/components/WritingSettings.test.tsx`. Expected: new tests FAIL.
- [ ] **Step 3: Implement** in `FontSwitch.tsx`: a `LABELS: Record<FontChoice, string>` map; extract the existing button into a local `FontButton` so both rows share it (keeps `HoverUnderline` and "(current)" behavior). Compact list = `MAIN_FONTS` plus the current font when it is in `DYSLEXIA_FONTS`. `showAll` layout is a vertical stack (`flex flex-col gap-2`) of the two rows. In `WritingSettings.tsx` change to `<FontSwitch markCurrent showAll />`; its wrapping `div` drops `min-h-11 items-center` only if the two rows need it.
- [ ] **Step 4: Run** `npm test && npm run lint && npm run build`. Expected: all pass, existing FontSwitch tests unchanged and passing.
- [ ] **Step 5: Look at it.** `npm run dev`, open the write page on a wide window: top bar shows Mono Duo Quattro; open `Aa`, pick Lexend, confirm the text switches to Lexend, the top bar gains "Lexend", and picking Duo removes it. Check light and dark themes.
- [ ] **Step 6: Commit** `Show dyslexia fonts in their own row in font settings`.
