import { NextRequest, NextResponse } from 'next/server';

// In-memory cache for video page extractions
const videoPageCache = new Map<string, { data: { embedUrls: string[]; title: string }; timestamp: number }>();
const CACHE_TTL = 15 * 60 * 1000; // 15 minutes

// Global ZAI SDK rate limiter
let globalLastRequestTime = 0;
const SDK_INTERVAL = 1200;

async function waitForRateLimit() {
  const now = Date.now();
  const elapsed = now - globalLastRequestTime;
  if (elapsed < SDK_INTERVAL) {
    await new Promise(resolve => setTimeout(resolve, SDK_INTERVAL - elapsed));
  }
  globalLastRequestTime = Date.now();
}

function extractEmbedUrls(html: string, pageUrl: string): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();

  const addUrl = (url: string) => {
    try {
      // Resolve relative URLs
      let resolved = url;
      if (url.startsWith('//')) {
        resolved = 'https:' + url;
      } else if (url.startsWith('/')) {
        const base = new URL(pageUrl);
        resolved = `${base.origin}${url}`;
      } else if (!url.startsWith('http')) {
        const base = new URL(pageUrl);
        resolved = `${base.origin}/${url}`;
      }

      // Skip non-video URLs
      if (seen.has(resolved)) return;
      seen.add(resolved);

      // Only include known video hosting embed URLs or iframe src that look like video players
      const videoHosts = [
        'streamtape',
        'mixdrop',
        'doodstream',
        'dood.',
        'streamsb',
        'sbplay',
        'vidmoly',
        'vidoza',
        'vupload',
        'filemoon',
        'voe',
        'mcloud',
        'megacloud',
        'upstream',
        'streamlare',
        'fastream',
        'evoload',
        'streamhub',
        'wolfstream',
        'embed',
        'player',
        'video',
        'iframe',
        'cdn',
        'stream',
      ];

      const isLikelyVideo = videoHosts.some(host => resolved.toLowerCase().includes(host));
      // Also check if it's from a different domain than the page (likely an embed)
      let isDifferentDomain = false;
      try {
        const resolvedDomain = new URL(resolved).hostname;
        const pageDomain = new URL(pageUrl).hostname;
        isDifferentDomain = resolvedDomain !== pageDomain;
      } catch {}

      if (isLikelyVideo || (isDifferentDomain && resolved.includes('/e/'))) {
        urls.push(resolved);
      }
    } catch {}
  };

  // Pattern 1: iframe src attributes
  const iframeMatches = [...html.matchAll(/<iframe[^>]*?src=["']([^"']+)["'][^>]*?>/gi)];
  for (const match of iframeMatches) {
    addUrl(match[1]);
  }

  // Pattern 2: source src attributes inside video tags
  const sourceMatches = [...html.matchAll(/<source[^>]*?src=["']([^"']+)["'][^>]*?>/gi)];
  for (const match of sourceMatches) {
    addUrl(match[1]);
  }

  // Pattern 3: video src attributes
  const videoMatches = [...html.matchAll(/<video[^>]*?src=["']([^"']+)["'][^>]*?>/gi)];
  for (const match of videoMatches) {
    addUrl(match[1]);
  }

  // Pattern 4: data-src or data-url attributes on video/iframe elements
  const dataSrcMatches = [...html.matchAll(/<(?:iframe|video|div)[^>]*?data-(?:src|url|source|video)=["']([^"']+)["'][^>]*?>/gi)];
  for (const match of dataSrcMatches) {
    addUrl(match[1]);
  }

  // Pattern 5: JavaScript variables containing URLs
  const jsUrlMatches = [...html.matchAll(/(?:file|source|url|video|stream)\s*[:=]\s*["']((https?:\/\/|\/\/)[^"']+)["']/gi)];
  for (const match of jsUrlMatches) {
    addUrl(match[1]);
  }

  // Pattern 6: Links with specific classes that point to video pages/embeds
  const embedLinkMatches = [...html.matchAll(/<a[^>]*?href=["']([^"']*(?:embed|player|watch|stream)[^"']*)["'][^>]*?>/gi)];
  for (const match of embedLinkMatches) {
    addUrl(match[1]);
  }

  return urls;
}

function extractTitle(html: string): string {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch) {
    return titleMatch[1].replace(/<[^>]*>/g, '').trim();
  }
  return '';
}

export async function GET(request: NextRequest) {
  const url = request.nextUrl.searchParams.get('url');

  if (!url) {
    return NextResponse.json({ success: false, error: 'URL parameter required' }, { status: 400 });
  }

  try {
    // Check cache first
    const cached = videoPageCache.get(url);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
      return NextResponse.json({
        success: true,
        url,
        embedUrls: cached.data.embedUrls,
        title: cached.data.title,
        cached: true,
      });
    }

    // Fetch the video page — native fetch first (works on any deploy), SDK fallback
    let html: string | null = null;
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(url, { signal: controller.signal, headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36' } });
      clearTimeout(t);
      if (res.ok) html = await res.text();
    } catch { /* SDK fallback */ }
    if (!html || html.length < 1000) {
      await waitForRateLimit();
      const ZAI = (await import('z-ai-web-dev-sdk')).default;
      const zai = await ZAI.create();
      const result = await zai.functions.invoke('page_reader', { url });
      html = result?.data?.html || null;
    }

    if (!html) {
      return NextResponse.json({
        success: false,
        error: 'Could not fetch video page',
        url,
        embedUrls: [],
        title: '',
      });
    }

    const embedUrls = extractEmbedUrls(html, url);
    const title = extractTitle(html);

    // Cache the result
    if (embedUrls.length > 0 || title) {
      videoPageCache.set(url, {
        data: { embedUrls, title },
        timestamp: Date.now(),
      });
    }

    return NextResponse.json({
      success: true,
      url,
      embedUrls,
      title,
      cached: false,
    });
  } catch (error) {
    console.error('Error in video-player API:', error);
    return NextResponse.json({
      success: false,
      error: 'Failed to extract video sources',
      url,
      embedUrls: [],
      title: '',
    });
  }
}
