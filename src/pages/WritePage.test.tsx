import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { db } from '../db/db'
import { deleteEntry, getEntry, newDraft, saveEntry } from '../db/entries'
import {
  resetIdleDimForTests,
  resetWordCountForTests,
  resetWritingPrefsForTests,
  setIdleDim,
  setWordCountShown,
  setWritingPrefs,
} from '../lib/prefs'
import { PROMPTS } from '../prompts/prompts'

/** Matches whichever prompt the entry was given, since a prompted entry starts with a random one. */
const anyPrompt = (text: string) => PROMPTS.some((p) => p.text === text)
import { routes } from '../routes'
import { FADE_RETURN_MS, IDLE_MS, KEYBOARD_SETTLE_MS, SAVE_DELAY_MS } from './WritePage'

const ID = '11111111-2222-4333-8444-555555555555'

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const view = render(<RouterProvider router={router} />)
  return { router, ...view }
}

// jsdom lays every caret out at the top. Start each page scrolled away from that, so a re-centre is a real scroll
// (the typewriter skips a scroll to where the page already is).
beforeEach(() => vi.stubGlobal('scrollY', 500))

afterEach(() => {
  localStorage.clear()
  resetWritingPrefsForTests()
  resetWordCountForTests()
  resetIdleDimForTests()
  vi.unstubAllGlobals()
})

const sleep = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)))

test('new free entry: empty focused canvas, nothing saved', async () => {
  renderAt(`/write/${ID}?mode=free`)
  const box = await screen.findByRole('textbox', { name: 'Write' })
  expect(box).toHaveValue('')
  expect(box).toHaveFocus()
  expect(await db.entries.count()).toBe(0)
})

test('typing autosaves after the debounce', async () => {
  renderAt(`/write/${ID}?mode=free`)
  await userEvent.type(await screen.findByRole('textbox', { name: 'Write' }), 'hello world')
  await waitFor(async () => expect((await getEntry(ID))?.text).toBe('hello world'), { timeout: 1500 })
})

test('pagehide flushes immediately, without waiting for the debounce', async () => {
  renderAt(`/write/${ID}?mode=free`)
  const box = await screen.findByRole('textbox', { name: 'Write' })
  fireEvent.change(box, { target: { value: 'abc' } })
  await sleep(50)
  expect(await getEntry(ID)).toBeUndefined()
  fireEvent(window, new Event('pagehide'))
  await sleep(50)
  expect((await getEntry(ID))?.text).toBe('abc')
})

test('hidden tab flushes immediately', async () => {
  renderAt(`/write/${ID}?mode=free`)
  fireEvent.change(await screen.findByRole('textbox', { name: 'Write' }), { target: { value: 'tab' } })
  Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
  fireEvent(document, new Event('visibilitychange'))
  await sleep(50)
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
  expect((await getEntry(ID))?.text).toBe('tab')
})

test('reloading a never-saved draft shows an empty canvas in the URL mode', async () => {
  const first = renderAt(`/write/${ID}?mode=prompted`)
  await screen.findByRole('textbox', { name: 'Write' })
  first.unmount()
  renderAt(`/write/${ID}?mode=prompted`)
  expect(await screen.findByRole('textbox', { name: 'Write' })).toHaveValue('')
  expect(screen.getByText(anyPrompt)).toBeInTheDocument()
  expect(await db.entries.count()).toBe(0)
})

test('existing entry opens with its text and the cursor at the end', async () => {
  await saveEntry({ ...newDraft('free', 1, ID), text: 'already here' })
  renderAt(`/write/${ID}`)
  const box = (await screen.findByDisplayValue('already here')) as HTMLTextAreaElement
  expect(box.selectionStart).toBe('already here'.length)
  expect(box).toHaveFocus()
})

test('tombstoned entry redirects to start', async () => {
  await saveEntry({ ...newDraft('free', 1, ID), text: 'gone' })
  await deleteEntry(ID)
  const { router } = renderAt(`/write/${ID}?mode=free`)
  await waitFor(() => expect(router.state.location.pathname).toBe('/'))
})

test('unknown id without a mode redirects to start', async () => {
  const { router } = renderAt(`/write/${ID}`)
  await waitFor(() => expect(router.state.location.pathname).toBe('/'))
})

test.each([
  ['the Done button', async () => userEvent.click(screen.getByRole('button', { name: 'Done' }))],
  ['Cmd+Enter', async () => userEvent.keyboard('{Meta>}{Enter}{/Meta}')],
  ['Ctrl+Enter', async () => userEvent.keyboard('{Control>}{Enter}{/Control}')],
])('Done via %s finishes the entry', async (_, press) => {
  renderAt(`/write/${ID}?mode=free`)
  await userEvent.type(await screen.findByRole('textbox', { name: 'Write' }), 'two words')
  await press()
  expect(await screen.findByText('You wrote 2 words in under a minute.')).toBeInTheDocument()
  await waitFor(async () => {
    const saved = await getEntry(ID)
    expect(saved?.text).toBe('two words')
    expect(saved?.finishedAt).toEqual(expect.any(Number))
    expect(saved?.activeMs).toBeGreaterThan(0)
  })
})

test('Done on a blank new draft goes back to start without saving', async () => {
  const { router } = renderAt(`/write/${ID}?mode=free`)
  await userEvent.type(await screen.findByRole('textbox', { name: 'Write' }), '   ')
  await userEvent.click(screen.getByRole('button', { name: 'Done' }))
  await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  expect(await db.entries.count()).toBe(0)
})

test('Done on an emptied saved entry tombstones it and goes to start', async () => {
  await saveEntry({ ...newDraft('free', 1, ID), text: 'x' })
  const { router } = renderAt(`/write/${ID}`)
  await userEvent.clear(await screen.findByDisplayValue('x'))
  await userEvent.click(screen.getByRole('button', { name: 'Done' }))
  await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  await waitFor(async () => expect((await getEntry(ID))?.deletedAt).toEqual(expect.any(Number)))
})

test('leaving the canvas with an emptied saved entry tombstones it', async () => {
  await saveEntry({ ...newDraft('free', 1, ID), text: 'x' })
  const { unmount } = renderAt(`/write/${ID}`)
  await userEvent.clear(await screen.findByDisplayValue('x'))
  unmount()
  await waitFor(async () => {
    const saved = await getEntry(ID)
    expect(saved?.text).toBe('')
    expect(saved?.deletedAt).toEqual(expect.any(Number))
  })
})

test('controls fade while typing and return on mouse move or a pause', async () => {
  renderAt(`/write/${ID}?mode=free`)
  const box = await screen.findByRole('textbox', { name: 'Write' })
  const controls = screen.getByTestId('controls')
  expect(controls).toHaveAttribute('data-faded', 'false')
  await userEvent.type(box, 'a')
  expect(controls).toHaveAttribute('data-faded', 'true')
  fireEvent.mouseMove(window)
  expect(controls).toHaveAttribute('data-faded', 'false')
  await userEvent.type(box, 'b')
  expect(controls).toHaveAttribute('data-faded', 'true')
  await waitFor(() => expect(controls).toHaveAttribute('data-faded', 'false'), { timeout: 2500 })
})

/** A desktop-sized window with a mouse: every media query the canvas asks about matches. */
function pretendDesktop() {
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: true, media, addEventListener() {}, removeEventListener() {} }))
}
afterEach(() => vi.unstubAllGlobals())

test('on a desktop, the controls sit in one bar and the column holds only the prompt and the text', async () => {
  pretendDesktop()
  renderAt(`/write/${ID}?mode=prompted`)
  await screen.findByRole('textbox', { name: 'Write' })
  const controls = screen.getByTestId('controls')
  for (const name of ['Duo', 'Focus', 'Writing settings', 'Nudge me', 'Done']) {
    expect(within(controls).getByRole('button', { name })).toBeInTheDocument()
  }
  const prompt = screen.getByText(anyPrompt)
  expect(controls).not.toContainElement(prompt)
  expect(within(controls).queryByRole('button', { name: 'Typewriter' })).toBeNull()
})

test('on a desktop, controls stay hidden while typing until the mouse moves', async () => {
  pretendDesktop()
  renderAt(`/write/${ID}?mode=free`)
  const box = await screen.findByRole('textbox', { name: 'Write' })
  const controls = screen.getByTestId('controls')
  await userEvent.type(box, 'a')
  expect(controls).toHaveAttribute('data-faded', 'true')
  await sleep(FADE_RETURN_MS + 200)
  expect(controls).toHaveAttribute('data-faded', 'true')
  fireEvent.mouseMove(window)
  expect(controls).toHaveAttribute('data-faded', 'false')
})

test('the canvas shows the Nudge me menu and the settings sheet', async () => {
  renderAt(`/write/${ID}?mode=prompted`)
  await screen.findByRole('textbox', { name: 'Write' })
  expect(screen.getByRole('button', { name: 'Nudge me' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Writing settings' }))
  const sheet = screen.getByRole('dialog', { name: 'Writing settings' })
  expect(within(sheet).getByRole('button', { name: 'Duo' })).toBeInTheDocument()
  await userEvent.keyboard('{Escape}')
  await userEvent.click(screen.getByRole('button', { name: 'Nudge me' }))
  await userEvent.click(screen.getByRole('button', { name: 'Hide prompt' }))
  expect(screen.queryByText(anyPrompt)).not.toBeInTheDocument()
})

test('changing settings mid-entry keeps the text and the cursor', async () => {
  renderAt(`/write/${ID}?mode=free`)
  const box = (await screen.findByRole('textbox', { name: 'Write' })) as HTMLTextAreaElement
  await userEvent.type(box, 'One. Two.')
  box.setSelectionRange(3, 3)
  await userEvent.click(screen.getByRole('button', { name: 'Writing settings' }))
  await userEvent.click(screen.getByRole('radio', { name: 'Sentence' }))
  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  const after = screen.getByRole('textbox', { name: 'Write' }) as HTMLTextAreaElement
  expect(after).toHaveValue('One. Two.')
  expect(after).toHaveFocus()
  expect(after.selectionStart).toBe(3)
  expect(document.querySelector('[data-active]')?.textContent).toBe('One. ')
})

/** The text column: the box that takes the centring padding. */
const column = (box: HTMLElement) => box.closest('.max-w-\\[66ch\\]')

test('by default the canvas is centred, on a phone with the line just below the middle', async () => {
  renderAt(`/write/${ID}?mode=free`)
  expect(column(await screen.findByRole('textbox', { name: 'Write' }))).toHaveClass('pt-[53dvh]', 'pb-[70dvh]')
})

// iOS covers the page with the keyboard without shrinking it: the column needs that much more room below the text,
// or the page cannot scroll far enough to bring the typing line up off the footer.
test('on a phone, an open keyboard adds its height to the room below the text, and the line is re-centred', async () => {
  const vv = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0 })
  vi.stubGlobal('visualViewport', vv)
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  renderAt(`/write/${ID}?mode=free`)
  const box = await screen.findByRole('textbox', { name: 'Write' })
  expect((column(box) as HTMLElement).style.paddingBottom).toBe('')
  scrollTo.mockClear()
  act(() => {
    vv.height = window.innerHeight - 300
    vv.dispatchEvent(new Event('resize'))
  })
  await sleep(KEYBOARD_SETTLE_MS + 50)
  expect((column(box) as HTMLElement).style.paddingBottom).toBe('calc(70dvh + 300px)')
  expect(scrollTo).toHaveBeenCalled()

  // iOS moves the visual viewport as the page scrolls. That must not re-pad and re-scroll, or the page bounces.
  scrollTo.mockClear()
  act(() => {
    vv.offsetTop = 120
    vv.dispatchEvent(new Event('scroll'))
  })
  await sleep(KEYBOARD_SETTLE_MS + 50)
  expect((column(box) as HTMLElement).style.paddingBottom).toBe('calc(70dvh + 300px)')
  expect(scrollTo).not.toHaveBeenCalled()

  // A suggestion bar appearing over the keys is not the keyboard changing: no re-centring.
  act(() => {
    vv.height = window.innerHeight - 340
    vv.dispatchEvent(new Event('resize'))
  })
  await sleep(KEYBOARD_SETTLE_MS + 50)
  expect((column(box) as HTMLElement).style.paddingBottom).toBe('calc(70dvh + 300px)')
  expect(scrollTo).not.toHaveBeenCalled()

  // The keyboard closing is.
  act(() => {
    vv.height = window.innerHeight
    vv.dispatchEvent(new Event('resize'))
  })
  await sleep(KEYBOARD_SETTLE_MS + 50)
  expect((column(box) as HTMLElement).style.paddingBottom).toBe('')
  expect(scrollTo).toHaveBeenCalled()
  scrollTo.mockRestore()
  vi.unstubAllGlobals()
})

// Logged on an iPhone: pulling the page down past its top (Chrome's pull-to-refresh) sends the visual viewport's
// offset below zero with no keyboard open. Read as a keyboard, it lifted the bottom bar into the text.
test('on a phone, pulling the page past its top does not lift the bottom bar', async () => {
  const vv = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0 })
  vi.stubGlobal('visualViewport', vv)
  const { container } = renderAt(`/write/${ID}?mode=free`)
  await screen.findByRole('textbox', { name: 'Write' })
  act(() => {
    vv.offsetTop = -120
    vv.dispatchEvent(new Event('scroll'))
  })
  expect(container.querySelector('footer')?.style.bottom).toBe('calc(0px + 1.5rem)')
})

test('on a desktop, the canvas is centred by default', async () => {
  pretendDesktop()
  renderAt(`/write/${ID}?mode=free`)
  expect(column(await screen.findByRole('textbox', { name: 'Write' }))).toHaveClass('pt-[45dvh]', 'pb-[55dvh]')
})

test('with focus off the canvas is not centred and typing does not scroll', async () => {
  setWritingPrefs({ focus: 'off' })
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  renderAt(`/write/${ID}?mode=free`)
  const box = await screen.findByRole('textbox', { name: 'Write' })
  expect(column(box)).not.toHaveClass('pt-[53dvh]')
  expect(screen.queryByTestId('mirror')).toBeNull()
  await userEvent.type(box, 'a')
  expect(scrollTo).not.toHaveBeenCalled()
  scrollTo.mockRestore()
})

// A scroll per keystroke fought iOS's own nudge to keep the caret in view, and the page jittered with every key.
test('typewriter scrolls when typing moves the caret to another line, not along one', async () => {
  let lineTop = 0
  const offsetTop = vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
    return this.hasAttribute('data-caret') ? lineTop : 0
  })
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  renderAt(`/write/${ID}?mode=free`)
  const box = await screen.findByRole('textbox', { name: 'Write' })
  await act(() => sleep(0))
  scrollTo.mockClear()
  lineTop = 30
  await userEvent.type(box, 'a')
  expect(scrollTo).toHaveBeenCalledTimes(1)
  scrollTo.mockClear()
  await userEvent.type(box, 'bc')
  expect(scrollTo).not.toHaveBeenCalled()
  lineTop = 60
  await userEvent.type(box, 'd')
  expect(scrollTo).toHaveBeenCalledTimes(1)
  scrollTo.mockRestore()
  offsetTop.mockRestore()
})

const instant = expect.objectContaining({ behavior: 'instant' })

test('opening an existing entry centres the caret line at once', async () => {
  await saveEntry({ ...newDraft('free', 1, ID), text: 'already here' })
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  renderAt(`/write/${ID}`)
  await screen.findByDisplayValue('already here')
  expect(scrollTo).toHaveBeenCalledWith(instant)
  scrollTo.mockRestore()
})

test('closing the settings centres the caret line again at once', async () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  renderAt(`/write/${ID}?mode=free`)
  await userEvent.type(await screen.findByRole('textbox', { name: 'Write' }), 'hello')
  await userEvent.click(screen.getByRole('button', { name: 'Writing settings' }))
  scrollTo.mockClear()
  await userEvent.click(screen.getByRole('button', { name: 'close' }))
  expect(scrollTo).toHaveBeenCalledWith(instant)
  scrollTo.mockRestore()
})

test('with focus off, opening an entry does not scroll', async () => {
  setWritingPrefs({ focus: 'off' })
  await saveEntry({ ...newDraft('free', 1, ID), text: 'already here' })
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  renderAt(`/write/${ID}`)
  await screen.findByDisplayValue('already here')
  expect(scrollTo).not.toHaveBeenCalled()
  scrollTo.mockRestore()
})

test('typewriter does not scroll on a mouse click into the text', async () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  renderAt(`/write/${ID}?mode=free`)
  const box = await screen.findByRole('textbox', { name: 'Write' })
  scrollTo.mockClear() // opening centres once, at once; the click itself must not scroll
  await userEvent.pointer({ keys: '[MouseLeft]', target: box })
  expect(scrollTo).not.toHaveBeenCalled()
  scrollTo.mockRestore()
})

test('on a desktop, the Aa button opens the settings panel and closes it again', async () => {
  pretendDesktop()
  renderAt(`/write/${ID}?mode=free`)
  await screen.findByRole('textbox', { name: 'Write' })
  const aa = screen.getByRole('button', { name: 'Writing settings' })
  await userEvent.click(aa)
  expect(screen.getByRole('dialog', { name: 'Writing settings' })).toBeInTheDocument()
  expect(screen.getByTestId('controls')).toContainElement(screen.getByRole('dialog'))
  // Anchored under the Aa button, which sits in the bar's left group, not at the far edge.
  expect(aa.parentElement).toContainElement(screen.getByRole('dialog'))
  await userEvent.click(aa)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('on a desktop, closing the panel by clicking into the text leaves the click to place the caret', async () => {
  pretendDesktop()
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  renderAt(`/write/${ID}?mode=free`)
  const box = (await screen.findByRole('textbox', { name: 'Write' })) as HTMLTextAreaElement
  await userEvent.type(box, 'hello there')
  box.setSelectionRange(2, 2)
  await userEvent.click(screen.getByRole('button', { name: 'Writing settings' }))
  scrollTo.mockClear()
  // The browser has already put the caret where the pointer went down; the panel must not move it or the text.
  box.setSelectionRange(8, 8)
  fireEvent.mouseDown(box)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(box.selectionStart).toBe(8)
  expect(scrollTo).not.toHaveBeenCalled()
  scrollTo.mockRestore()
})

test('on a desktop, the bar\'s Focus toggle hands the keys straight back to the text', async () => {
  pretendDesktop()
  setWritingPrefs({ focus: 'off' })
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  renderAt(`/write/${ID}?mode=free`)
  const box = (await screen.findByRole('textbox', { name: 'Write' })) as HTMLTextAreaElement
  await userEvent.type(box, 'abc')
  box.setSelectionRange(1, 1)
  await userEvent.click(screen.getByRole('button', { name: 'Focus' }))
  expect(box).toHaveFocus()
  expect(box.selectionStart).toBe(1)
  // Turned on, the caret's line goes to the middle at once.
  expect(scrollTo).toHaveBeenCalledWith(instant)
  await userEvent.keyboard('x')
  expect(box).toHaveValue('axbc')
  scrollTo.mockRestore()
})

test('Keep typing returns to the text; a second Done counts only the new words', async () => {
  renderAt(`/write/${ID}?mode=free`)
  await userEvent.type(await screen.findByRole('textbox', { name: 'Write' }), 'one two')
  await userEvent.click(screen.getByRole('button', { name: 'Done' }))
  expect(await screen.findByText("It's saved. You can always come back and type more.")).toBeInTheDocument()
  expect(screen.getByText('You wrote 2 words in under a minute.')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Keep typing' }))
  const box = (await screen.findByRole('textbox', { name: 'Write' })) as HTMLTextAreaElement
  expect(box).toHaveFocus()
  expect(box.selectionStart).toBe('one two'.length)
  await userEvent.type(box, ' three')
  await userEvent.click(screen.getByRole('button', { name: 'Done' }))
  expect(await screen.findByText('You added 1 word in under a minute.')).toBeInTheDocument()
  expect(screen.getByText('3 words in total.')).toBeInTheDocument()
})

test('Back to start goes to the start page', async () => {
  const { router } = renderAt(`/write/${ID}?mode=free`)
  await userEvent.type(await screen.findByRole('textbox', { name: 'Write' }), 'hello')
  await userEvent.click(screen.getByRole('button', { name: 'Done' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Back to start' }))
  await waitFor(() => expect(router.state.location.pathname).toBe('/'))
})

// Seeded just now: text last changed an hour or more ago gets a time line on the next typing at its end.
test('a stale tab picks up newer text when it regains focus instead of overwriting it', async () => {
  const t = Date.now()
  await saveEntry({ ...newDraft('free', t, ID), text: 'old' }, t)
  renderAt(`/write/${ID}`)
  await screen.findByDisplayValue('old')
  await saveEntry({ ...newDraft('free', t, ID), text: 'old plus five hundred words' }, t + 49)
  fireEvent.focus(window)
  expect(await screen.findByDisplayValue('old plus five hundred words')).toBeInTheDocument()
  await userEvent.type(screen.getByRole('textbox', { name: 'Write' }), '!')
  fireEvent(window, new Event('pagehide'))
  await waitFor(async () => expect((await getEntry(ID))!.text).toBe('old plus five hundred words!'))
})

test('a conflicting save keeps both versions', async () => {
  const t = Date.now()
  await saveEntry({ ...newDraft('free', t, ID), text: 'base' }, t)
  const { router } = renderAt(`/write/${ID}`)
  const box = await screen.findByDisplayValue('base')
  await saveEntry({ ...newDraft('free', t, ID), text: 'written elsewhere' }, t + 49)
  fireEvent.change(box, { target: { value: 'base and mine' } })
  fireEvent(window, new Event('pagehide'))
  await waitFor(async () => {
    const texts = (await db.entries.toArray()).map((e) => e.text).sort()
    expect(texts).toEqual(['base and mine', 'written elsewhere'])
  })
  expect((await getEntry(ID))!.text).toBe('written elsewhere')
  await waitFor(() => expect(router.state.location.pathname).not.toBe(`/write/${ID}`))
})

test('a failed save is reported and retried on the next chance', async () => {
  renderAt(`/write/${ID}?mode=free`)
  const box = await screen.findByRole('textbox', { name: 'Write' })
  const put = vi.spyOn(db.entries, 'put').mockRejectedValueOnce(new Error('QuotaExceededError'))
  fireEvent.change(box, { target: { value: 'precious' } })
  fireEvent(window, new Event('pagehide'))
  expect(await screen.findByText("Couldn't save. Copy your text somewhere safe.")).toBeInTheDocument()
  put.mockRestore()
  fireEvent(window, new Event('pagehide'))
  await waitFor(async () => expect((await getEntry(ID))?.text).toBe('precious'))
  await waitFor(() => expect(screen.queryByText("Couldn't save. Copy your text somewhere safe.")).not.toBeInTheDocument())
})

test('if the database cannot be read, you can still type and are told it will not be saved', async () => {
  vi.spyOn(db.entries, 'get').mockRejectedValueOnce(new Error('blocked'))
  renderAt(`/write/${ID}?mode=free`)
  expect(await screen.findByRole('textbox', { name: 'Write' })).toBeInTheDocument()
  expect(screen.getByText("Couldn't save. Copy your text somewhere safe.")).toBeInTheDocument()
})

test('persistent storage is requested on leaving after a save, not while typing', async () => {
  const persist = vi.fn().mockResolvedValue(true)
  Object.defineProperty(navigator, 'storage', { value: { persist }, configurable: true })
  renderAt(`/write/${ID}?mode=free`)
  const box = await screen.findByRole('textbox', { name: 'Write' })
  // Leaving before anything is saved: nothing to keep.
  fireEvent(window, new Event('pagehide'))
  await sleep(50)
  expect(persist).not.toHaveBeenCalled()
  await userEvent.type(box, 'words')
  await waitFor(async () => expect((await getEntry(ID))?.text).toBe('words'), { timeout: 1500 })
  expect(persist).not.toHaveBeenCalled()
  fireEvent(window, new Event('pagehide'))
  await waitFor(() => expect(persist).toHaveBeenCalledTimes(1))
})

test('persistent storage is requested on Done', async () => {
  const persist = vi.fn().mockResolvedValue(true)
  Object.defineProperty(navigator, 'storage', { value: { persist }, configurable: true })
  renderAt(`/write/${ID}?mode=free`)
  await userEvent.type(await screen.findByRole('textbox', { name: 'Write' }), 'words')
  await userEvent.click(screen.getByRole('button', { name: 'Done' }))
  await screen.findByText('You wrote 1 word in under a minute.')
  expect(persist).toHaveBeenCalled()
})

test('on a desktop, the bar does not fade out from under an open Nudge me menu', async () => {
  pretendDesktop()
  renderAt(`/write/${ID}?mode=prompted`)
  const box = await screen.findByRole('textbox', { name: 'Write' })
  const controls = screen.getByTestId('controls')
  await userEvent.click(within(controls).getByRole('button', { name: 'Nudge me' }))
  // Something else keeps the menu open and hands the keys back to the text.
  await userEvent.click(screen.getByRole('button', { name: 'Something else' }))
  expect(box).toHaveFocus()
  await userEvent.keyboard('a')
  expect(screen.getByRole('dialog', { name: 'Nudge options' })).toBeInTheDocument()
  expect(controls).toHaveAttribute('data-faded', 'false')
})

test.each([
  ['phone', () => {}],
  ['desktop', () => pretendDesktop()],
])('on a %s, History beside Done saves the text and opens the history', async (_, setup) => {
  setup()
  renderAt(`/write/${ID}?mode=free`)
  fireEvent.change(await screen.findByRole('textbox', { name: 'Write' }), { target: { value: 'kept' } })
  await userEvent.click(screen.getByRole('link', { name: 'History' }))
  expect(await screen.findByRole('heading', { name: 'History' })).toBeInTheDocument()
  await waitFor(async () => expect((await getEntry(ID))?.text).toBe('kept'))
})

test('no word count while writing unless it is turned on', async () => {
  renderAt(`/write/${ID}?mode=free`)
  const box = await screen.findByRole('textbox', { name: 'Write' })
  await userEvent.type(box, 'one two')
  expect(screen.queryByText(/\bwords?\b/)).toBeNull()
})

test.each([
  ['phone', () => {}],
  ['desktop', pretendDesktop],
])('on a %s, the word count follows the text and fades with the controls', async (_, setup) => {
  setup()
  setWordCountShown(true)
  renderAt(`/write/${ID}?mode=free`)
  const box = await screen.findByRole('textbox', { name: 'Write' })
  const count = screen.getByText('0 words')
  await userEvent.type(box, 'one')
  expect(count).toHaveTextContent('1 word')
  await userEvent.type(box, ' two three')
  expect(count).toHaveTextContent('3 words')
  expect(count.closest('[data-faded]')).toHaveAttribute('data-faded', 'true')
})

describe('synced changes', () => {
  const synced = () => window.dispatchEvent(new CustomEvent('ts:synced', { detail: { ids: [ID] } }))

  test('a synced change to the open entry shows in the editor when nothing is unsaved', async () => {
    const entry = { ...newDraft('free', Date.now() - 10_000, ID), text: 'from desk' }
    await db.entries.put({ ...entry, updatedAt: Date.now() - 10_000 })
    renderAt(`/write/${ID}`)
    const box = await screen.findByRole('textbox', { name: 'Write' })
    expect(box).toHaveValue('from desk')
    await db.entries.put({ ...entry, text: 'from phone', updatedAt: Date.now() + 1 })
    synced()
    await waitFor(() => expect(box).toHaveValue('from phone'))
  })

  test('a synced change never replaces unsaved typing', async () => {
    const entry = { ...newDraft('free', Date.now() - 10_000, ID), text: 'from desk' }
    await db.entries.put({ ...entry, updatedAt: Date.now() - 10_000 })
    renderAt(`/write/${ID}`)
    const box = await screen.findByRole('textbox', { name: 'Write' })
    fireEvent.change(box, { target: { value: 'from desk more' } })
    await db.entries.put({ ...entry, text: 'from phone', updatedAt: Date.now() + 1 })
    synced()
    await sleep(50)
    expect(box).toHaveValue('from desk more')
    const texts = async () => (await db.entries.toArray()).map((e) => e.text)
    await waitFor(async () => expect(await texts()).toContain('from desk more'), { timeout: SAVE_DELAY_MS + 1500 })
    expect(await texts()).toContain('from phone')
  })

  test('a synced change landing while a save is in flight loses neither text', async () => {
    const entry = { ...newDraft('free', Date.now() - 10_000, ID), text: 'from desk' }
    await db.entries.put({ ...entry, updatedAt: Date.now() - 10_000 })
    renderAt(`/write/${ID}`)
    const box = await screen.findByRole('textbox', { name: 'Write' })
    const real = db.transaction.bind(db)
    let once = true
    // The first save starts: sync writes the remote row and announces it before the save's own write.
    vi.spyOn(db, 'transaction').mockImplementation(((...args: unknown[]) => {
      if (!once) return (real as (...a: unknown[]) => unknown)(...args)
      once = false
      return (async () => {
        await db.entries.put({ ...entry, text: 'from phone', updatedAt: Date.now() + 1 })
        synced()
        return (real as (...a: unknown[]) => unknown)(...args)
      })()
    }) as typeof db.transaction)
    fireEvent.change(box, { target: { value: 'from desk more' } })
    const texts = async () => (await db.entries.toArray()).map((e) => e.text)
    await waitFor(async () => expect(await texts()).toContain('from desk more'), { timeout: SAVE_DELAY_MS + 1500 })
    expect(await texts()).toContain('from phone')
    vi.restoreAllMocks()
  })

  const COPY = '99999999-2222-4333-8444-555555555555'
  // What a keep-both round leaves: the other device's text under the id, this device's under a new one.
  async function keepBoth(mine: string) {
    const now = Date.now() + 1
    await db.entries.put({ ...newDraft('free', 1, ID), text: 'their words', updatedAt: now })
    await db.entries.put({ ...newDraft('free', 1, COPY), text: mine, updatedAt: now })
    window.dispatchEvent(new CustomEvent('ts:synced', { detail: { ids: [ID, COPY], moved: { [ID]: COPY } } }))
  }

  test("when a round keeps both, the editor follows this device's text to its new id", async () => {
    await db.entries.put({ ...newDraft('free', 1, ID), text: 'my words', updatedAt: Date.now() - 10_000 })
    const { router } = renderAt(`/write/${ID}`)
    await screen.findByDisplayValue('my words')
    await keepBoth('my words')
    await waitFor(() => expect(router.state.location.pathname).toBe(`/write/${COPY}`))
    expect(await screen.findByRole('textbox', { name: 'Write' })).toHaveValue('my words')
    await sleep(50)
    expect(screen.getByRole('textbox', { name: 'Write' })).toHaveValue('my words')
    expect((await db.entries.toArray()).map((e) => e.text).sort()).toEqual(['my words', 'their words'])
  })

  test('when a round keeps both, typing since then goes with the text to its new id', async () => {
    await db.entries.put({ ...newDraft('free', 1, ID), text: 'my words', updatedAt: Date.now() - 10_000 })
    const { router } = renderAt(`/write/${ID}`)
    const box = await screen.findByDisplayValue('my words')
    fireEvent.change(box, { target: { value: 'my words and more' } })
    await keepBoth('my words')
    await waitFor(() => expect(router.state.location.pathname).toBe(`/write/${COPY}`))
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Write' })).toHaveValue('my words and more'))
    fireEvent(window, new Event('pagehide'))
    await waitFor(async () =>
      expect((await db.entries.toArray()).map((e) => e.text).sort()).toEqual(['my words and more', 'their words']),
    )
    expect((await getEntry(ID))!.text).toBe('their words')
  })
})

test('a refresh that throws does not stop later saves', async () => {
  await db.entries.put({ ...newDraft('free', Date.now(), ID), text: 'start' })
  renderAt(`/write/${ID}`)
  const box = await screen.findByDisplayValue('start')
  const get = vi.spyOn(db.entries, 'get').mockImplementationOnce(() => {
    throw new Error('boom')
  })
  fireEvent.focus(window)
  await sleep(10)
  get.mockRestore()
  fireEvent.change(box, { target: { value: 'start and more' } })
  fireEvent(window, new Event('pagehide'))
  await waitFor(async () => expect((await getEntry(ID))!.text).toBe('start and more'))
})

test('after a quiet while the screen dims to the cursor, and any movement brings it back', async () => {
  renderAt(`/write/${ID}?mode=free`)
  await screen.findByRole('textbox', { name: 'Write' })
  const dim = screen.getByTestId('idle-vignette')
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  try {
    act(() => vi.advanceTimersByTime(IDLE_MS - 100))
    expect(dim).toHaveAttribute('data-shown', 'false')
    fireEvent.keyDown(window, { key: 'a' })
    act(() => vi.advanceTimersByTime(IDLE_MS - 100))
    expect(dim).toHaveAttribute('data-shown', 'false')
    act(() => vi.advanceTimersByTime(200))
    expect(dim).toHaveAttribute('data-shown', 'true')
    fireEvent.mouseMove(window)
    expect(dim).toHaveAttribute('data-shown', 'false')
  } finally {
    vi.useRealTimers()
  }
})

test('dimming when idle can be turned off', async () => {
  setIdleDim(false)
  renderAt(`/write/${ID}?mode=free`)
  await screen.findByRole('textbox', { name: 'Write' })
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  try {
    act(() => vi.advanceTimersByTime(IDLE_MS * 2))
    expect(screen.getByTestId('idle-vignette')).toHaveAttribute('data-shown', 'false')
  } finally {
    vi.useRealTimers()
  }
})

test('trail shows only the last few characters, under a vignette', async () => {
  setWritingPrefs({ focus: 'trail' })
  renderAt(`/write/${ID}?mode=free`)
  const box = await screen.findByRole('textbox', { name: 'Write' })
  await userEvent.type(box, 'Hello there')
  expect(screen.getByTestId('mirror').querySelector('[data-active]')).toHaveTextContent(/^here$/)
  expect(screen.getByTestId('trail-vignette')).toBeInTheDocument()
})

test('pixel pixelates all but the last few characters, without a vignette', async () => {
  setWritingPrefs({ focus: 'pixel' })
  renderAt(`/write/${ID}?mode=free`)
  const box = await screen.findByRole('textbox', { name: 'Write' })
  await userEvent.type(box, 'Hello there')
  const mirror = screen.getByTestId('mirror')
  expect(mirror.style.filter).toContain('#ts-pixelate')
  expect(mirror.querySelector('[data-active]')).toHaveClass('text-transparent')
  expect(screen.getByTestId('mirror-clear').querySelector('.text-fg')).toHaveTextContent(/^here$/)
  expect(screen.queryByTestId('trail-vignette')).not.toBeInTheDocument()
})

describe('resuming after a gap', () => {
  const HOUR = 60 * 60 * 1000
  const STAMP = /^Morning\.\n\n— \d\d:\d\d\n\n/

  async function openSavedAgo(ms: number) {
    const at = Date.now() - ms
    await saveEntry({ ...newDraft('free', at, ID), text: 'Morning.' }, at)
    renderAt(`/write/${ID}`)
    return (await screen.findByDisplayValue('Morning.')) as HTMLTextAreaElement
  }

  test('typing at the end after an hour adds a time line first, once', async () => {
    const box = await openSavedAgo(2 * HOUR)
    await userEvent.type(box, 'X')
    await waitFor(() => expect(box.value).toMatch(new RegExp(`${STAMP.source}X$`)))
    await userEvent.type(box, 'YZ')
    expect(box.value).toMatch(new RegExp(`${STAMP.source}XYZ$`))
    expect(box.selectionStart).toBe(box.value.length)
  })

  test('the stamped text is saved', async () => {
    const box = await openSavedAgo(2 * HOUR)
    await userEvent.type(box, 'X')
    await waitFor(async () => expect((await getEntry(ID))?.text).toMatch(new RegExp(`${STAMP.source}X$`)), {
      timeout: 1500,
    })
  })

  test('typing at the end within the hour adds no time line', async () => {
    const box = await openSavedAgo(HOUR / 2)
    await userEvent.type(box, 'X')
    expect(box.value).toBe('Morning.X')
  })

  test('typing in the middle after an hour adds no time line', async () => {
    const box = await openSavedAgo(2 * HOUR)
    await userEvent.type(box, 'X', { initialSelectionStart: 0, initialSelectionEnd: 0 })
    expect(box.value).toBe('XMorning.')
  })

  test('pressing Enter twice after a gap puts the time line before the new paragraph, not after the Enters', async () => {
    const box = await openSavedAgo(2 * HOUR)
    await userEvent.type(box, '{Enter}{Enter}T')
    await waitFor(() => expect(box.value).toMatch(/^Morning\.\n\n— \d\d:\d\d\n\nT$/))
  })

  test('with the browser editing command, the time line goes in once and the caret ends at the end', async () => {
    // jsdom has no execCommand; this one edits the textarea the way a browser does and reports it as input.
    const exec = vi.fn((_cmd: string, _ui: boolean, value: string) => {
      const el = document.activeElement as HTMLTextAreaElement
      el.setRangeText(value, el.selectionStart, el.selectionEnd, 'end')
      el.dispatchEvent(new InputEvent('input', { bubbles: true }))
      return true
    })
    Object.defineProperty(document, 'execCommand', { value: exec, configurable: true })
    try {
      const box = await openSavedAgo(2 * HOUR)
      await userEvent.type(box, 'X')
      await waitFor(() => expect(box.value).toMatch(new RegExp(`${STAMP.source}X$`)))
      await userEvent.type(box, 'YZ')
      expect(box.value).toMatch(new RegExp(`${STAMP.source}XYZ$`))
      expect(exec).toHaveBeenCalledTimes(1)
      expect(box.selectionStart).toBe(box.value.length)
    } finally {
      delete (document as { execCommand?: unknown }).execCommand
    }
  })

  test('a time line held for a composition is dropped if the composed text is gone again', async () => {
    const box = await openSavedAgo(2 * HOUR)
    fireEvent.compositionStart(box)
    fireEvent.change(box, { target: { value: 'Morning.X' } })
    fireEvent.change(box, { target: { value: 'Morning.' } })
    fireEvent.compositionEnd(box)
    await sleep(10)
    expect(box.value).toBe('Morning.')
  })

  test('a time line held for a composition that ends on leaving the text does not take the focus back', async () => {
    const box = await openSavedAgo(2 * HOUR)
    fireEvent.compositionStart(box)
    fireEvent.change(box, { target: { value: 'Morning.X' } })
    act(() => box.blur())
    fireEvent.compositionEnd(box)
    await waitFor(() => expect(box.value).toMatch(new RegExp(`${STAMP.source}X$`)))
    expect(box).not.toHaveFocus()
  })

  test('a new entry never gets a time line', async () => {
    renderAt(`/write/${ID}?mode=free`)
    const box = await screen.findByRole('textbox', { name: 'Write' })
    await userEvent.type(box, 'hi')
    expect(box).toHaveValue('hi')
  })
})
