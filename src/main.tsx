import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router'
import './index.css'
import { purgeDeleted } from './db/entries'
import { applyFont, applyTextSize, applyTheme, getFont, getTextSize, getTheme } from './lib/prefs'
import { routes } from './routes'
import { startSync } from './sync/engine'

applyFont(getFont())
applyTheme(getTheme())
applyTextSize(getTextSize())
// Wipe the text of entries deleted long enough ago that nobody will undo it. Failures wait for the next visit.
purgeDeleted().catch(() => {})
// Sync runs for the life of the page; without a key every trigger does nothing.
startSync()
const router = createBrowserRouter(routes)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
