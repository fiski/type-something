export type Env = {
  ASSETS: Fetcher
  SYNC_DB: D1Database
  PAIR_LIMITER: RateLimit
  SYNC_SETUP_SECRET: string
}
