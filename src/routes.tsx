import type { RouteObject } from 'react-router'
import { HistoryPage } from './pages/HistoryPage'
import { StartPage } from './pages/StartPage'
import { WritePage } from './pages/WritePage'

export const routes: RouteObject[] = [
  { path: '/', element: <StartPage /> },
  { path: '/write/:id', element: <WritePage /> },
  { path: '/history', element: <HistoryPage /> },
]
