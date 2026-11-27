import type { RouteObject } from 'react-router'
import { StartPage } from './pages/StartPage'
import { WritePage } from './pages/WritePage'

// Placeholder pages; each is replaced by its own task.
function HistoryPage() {
  return <h1>History</h1>
}

export const routes: RouteObject[] = [
  { path: '/', element: <StartPage /> },
  { path: '/write/:id', element: <WritePage /> },
  { path: '/history', element: <HistoryPage /> },
]
