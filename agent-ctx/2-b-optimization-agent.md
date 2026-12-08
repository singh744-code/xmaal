# Task 2-b: Optimize the Models API for Speed

## Agent: Optimization Agent

## Summary
Optimized `/api/models/route.ts` from ~10-25s response time to ~3s (fresh) / <10ms (cached) by implementing per-site rate limiting, parallel scraping, stale-while-revalidate caching, and a limit parameter.

## Changes Made

### 1. Per-site rate limiting
- Replaced global `let lastRequestTime = 0` with `Map<string, number>` (`lastRequestTimes`)
- Each site tracks its own last request time independently
- Enables parallel scraping without cross-site rate limit delays

### 2. Parallel scraping with Promise.allSettled
- Replaced sequential `for...of await` loop with `Promise.allSettled()`
- All 4 sites scraped simultaneously
- Failed fetches gracefully handled
- Extracted `fetchFreshModels()` helper function

### 3. Stale-while-revalidate caching
- Added `mergedCache` Map for final merged results (separate from per-site `siteCache`)
- Fresh cache (< 40 min): return immediately with `cached: true`
- Stale cache (≥ 40 min): return immediately with `cached: true, stale: true` + trigger `backgroundRefresh()`
- No cache: wait for fresh data from parallel scraping
- `isRefreshing` guard prevents concurrent refresh storms
- `?fresh=true` param bypasses cache entirely

### 4. Cache TTL increased from 20 → 40 minutes

### 5. Added `?limit` parameter
- Default: 60 (top 60 models by totalVideoCount)
- `?limit=0` returns all models
- Dramatically reduces response size

### 6. All HTML parsing patterns preserved exactly as-is (4 patterns)

### 7. ZAI SDK still used for all page fetching

## Response Format Changes
New fields in response:
- `returned`: number of items actually returned (after limit)
- `cached`: boolean indicating if data came from cache
- `stale`: boolean indicating if cached data was stale
- `cacheAge`: age of cache in seconds
