import { NextRequest, NextResponse } from 'next/server';
import { getSites, type SiteConfig } from '@/lib/sites';

// Dynamic site list — managed from the secret admin panel (db/sites.json)
const STREAMING_SITES: SiteConfig[] = getSites(true);

interface VideoItem { id: string; title: string; url: string; thumbnail: string; duration: string; timeAgo: string; position: number; views: string; source: { id: string; name: string; url: string; color: string }; }
interface ModelSource { sourceId: string; sourceName: string; modelUrl: string; videoCount: number; color: string; thumbnail: string; }

const cache = new Map<string, { data: VideoItem[]; timestamp: number; sourceBreakdown?: Array<{ sourceId: string; sourceName: string; videoCount: number; color: string }> }>();
const CACHE_TTL = 20 * 60 * 1000;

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

function extractVideosFromHtml(html: string, site: typeof STREAMING_SITES[0]): VideoItem[] {
  const videos: VideoItem[] = [];
  const seenUrls = new Set<string>();

  const p1 = [...html.matchAll(/<a[^>]*class="video[^"]*"[^>]*?title="([^"]+)"[^>]*?href="([^"]+)"[^>]*?style="[^"]*url\(&quot;([^&]+)&quot;\)[^"]*"[^>]*?>/gi)];
  for (const match of p1) { const title = match[1].replace(/&amp;/g, '&').replace(/&#8217;/g, "'").replace(/&#8211;/g, '-'); const url = match[2]; const thumbnail = match[3]; if (seenUrls.has(url)) continue; seenUrls.add(url); const timeMatch = match[0].match(/<span class="time[^"]*">([^<]+)<\/span>/); const agoMatch = match[0].match(/<span class="ago">([^<]+)<\/span>/); const id = url.split('/').filter(Boolean).pop() || Math.random().toString(36).substring(7); videos.push({ id: `${site.id}-${id}`, title, url, thumbnail, duration: timeMatch?.[1]?.trim() || '', timeAgo: agoMatch?.[1]?.trim() || '', position: videos.length + 1, views: '', source: { id: site.id, name: site.name, url: site.url, color: site.color } }); }

  const p2 = [...html.matchAll(/<a[^>]*class="video[^"]*"[^>]*?style="[^"]*url\(&quot;([^&]+)&quot;\)[^"]*"[^>]*?title="([^"]+)"[^>]*?href="([^"]+)"[^>]*?>/gi)];
  for (const match of p2) { const thumbnail = match[1]; const title = match[2].replace(/&amp;/g, '&'); const url = match[3]; if (seenUrls.has(url)) continue; seenUrls.add(url); const timeMatch = match[0].match(/<span class="time[^"]*">([^<]+)<\/span>/); const agoMatch = match[0].match(/<span class="ago">([^<]+)<\/span>/); const id = url.split('/').filter(Boolean).pop() || Math.random().toString(36).substring(7); videos.push({ id: `${site.id}-${id}`, title, url, thumbnail, duration: timeMatch?.[1]?.trim() || '', timeAgo: agoMatch?.[1]?.trim() || '', position: videos.length + 1, views: '', source: { id: site.id, name: site.name, url: site.url, color: site.color } }); }

  const p3 = [...html.matchAll(/<a[^>]*class="[^"]*godx-box[^"]*"[^>]*?style="[^"]*background-image:\s*url\('([^']+)'\)[^"]*"[^>]*?title="([^"]+)"[^>]*?href="([^"]+)"[^>]*?>/gi)];
  for (const match of p3) { const thumbnail = match[1]; const title = match[2].replace(/&amp;/g, '&'); const url = match[3]; if (seenUrls.has(url)) continue; seenUrls.add(url); const clockMatch = match[0].match(/<span class="clock">([^<]+)<\/span>/); const timeDivMatch = match[0].match(/<div class="time[^"]*">([^<]+)<\/div>/); const id = url.split('/').filter(Boolean).pop() || Math.random().toString(36).substring(7); videos.push({ id: `${site.id}-${id}`, title, url, thumbnail, duration: timeDivMatch?.[1]?.trim() || '', timeAgo: clockMatch?.[1]?.trim() || '', position: videos.length + 1, views: '', source: { id: site.id, name: site.name, url: site.url, color: site.color } }); }

  const p5 = [...html.matchAll(/<a[^>]*class="[^"]*(?:vblock|video|post)[^"]*"[^>]*?style="[^"]*background-image:\s*url\('([^']+)'\)[^"]*"[^>]*?href="([^"]+)"[^>]*?title="([^"]+)"[^>]*?>/gi)];
  for (const match of p5) { const thumbnail = match[1]; const url = match[2]; const title = match[3].replace(/&amp;/g, '&'); if (seenUrls.has(url)) continue; seenUrls.add(url); const clockMatch = match[0].match(/<span class="clock">([^<]+)<\/span>/); const timeDivMatch = match[0].match(/<div class="time[^"]*">([^<]+)<\/div>/); const id = url.split('/').filter(Boolean).pop() || Math.random().toString(36).substring(7); videos.push({ id: `${site.id}-${id}`, title, url, thumbnail, duration: timeDivMatch?.[1]?.trim() || '', timeAgo: clockMatch?.[1]?.trim() || '', position: videos.length + 1, views: '', source: { id: site.id, name: site.name, url: site.url, color: site.color } }); }

  const p4 = [...html.matchAll(/<a[^>]*class="video[^"]*"[^>]*?title="([^"]+)"[^>]*?href="([^"]+)"[^>]*?data-bg="([^"]+)"[^>]*?>/gi)];
  for (const match of p4) { const title = match[1].replace(/&amp;/g, '&'); const url = match[2]; const thumbnail = match[3]; if (seenUrls.has(url)) continue; seenUrls.add(url); const id = url.split('/').filter(Boolean).pop() || Math.random().toString(36).substring(7); videos.push({ id: `${site.id}-${id}`, title, url, thumbnail, duration: '', timeAgo: '', position: videos.length + 1, views: '', source: { id: site.id, name: site.name, url: site.url, color: site.color } }); }

  return videos;
}

async function fetchModelVideos(modelUrl: string, site: typeof STREAMING_SITES[0], retries = 1): Promise<VideoItem[]> {
  try {
    // Native fetch first (works on any deploy), SDK page_reader as fallback
    let html: string | null = null;
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(modelUrl, { signal: controller.signal, headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36' } });
      clearTimeout(t);
      if (res.ok) html = await res.text();
    } catch { /* SDK fallback */ }
    if (!html || html.length < 1000) {
      await waitForRateLimit();
      const ZAI = (await import('z-ai-web-dev-sdk')).default;
      const zai = await ZAI.create();
      const result = await zai.functions.invoke('page_reader', { url: modelUrl });
      html = result?.data?.html || null;
    }

    if (!html) { if (retries > 0) { await new Promise(resolve => setTimeout(resolve, 2000)); return fetchModelVideos(modelUrl, site, retries - 1); } return []; }
    return extractVideosFromHtml(html, site);
  } catch (error) {
    console.error(`Error fetching model page ${modelUrl}:`, error instanceof Error ? error.message : error);
    if (retries > 0) { await new Promise(resolve => setTimeout(resolve, 2000)); return fetchModelVideos(modelUrl, site, retries - 1); }
    return [];
  }
}

function revalidateInBackground(cacheKey: string, sources: ModelSource[]) {
  (async () => {
    try {
      const promises = sources.map((src, index) =>
        new Promise<VideoItem[]>(async (resolve) => {
          const site = STREAMING_SITES.find(s => s.id === src.sourceId);
          if (!site || !src.modelUrl) { resolve([]); return; }
          // Stagger requests
          if (index > 0) await new Promise(r => setTimeout(r, index * GLOBAL_SDK_INTERVAL));
          const data = await fetchModelVideos(src.modelUrl, site);
          resolve(data);
        })
      );

      const results = await Promise.allSettled(promises);
      const allVideos: VideoItem[] = [];
      const seenUrls = new Set<string>();
      for (const result of results) {
        if (result.status === 'fulfilled' && result.value) {
          for (const video of result.value) { if (!seenUrls.has(video.url)) { seenUrls.add(video.url); allVideos.push(video); } }
        }
      }

      allVideos.sort((a, b) => parseTimeAgo(a.timeAgo) - parseTimeAgo(b.timeAgo));
      const sourceBreakdown = sources.map(s => ({ sourceId: s.sourceId, sourceName: s.sourceName, videoCount: allVideos.filter(v => v.source.id === s.sourceId).length, color: s.color }));
      if (allVideos.length > 0) cache.set(cacheKey, { data: allVideos, timestamp: Date.now(), sourceBreakdown });
    } catch (error) { console.error('Background revalidation failed:', error instanceof Error ? error.message : error); }
  })();
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: modelId } = await params;
  const searchParams = request.nextUrl.searchParams;
  const sourcesParam = searchParams.get('sources');
  if (!sourcesParam) return NextResponse.json({ success: false, error: 'Sources parameter is required' }, { status: 400 });

  let sources: ModelSource[];
  try { sources = JSON.parse(decodeURIComponent(sourcesParam)); } catch { return NextResponse.json({ success: false, error: 'Invalid sources parameter' }, { status: 400 }); }

  // Stale-while-revalidate: return cached data immediately
  const cached = cache.get(modelId);
  if (cached) {
    const age = Date.now() - cached.timestamp;
    if (age >= CACHE_TTL) revalidateInBackground(modelId, sources);
    return NextResponse.json({
      success: true, count: cached.data.length,
      sourceBreakdown: cached.sourceBreakdown || sources.map(s => ({ sourceId: s.sourceId, sourceName: s.sourceName, videoCount: cached.data.filter(v => v.source.id === s.sourceId).length, color: s.color })),
      data: cached.data, fromCache: true, stale: age >= CACHE_TTL,
    });
  }

  // No cache — staggered parallel fetch
  try {
    const promises = sources.map((src, index) =>
      new Promise<VideoItem[]>(async (resolve) => {
        const site = STREAMING_SITES.find(s => s.id === src.sourceId);
        if (!site || !src.modelUrl) { resolve([]); return; }
        if (index > 0) await new Promise(r => setTimeout(r, index * GLOBAL_SDK_INTERVAL));
        const data = await fetchModelVideos(src.modelUrl, site);
        resolve(data);
      })
    );

    const results = await Promise.allSettled(promises);
    const allVideos: VideoItem[] = [];
    const seenUrls = new Set<string>();
    for (const result of results) {
      if (result.status === 'fulfilled' && result.value) {
        for (const video of result.value) { if (!seenUrls.has(video.url)) { seenUrls.add(video.url); allVideos.push(video); } }
      }
    }

    allVideos.sort((a, b) => parseTimeAgo(a.timeAgo) - parseTimeAgo(b.timeAgo));
    const sourceBreakdown = sources.map(s => ({ sourceId: s.sourceId, sourceName: s.sourceName, videoCount: allVideos.filter(v => v.source.id === s.sourceId).length, color: s.color }));
    if (allVideos.length > 0) cache.set(modelId, { data: allVideos, timestamp: Date.now(), sourceBreakdown });

    return NextResponse.json({ success: true, count: allVideos.length, sourceBreakdown, data: allVideos });
  } catch (error) {
    console.error('Error fetching model videos:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch model videos' }, { status: 500 });
  }
}

function parseTimeAgo(timeAgo: string): number {
  if (!timeAgo) return 99999;
  const lower = timeAgo.toLowerCase().trim();
  const minMatch = lower.match(/(\d+)\s*min/i); if (minMatch) return parseInt(minMatch[1]);
  const hrMatch = lower.match(/(\d+)\s*hr/i); if (hrMatch) return parseInt(hrMatch[1]) * 60;
  const dyMatch = lower.match(/(\d+)\s*dy/i); if (dyMatch) return parseInt(dyMatch[1]) * 1440;
  const wkMatch = lower.match(/(\d+)\s*wk/i); if (wkMatch) return parseInt(wkMatch[1]) * 10080;
  const moMatch = lower.match(/(\d+)\s*mo/i); if (moMatch) return parseInt(moMatch[1]) * 43200;
  return 99999;
}
