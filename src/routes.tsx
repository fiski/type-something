import type { RouteObject } from 'react-router'
import { HistoryPage } from './pages/HistoryPage'
import { ReadPage } from './pages/ReadPage'
import { StartPage } from './pages/StartPage'
import { SyncPage } from './pages/SyncPage'
import { WritePage } from './pages/WritePage'

export const routes: RouteObject[] = [
  { path: '/', element: <StartPage /> },
  { path: '/write/:id', element: <WritePage /> },
  { path: '/history', element: <HistoryPage /> },
  { path: '/sync', element: <SyncPage /> },
  { path: '/read/:id', element: <ReadPage /> },
]
