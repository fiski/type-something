export type Env = {
  ASSETS: Fetcher
  SYNC_DB: D1Database
  PAIR_LIMITER: RateLimit
  SYNC_SETUP_SECRET: string
  // Tests set this to control time; defaults to Date.now.
  NOW?: () => number
}
