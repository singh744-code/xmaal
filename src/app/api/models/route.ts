import { NextRequest, NextResponse } from 'next/server';
import { getSites, type SiteConfig } from '@/lib/sites';

// Dynamic site list — managed from the secret admin panel (db/sites.json)
const STREAMING_SITES: SiteConfig[] = getSites(true);

interface RawModelItem { name: string; url: string; thumbnail: string; videoCount: number; sourceId: string; sourceName: string; sourceUrl: string; sourceColor: string; }
interface MergedModelItem { id: string; name: string; thumbnail: string; totalVideoCount: number; sourceCount: number; sources: { sourceId: string; sourceName: string; modelUrl: string; videoCount: number; color: string; thumbnail: string }[]; }

const CACHE_TTL = 40 * 60 * 1000; // 40 minutes
const siteCache = new Map<string, { data: RawModelItem[]; timestamp: number }>();
const mergedCache = new Map<string, { data: MergedModelItem[]; timestamp: number }>();

// Global ZAI SDK rate limiter — prevents 429 errors
let globalLastRequestTime = 0;
const GLOBAL_SDK_INTERVAL = 1200;

async function waitForRateLimit() {
  const now = Date.now();
  const elapsed = now - globalLastRequestTime;
  if (elapsed < GLOBAL_SDK_INTERVAL) {
    await new Promise(resolve => setTimeout(resolve, GLOBAL_SDK_INTERVAL - elapsed));
  }
  globalLastRequestTime = Date.now();
}

const FETCH_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

/** Native fetch with browser headers — listing pages are static and don't need the SDK */
async function fetchHtml(url: string, timeoutMs = 10000): Promise<string | null> {
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': FETCH_UA, 'Accept': 'text/html' },
    });
    clearTimeout(t);
    if (!res.ok) return null;
    return await res.text();
  } catch { return null; }
}

/**
 * Fetch a model's detail page and extract her photo.
 * Model pages list her videos with `data-bg` poster images — the first one is the model photo.
 * Returns '' when no photo found. Results are cached in modelPhotoCache.
 */
const modelPhotoCache = new Map<string, string>(); // modelUrl -> photo url ('' = known-no-photo)
const MODEL_PHOTO_TTL = 6 * 60 * 60 * 1000; // 6h — photos basically never change

async function getModelPhoto(modelUrl: string): Promise<string> {
  const cached = modelPhotoCache.get(modelUrl);
  if (cached !== undefined) return cached;
  const html = await fetchHtml(modelUrl);
  if (!html) { modelPhotoCache.set(modelUrl, ''); return ''; }
  // posters on model pages: <a class="video lazy-bg" data-bg="..."> (webxseries/xmazaa-style)
  const dataBg = html.match(/data-bg="([^"]+)"/);
  // fallback patterns: bg-image style or an <img> in the content area
  const bgStyle = dataBg ? null : html.match(/background-image:\s*url\(['"]([^'")]+)['"]/);
  const img = dataBg ? null : html.match(/<img[^>]+src="(https?:[^"]+)"[^>]*>/);
  const photo = dataBg?.[1] || bgStyle?.[1] || img?.[1] || '';
  modelPhotoCache.set(modelUrl, photo);
  return photo;
}

/** Resolve photos for a batch of models in parallel, filling in any that are empty */
async function resolveModelPhotos(models: RawModelItem[], concurrency = 6): Promise<void> {
  const needPhoto = models.filter(m => !m.thumbnail && m.url);
  let active = 0; let idx = 0;
  await new Promise<void>(resolve => {
    const next = () => {
      if (idx >= needPhoto.length && active === 0) return resolve();
      while (active < concurrency && idx < needPhoto.length) {
        const m = needPhoto[idx++];
        active++;
        getModelPhoto(m.url)
          .then(photo => { if (photo) m.thumbnail = photo; })
          .catch(() => {})
          .finally(() => { active--; next(); });
      }
    };
    if (needPhoto.length === 0) resolve(); else next();
  });
}

let isRefreshing = false;

function extractModelsFromHtml(html: string, site: typeof STREAMING_SITES[0]): RawModelItem[] {
  const models: RawModelItem[] = [];
  const seenNames = new Set<string>();

  // Pattern 1: MXSeries-style
  const mxMatches = [...html.matchAll(
    /background-image:\s*url\('([^']+)'\);\s*"\s*href="([^"]+)">\s*<div class="bgb">\s*<h3>([^<]+)<\/h3>[\s\S]*?<span class="MCount">[\s\S]*?<\/svg>\s*(\d+)/gi
  )];
  for (const match of mxMatches) {
    const thumbnail = match[1]; const url = match[2]; const name = match[3].trim(); const videoCount = parseInt(match[4]) || 0;
    const key = name.toLowerCase().trim(); if (seenNames.has(key)) continue; seenNames.add(key);
    models.push({ name, url, thumbnail, videoCount, sourceId: site.id, sourceName: site.name, sourceUrl: site.url, sourceColor: site.color });
  }

  // Pattern 2: XMaza/WEBxSERIES-style - taxonomy-card
  const taxonomyMatches = [...html.matchAll(
    /<article[^>]*class="taxonomy-card"[^>]*>[\s\S]*?<a href="([^"]+)"[^>]*>[\s\S]*?<h2>([^<]+)<\/h2>[\s\S]*?<span class="taxonomy-count">([^<]+)<\/span>/gi
  )];
  for (const match of taxonomyMatches) {
    const url = match[1]; const name = match[2].trim(); const countText = match[3].trim(); const videoCount = parseInt(countText) || 0;
    const key = name.toLowerCase().trim(); if (seenNames.has(key)) continue; seenNames.add(key);
    const articleHtml = match[0];
    const imgMatch = articleHtml.match(/src="([^"]+)"/);
    const bgMatch = articleHtml.match(/background-image:\s*url\(['"]?([^'")\s]+)['"]?\)/);
    const thumbnail = imgMatch?.[1] || bgMatch?.[1] || '';
    models.push({ name, url, thumbnail, videoCount, sourceId: site.id, sourceName: site.name, sourceUrl: site.url, sourceColor: site.color });
  }

  // Pattern 3: WebSeries-style
  const wsMatches = [...html.matchAll(
    /background-image:\s*url\('([^']+)'\)[^>]*class="[^"]*(?:video|blk)[^"]*"[^>]*href="([^"]+)"[^>]*>[\s\S]*?<span class="name">([^<]+)<\/span>[\s\S]*?<span class="count">([^<]+)<\/span>/gi
  )];
  for (const match of wsMatches) {
    const thumbnail = match[1]; const url = match[2]; const name = match[3].trim(); const countText = match[4].trim(); const videoCount = parseInt(countText) || 0;
    const key = name.toLowerCase().trim(); if (seenNames.has(key)) continue; seenNames.add(key);
    models.push({ name, url, thumbnail, videoCount, sourceId: site.id, sourceName: site.name, sourceUrl: site.url, sourceColor: site.color });
  }

  // Pattern 4: Generic - links with model/actress names
  const genericMatches = [...html.matchAll(
    /<a[^>]*href="([^"]*(?:model|actress|pornstar|performer)[^"]*)"[^>]*>[\s\S]*?(?:<img[^>]*src="([^"]+)"[^>]*>[\s\S]*?)?<h[23][^>]*>([^<]+)<\/h[23]>[\s\S]*?(?:<span[^>]*>(\d+)[^<]*<\/span>)?/gi
  )];
  for (const match of genericMatches) {
    const url = match[1]; const thumbnail = match[2] || ''; const name = match[3].trim(); const videoCount = parseInt(match[4]) || 0;
    const key = name.toLowerCase().trim(); if (seenNames.has(key) || !name) continue; seenNames.add(key);
    models.push({ name, url, thumbnail, videoCount, sourceId: site.id, sourceName: site.name, sourceUrl: site.url, sourceColor: site.color });
  }

  return models;
}

async function scrapeModels(site: typeof STREAMING_SITES[0], retries = 1): Promise<RawModelItem[]> {
  const cached = siteCache.get(site.id);
  if (cached && cached.data.length > 0 && Date.now() - cached.timestamp < CACHE_TTL) return cached.data;

  try {
    const modelsUrl = `${site.url.replace(/\/$/, '')}${site.modelsPath || '/models/'}`;
    // Native fetch first — listing pages are static HTML, no SDK needed (faster, no 429)
    let html = await fetchHtml(modelsUrl);
    // Fall back to the SDK page_reader if native fetch is blocked
    if (!html) {
      await waitForRateLimit();
      const ZAI = (await import('z-ai-web-dev-sdk')).default;
      const zai = await ZAI.create();
      const result = await zai.functions.invoke('page_reader', { url: modelsUrl });
      html = result?.data?.html || null;
    }

    if (!html) {
      if (retries > 0) { await new Promise(resolve => setTimeout(resolve, 3000)); return scrapeModels(site, retries - 1); }
      return cached?.data || [];
    }

    const models = extractModelsFromHtml(html, site);
    if (models.length > 0) {
      // Fill in photos for models whose listing had none (fetches model pages in parallel)
      await resolveModelPhotos(models);
      siteCache.set(site.id, { data: models, timestamp: Date.now() });
    }
    else if (cached?.data && cached.data.length > 0) return cached.data;
    return models;
  } catch (error) {
    console.error(`Error scraping models from ${site.name}:`, error instanceof Error ? error.message : error);
    if (retries > 0) { await new Promise(resolve => setTimeout(resolve, 3000)); return scrapeModels(site, retries - 1); }
    return cached?.data || [];
  }
}

function mergeModels(allRaw: RawModelItem[]): MergedModelItem[] {
  const modelMap = new Map<string, MergedModelItem>();
  for (const raw of allRaw) {
    const key = raw.name.toLowerCase().trim();
    if (modelMap.has(key)) {
      const existing = modelMap.get(key)!;
      existing.totalVideoCount += raw.videoCount;
      existing.sourceCount += 1;
      existing.sources.push({ sourceId: raw.sourceId, sourceName: raw.sourceName, modelUrl: raw.url, videoCount: raw.videoCount, color: raw.sourceColor, thumbnail: raw.thumbnail });
      if (!existing.thumbnail && raw.thumbnail) existing.thumbnail = raw.thumbnail;
    } else {
      const id = raw.name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
      modelMap.set(key, { id, name: raw.name, thumbnail: raw.thumbnail, totalVideoCount: raw.videoCount, sourceCount: 1, sources: [{ sourceId: raw.sourceId, sourceName: raw.sourceName, modelUrl: raw.url, videoCount: raw.videoCount, color: raw.sourceColor, thumbnail: raw.thumbnail }] });
    }
  }
  const merged = Array.from(modelMap.values());
  merged.sort((a, b) => b.totalVideoCount - a.totalVideoCount);
  return merged;
}

/** After merging, fill any model still missing a photo from one of her source pages */
async function backfillMergedPhotos(models: MergedModelItem[]): Promise<void> {
  const missing = models.filter(m => !m.thumbnail && m.sources.some(s => s.modelUrl));
  let active = 0; let idx = 0;
  await new Promise<void>(resolve => {
    const next = () => {
      if (idx >= missing.length && active === 0) return resolve();
      while (active < 6 && idx < missing.length) {
        const m = missing[idx++];
        const modelUrl = m.sources.find(s => s.modelUrl)?.modelUrl;
        if (!modelUrl) continue;
        active++;
        getModelPhoto(modelUrl)
          .then(photo => { if (photo) { m.thumbnail = photo; } })
          .catch(() => {})
          .finally(() => { active--; next(); });
      }
    };
    if (missing.length === 0) resolve(); else next();
  });
}

/** Parallel scraping with native fetch — no stagger needed since we bypass the SDK for listings */
async function fetchFreshModelsStaggered(source?: string | null): Promise<MergedModelItem[]> {
  let sitesToScrape = STREAMING_SITES;
  if (source && source !== 'all') sitesToScrape = STREAMING_SITES.filter(s => s.id === source);

  const promises = sitesToScrape.map((site) =>
    new Promise<RawModelItem[]>(async (resolve) => {
      const data = await scrapeModels(site);
      resolve(data);
    })
  );

  const results = await Promise.allSettled(promises);
  const allRaw: RawModelItem[] = [];
  for (const result of results) {
    if (result.status === 'fulfilled') allRaw.push(...result.value);
  }
  const merged = mergeModels(allRaw);
  // Photos for models whose every source listing had no thumbnail
  await backfillMergedPhotos(merged);
  return merged;
}

async function backgroundRefresh(source?: string | null, search?: string) {
  if (isRefreshing) return;
  isRefreshing = true;
  try {
    const freshData = await fetchFreshModelsStaggered(source);
    const filtered = search ? freshData.filter(m => m.name.toLowerCase().includes(search)) : freshData;
    const cacheKey = source || 'all';
    mergedCache.set(cacheKey, { data: filtered, timestamp: Date.now() });
  } catch (error) { console.error('Background refresh failed:', error); }
  finally { isRefreshing = false; }
}

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const source = searchParams.get('source');
  const search = searchParams.get('search')?.toLowerCase();
  const fresh = searchParams.get('fresh') === 'true';
  const limitParam = searchParams.get('limit');
  const limit = limitParam !== null ? parseInt(limitParam, 10) : 60;
  const cacheKey = source || 'all';

  try {
    const cached = mergedCache.get(cacheKey);
    if (!fresh && cached && cached.data.length > 0) {
      const age = Date.now() - cached.timestamp;
      const isExpired = age >= CACHE_TTL;
      let data = cached.data;
      if (search) data = data.filter(m => m.name.toLowerCase().includes(search));
      const limited = limit > 0 ? data.slice(0, limit) : data;
      if (isExpired) backgroundRefresh(source, search).catch(() => {});
      return NextResponse.json({ success: true, count: data.length, returned: limited.length, cached: true, stale: isExpired, cacheAge: Math.round(age / 1000), sources: STREAMING_SITES.map(s => ({ id: s.id, name: s.name, url: s.url, color: s.color })), data: limited });
    }

    const mergedModels = await fetchFreshModelsStaggered(source);
    let filtered = mergedModels;
    if (search) filtered = filtered.filter(m => m.name.toLowerCase().includes(search));
    mergedCache.set(cacheKey, { data: mergedModels, timestamp: Date.now() });
    const limited = limit > 0 ? filtered.slice(0, limit) : filtered;
    return NextResponse.json({ success: true, count: filtered.length, returned: limited.length, cached: false, sources: STREAMING_SITES.map(s => ({ id: s.id, name: s.name, url: s.url, color: s.color })), data: limited });
  } catch (error) {
    console.error('Error in models API:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch models' }, { status: 500 });
  }
}
