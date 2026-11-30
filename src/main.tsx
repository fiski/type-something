import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router'
import './index.css'
import { purgeDeleted } from './db/entries'
import { applyFont, applyTheme, getFont, getTheme } from './lib/prefs'
import { routes } from './routes'

applyFont(getFont())
applyTheme(getTheme())
// Wipe the text of entries deleted long enough ago that nobody will undo it. Failures wait for the next visit.
purgeDeleted().catch(() => {})
const router = createBrowserRouter(routes)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
