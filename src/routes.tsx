import type { RouteObject } from 'react-router'
import { StartPage } from './pages/StartPage'

// Placeholder pages; each is replaced by its own task.
function WritePage() {
  return <h1 className="sr-only">Write</h1>
}

function HistoryPage() {
  return <h1>History</h1>
}

export const routes: RouteObject[] = [
  { path: '/', element: <StartPage /> },
  { path: '/write/:id', element: <WritePage /> },
  { path: '/history', element: <HistoryPage /> },
]
