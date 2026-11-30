import '@testing-library/jest-dom/vitest'
import 'fake-indexeddb/auto'
import { db } from '../db/db'
import { resetPersistenceRequest } from '../db/entries'

beforeEach(async () => {
  await db.entries.clear()
  resetPersistenceRequest()
})
