# Sync between phone and desktop — design

Replaces the "Future: sync" section of `2026-11-27-type-something-design.md`.

## Intent

Start writing on the phone and finish at the desk. The owner said that sync
doesn't need to be instant ("that feels unrealistic as well"). What matters is
that what was written on one device is there when the other one opens. Every
entry should be readable on both devices, but that comes from the same
mechanism rather than being a separate goal.

## Goals

- Pair two (or more) of the owner's devices once, with no account and no sign-up.
- Changes made on one device appear on the other the next time it is opened
  or brought back to the front.
- Nothing ever overwrites text without a trace, whatever the devices' clocks say.
- The app keeps working exactly as now when offline or unpaired. Sync is
  optional and invisible until set up.

## Non-goals

- Live sync while both devices are open, or two people editing one entry.
- Accounts, email, login, password recovery.
- Sharing entries with other people.
- **Sync for other visitors.** Decided by the owner: for now sync is the
  owner's alone (see "Who can sync"). Opening it to everyone would need
  end-to-end encryption and per-space limits, and that would be a new design.
- End-to-end encryption. *My call:* with a short typed pairing code, the server
  sees the sync key at pairing time anyway, and the server is the owner's own
  Cloudflare account. Data sits in D1, which Cloudflare encrypts at rest.
- Syncing preferences (font, theme, focus, size, word count). They stay per device.

## Anti-goals

- **Losing writing.** That includes a silent overwrite, an edit dropped because
  a delete beat it, or a pull that clobbers what's open in the editor.
- A sign-up wall, a nag to pair, or a sync spinner or status in the writing view.
- Sync errors interrupting writing. Failures are retried quietly, and the only
  place they show is the sync page.

## Constraints

- Hosting is a Cloudflare Worker (`wrangler.jsonc`) serving `dist/` as static
  assets with SPA fallback. Sync is added to this same Worker.
- Local data is IndexedDB via Dexie (`src/db/db.ts`, schema version 1).
  Entries already carry UUIDs, `updatedAt`, tombstones (`deletedAt`), and the
  text of deleted entries is blanked after 30 days.
- Device clocks can't be trusted to order edits between devices (see item 9 in
  `docs/improvements.md`). `updatedAt` stays a local, display-and-tabs value.
- iOS Safari: a page being hidden or closed gets very little time, so sending
  changes on the way out uses `fetch(..., { keepalive: true })`. A send that
  doesn't get through is retried on the next open.
- Free tier of Workers + D1 is plenty for one person's writing.

## Approaches

1. **Cloudflare Worker + D1, our own small sync API.** **Chosen by the owner.**
   One service and one deploy, the same place the app already lives, free.
   The cost is writing the sync API and pairing ourselves (roughly 150 lines
   on the server). The sync key is a bearer secret and has to be guarded like
   a password.
2. **Supabase** (the original plan). Familiar, with managed storage and access
   rules, but it's a second service and account. Its anonymous sessions are
   per device, so linking devices needs custom server code anyway.
3. **No server: share the backup file** (share sheet / AirDrop, then Import).
   Nothing to host, but it's manual every time, so it doesn't deliver "start
   on phone, finish on desktop".

## Decided by the owner

- Approach 1.
- Not instant. Changes are sent and fetched at natural moments, not live.
- **Sync is for the owner only, for now.** Other visitors keep the app as it
  is, with no sync.
- **Conflicts keep both.** If the same entry was changed on both devices before
  either synced, neither version is lost. The other device's version arrives as
  a separate entry, as the editor already does for two tabs and import does for
  backups.

## How it works

### Who can sync

- The Worker has a secret, `SYNC_SETUP_SECRET` (a `wrangler secret`, never in
  the repo). Creating a sync space needs it. This is the only step that does.
- On the first device, the sync page asks for it once: "Setup word". It is sent
  with the request that creates the space and is not stored on the device.
  Every other device joins with a pairing code and never needs it.
- *My call:* the Sync link stays visible in History for everyone, so it can be
  found on a new device. To a visitor without the setup word, the page simply
  doesn't work for them. It never asks them to sign up or to explain who they are.
- A wrong setup word is limited per IP like code claims.

### Sync space and keys

- A **sync space** is the set of devices that share entries. It is identified
  by a **sync key**: 32 random bytes, base64url, made on the device that starts
  syncing and stored on each paired device (localStorage key `ts.syncKey`).
- The server never stores the key itself, only `SHA-256(key)` as the space id.
  Every sync request sends the key as `Authorization: Bearer <key>`, and the
  Worker hashes it to find the space.

### Pairing

1. Device A (either one) opens the sync page and taps **Sync with another
   device**. If it isn't in a space yet, it creates one first:
   `POST /api/space` with a new key and the setup word. Then it asks for a
   pairing code: `POST /api/pair` with its key → `{ code, expiresAt }`.
2. A shows the code, 6 characters from an unambiguous alphabet (no 0/O/1/I/L),
   e.g. `K7M-Q4P`, valid for 10 minutes and single use.
3. Device B opens the sync page, taps **I have a code**, and types it.
   `POST /api/pair/claim { code }` → `{ key }`. The code is deleted on claim.
4. B stores the key, sends all of its entries, then fetches everything (see
   below). Entries from both devices end up on both. UUIDs don't collide.
5. *My call:* while the code is on screen, A checks every few seconds whether it
   has been claimed (`GET /api/pair/<code>` → `{ claimed }`). Only then does A
   start syncing and say so. A device that has created a space but whose code
   expired unused still counts as syncing, because the space exists and holds
   its entries. It can add a device later with a new code, or stop syncing.
   Typing someone else's code on a device that is already in a space moves it to
   the new space after "This device will switch to the other device's sync.
   Your entries come along." Its entries are sent to the new space.

Abuse limits (*my call*): claims and setup-word attempts are limited per IP
(10 per minute) with Cloudflare's rate-limiting binding. With about 10⁹ codes,
10-minute expiry and that limit, guessing is not practical.

### What the server stores (D1)

```sql
spaces  (id TEXT PRIMARY KEY,              -- sha256(sync key), hex
         nextRev INTEGER NOT NULL,          -- per-space change counter
         createdAt INTEGER NOT NULL)
entries (spaceId TEXT, id TEXT,             -- entry UUID
         rev INTEGER NOT NULL,              -- server-assigned, from spaces.nextRev
         data TEXT NOT NULL,                -- the Entry as JSON, as the client sent it
         PRIMARY KEY (spaceId, id))
pairCodes (code TEXT PRIMARY KEY, spaceId TEXT, key TEXT, expiresAt INTEGER)
```

The server orders changes with its own counter (`rev`), never with client
clocks. The server doesn't interpret entries beyond `id`. Merging happens on
the client, where the rule already lives (`mergeEntries` in `src/db/backup.ts`).

### The API

All endpoints are under `/api/sync`, on the same Worker, and need the bearer key.

- `GET /api/sync?since=<rev>` → `{ entries: [{ rev, data }], latestRev }`:
  every entry in the space changed after `since`.
- `POST /api/sync` with `{ changes: [{ data, baseRev }] }` → one result per
  change:
  - `baseRev` equals the stored `rev` (or there's no stored row and `baseRev`
    is null): stored with a new `rev` → `{ id, status: 'ok', rev }`.
  - Otherwise nothing is written → `{ id, status: 'conflict', rev, data }`,
    with the server's current copy. This is a compare-and-set. The client
    settles it.

### On the device

**What's tracked locally.** For each entry: the `rev` it was last synced at,
and a fingerprint of the entry as it was then (everything but `updatedAt`).
An entry needs sending when its fingerprint differs from the stored one, or
when it has never been synced. *My call:* a new Dexie table
(`syncState: id → { rev, fp }`) in schema version 2, plus the space's
`lastRev`, rather than new fields on `Entry`. `Entry`, exports and backups stay
unchanged. Comparing fingerprints catches every kind of local change (save,
delete, delete all, undo, import, the 30-day wipe) without touching each of
those code paths.

**When it syncs:**
- **Fetch:** on app load, and when the tab or app comes back to the front
  (`visibilitychange` visible, `pageshow`, `focus`).
- **Send:** when leaving (`visibilitychange` hidden, `pagehide`) with
  `keepalive`, after Done, and once after a quiet spell of about 30 seconds
  without saves. That way a phone left open on a page still sends.
- Each round sends first, then fetches. Only one round runs at a time.
  Offline or a failed request: try again at the next trigger, with no message
  in the writing view.

**Settling a conflict** (the server returned its copy because both changed
since the last sync). Compare the local copy *L* with the server's copy *S*:
- Same text → take whichever has more (e.g. the later `finishedAt`, the larger
  `activeMs`), send it with `baseRev = S.rev`.
- *L*'s text starts with *S*'s text (this device carried on from it) → send *L*
  with `baseRev = S.rev`.
- *S*'s text starts with *L*'s text → take *S* locally.
- Either one is a delete and the other an edit → **the edit wins** and the
  entry comes back. A delete never takes text with it.
- Otherwise → **keep both**: *S* takes the entry's id locally, and *L*
  continues as a new entry (new UUID, same `createdAt`), which is sent as new.
  This matches the editor's two-tab rule, in which this device's text moves
  to a copy.

Applying fetched entries uses the same rules against any local unsent change.
An entry with no local change is simply replaced by the fetched copy.

**The open editor.** A fetched change to the entry that's open must reach it
the same way another tab's change does today (`refresh` in
`src/pages/WritePage.tsx`). The editor's checks compare `updatedAt` values from
the local clock, so sync writes a fetched entry with a *local* `updatedAt` of
now. A pull never replaces text with unsaved keystrokes. If the editor has
unsaved changes, the entry counts as locally changed and the rules above apply.

**The 30-day wipe** blanks a tombstone's text locally and marks it dirty, so
the server copy is blanked too.

### Setup and deploy

*My calls:*
- Two D1 databases, `type-something-sync` for production and
  `type-something-sync-preview` for branch preview builds, so trying sync on a
  preview never touches real writing. Previews use the preview database through
  the `previews` block in `wrangler.jsonc`.
- The Worker creates its tables itself (`CREATE TABLE IF NOT EXISTS`, once
  per Worker instance). There are no migration files and no change to the
  Cloudflare build settings. A later schema change would add a real migration
  step.
- Creating the databases and setting `SYNC_SETUP_SECRET` happens before the
  first sync PR is merged. Claude can do it with `wrangler` if it's logged in;
  otherwise the owner runs the commands the plan lists.
- Previews get their own setup word, a plain `vars` value in the `previews`
  block (`preview`), so the production word is never typed into a preview.
  Preview data is test data only.
- Claude can't log in to Cloudflare on its own: the owner runs
  `npx wrangler login` once, then Claude creates the databases, puts their ids
  in `wrangler.jsonc`, generates the production setup word, sets it as a
  secret, and tells the owner the word.

### Screens

A **Sync** link at the bottom of History, next to Export and Import, opens
`/sync`. Nothing about sync shows in the writing view or on the start page.

```
Sync                                    Back

Not syncing.
Start on your phone, finish at your desk.

Sync with another device        I have a code
```

On the first device, **Sync with another device** first asks for the setup
word (once):

```
Setup word   [            ]   Continue
```

After **Sync with another device**:

```
Type this on your other device:

   K7M-Q4P
   Valid for 10 minutes.
```

When paired:

```
Syncing with your other devices.
Last synced 2 minutes ago.             (or: "Couldn't reach the server. Will try again.")

Add another device      Stop syncing on this device
```

**Stop syncing on this device** forgets the key and sync state. Entries stay
on the device and on the server. *My call:* there's no "delete everything from
the server" in this version.

## Testing

- The conflict rules as plain functions with table tests, including the clock
  cases (a device whose clock runs ahead or behind) and delete-vs-edit.
- The Worker with `@cloudflare/vitest-pool-workers` (D1 in-memory): pairing
  (expiry, single use, rate limit), compare-and-set, `since` paging, wrong key.
- Two simulated devices (two Dexie databases with fake-indexeddb against the
  Worker handler): phone writes → desktop opens → sees it; both edit offline →
  both versions kept; delete on one + edit on the other → text kept.
- The open-editor case: a fetched change appears in the editor when it has no
  unsaved text, and never replaces unsaved text.

## Left to the builder

- Exact route names, JSON shapes beyond the above, and paging size for `GET`.
- How the sync module is wired to the existing save, delete and import paths
  (one place that marks entries dirty is preferred over sprinkling it around).
- Copy on the sync page beyond the sketches, and its styling within the
  existing look.
- Cleanup of expired pairing codes.
- Whether the Worker gets a TypeScript entry in `src/worker/` or a separate
  folder, and how `wrangler.jsonc` and the Vite build change to include it.
