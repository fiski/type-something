import '@testing-library/jest-dom/vitest'
import 'fake-indexeddb/auto'
import { db } from '../db/db'

beforeEach(async () => {
  await db.entries.clear()
})
