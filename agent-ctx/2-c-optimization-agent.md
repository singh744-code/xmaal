# Task 2-c: Optimize the Model Detail API for Speed

## Agent: Optimization Agent

## Summary

Optimized `/api/models/[id]/route.ts` to dramatically reduce response time for model detail requests that fetch from multiple source sites.

## Changes Made

### 1. Per-Site Rate Limiting
- **Before**: Single global `lastRequestTime` variable — fetching from site A caused a 2.5s delay before site B could be fetched
- **After**: `Map<string, number>` (`lastRequestTimes`) — each site has its own independent timer
- **Impact**: Enables true parallel fetching across different sites

### 2. Parallel Fetching with `Promise.allSettled`
- **Before**: Sequential `for...of` with `await` — 4 sources took 10-17 seconds
- **After**: `Promise.allSettled()` fetches all sources simultaneously
- **Impact**: Response time reduced to ~3s (limited by slowest single site, not sum of all sites)
- **Error handling**: `status === 'fulfilled'` checks skip failed fetches gracefully

### 3. Stale-While-Revalidate Caching
- **Before**: Cache blocked while refreshing — stale cache was ignored
- **After**: 
  - If cache exists (any age), return it immediately
  - If cache is stale (≥ 20min TTL), fire `revalidateInBackground()` as fire-and-forget
  - Background revalidation updates cache silently; next request gets fresh data
  - Added `fromCache` and `stale` flags to response for debugging
- **Impact**: Returning users get instant responses; fresh data is fetched asynchronously

### 4. Cache TTL
- Changed from 15 minutes to 20 minutes per requirements

### 5. Preserved
- All 5 HTML parsing patterns unchanged
- ZAI SDK still used for all page fetching
- All existing response shapes maintained (with added optional fields)
