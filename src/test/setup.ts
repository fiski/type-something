import '@testing-library/jest-dom/vitest'
import 'fake-indexeddb/auto'
import { db } from '../db/db'
import { resetPersistenceRequest } from '../db/entries'
import { resetSyncForTests } from '../sync/state'

beforeEach(async () => {
  await Promise.all([db.entries.clear(), db.syncState.clear(), db.syncMeta.clear()])
  resetPersistenceRequest()
  resetSyncForTests()
})
