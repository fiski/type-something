import type { Entry } from '../db/db'

export type Resolution = { kind: 'take-remote' } | { kind: 'keep-local' } | { kind: 'keep-both'; copy: Entry }

// `local` has unsent changes and `remote` is the server's newer copy. Never lose text:
// overwrite only when the new text starts with the old (as mergeEntries does), otherwise
// keep both. Timestamps are never consulted, since device clocks can be wrong.
export function resolve(local: Entry, remote: Entry, newId: () => string = () => crypto.randomUUID()): Resolution {
  // An edit beats a delete.
  if (remote.deletedAt !== undefined) return local.deletedAt === undefined ? { kind: 'keep-local' } : { kind: 'take-remote' }
  if (local.deletedAt !== undefined) return { kind: 'take-remote' }

  if (local.text === remote.text) {
    const remoteHasAll = (remote.finishedAt ?? 0) >= (local.finishedAt ?? 0) && remote.activeMs >= local.activeMs
    return { kind: remoteHasAll ? 'take-remote' : 'keep-local' }
  }
  if (local.text.startsWith(remote.text)) return { kind: 'keep-local' }
  if (remote.text.startsWith(local.text)) return { kind: 'take-remote' }

  const { deletedAt: _deletedAt, ...rest } = local
  return { kind: 'keep-both', copy: { ...rest, id: newId() } }
}
