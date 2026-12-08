import { NextRequest, NextResponse } from 'next/server';
import { getSites, type SiteConfig } from '@/lib/sites';

// Dynamic site list — managed from the secret admin panel (db/sites.json)
const STREAMING_SITES: SiteConfig[] = getSites(true);

interface VideoItem {
  id: string;
  title: string;
  url: string;
  thumbnail: string;
  duration: string;
  timeAgo: string;
  position: number; // Position on the site page (lower = more prominent/popular)
  views: string; // View count if available from HTML
  likes: string; // Like count if available from HTML
  source: { id: string; name: string; url: string; color: string };
}

// In-memory cache with TTL
const cache = new Map<string, { data: VideoItem[]; timestamp: number }>();
const popularCache = new Map<string, { data: VideoItem[]; timestamp: number }>();
const CACHE_TTL = 10 * 60 * 1000; // 10 minutes (reduced for faster refresh)

// Global ZAI SDK rate limiter — prevents 429 errors from parallel requests
let globalLastRequestTime = 0;
const GLOBAL_SDK_INTERVAL = 1200; // 1.2s between ANY ZAI SDK calls
const POPULAR_SDK_INTERVAL = 2500; // 2.5s between popular page scrapes (more aggressive to avoid 429s)

async function waitForRateLimit() {
  const now = Date.now();
  const elapsed = now - globalLastRequestTime;
  if (elapsed < GLOBAL_SDK_INTERVAL) {
    await new Promise(resolve => setTimeout(resolve, GLOBAL_SDK_INTERVAL - elapsed));
  }
  globalLastRequestTime = Date.now();
}

const FETCH_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

/**
 * Fetch page HTML. Tries native fetch FIRST (no config needed, works on any
 * deploy), falls back to the ZAI SDK page_reader (needs .z-ai-config, only
 * present in the sandbox). Returns null when both fail.
 */
async function fetchPageHtml(url: string, timeoutMs = 12000): Promise<string | null> {
  // 1) Native fetch — browser headers, no external service required
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': FETCH_UA, 'Accept': 'text/html,application/xhtml+xml' },
    });
    clearTimeout(t);
    if (res.ok) {
      const html = await res.text();
      if (html.length > 1000) return html;
    }
  } catch { /* fall through to SDK */ }

  // 2) SDK fallback (sandbox / when native fetch is blocked)
  try {
    await waitForRateLimit();
    const ZAI = (await import('z-ai-web-dev-sdk')).default;
    const zai = await ZAI.create();
    const result = await zai.functions.invoke('page_reader', { url });
    if (result?.data?.html && result.data.html.length > 1000) return result.data.html;
  } catch (error) {
    console.error(`page_reader failed for ${url}:`, error instanceof Error ? error.message : error);
  }
  return null;
}

/** Extract view count from HTML block (common patterns) */
function extractViews(htmlBlock: string): string {
  // Pattern: <span class="views">1.2K</span> or <span class="view-count">345</span>
  const viewsMatch = htmlBlock.match(/<span[^>]*class="[^"]*(?:views?|view-count)[^"]*"[^>]*>([^<]+)<\/span>/i);
  if (viewsMatch) return viewsMatch[1].trim();
  // Pattern: <div class="views">1,234</div>
  const viewsDiv = htmlBlock.match(/<div[^>]*class="[^"]*(?:views?)[^"]*"[^>]*>([^<]+)<\/div>/i);
  if (viewsDiv) return viewsDiv[1].trim();
  // Pattern: <i class="fa fa-eye"></i> 1.2K or similar icon + text
  const eyeIcon = htmlBlock.match(/<i[^>]*class="[^"]*(?:fa-eye|fa-view|icon-eye)[^"]*"[^>]*><\/i>\s*([0-9.,KkMm]+)/i);
  if (eyeIcon) return eyeIcon[1].trim();
  // Pattern: class="vdo" or class="eye" containing a number (mxseries style)
  const vdoMatch = htmlBlock.match(/<span[^>]*class="[^"]*(?:vdo|eye)[^"]*"[^>]*>\s*([0-9.,KkMm]+)/i);
  if (vdoMatch) return vdoMatch[1].trim();
  // Pattern: CombinedViews span (mxseries style)
  const combinedViews = htmlBlock.match(/<span[^>]*class="[^"]*CombinedViews[^"]*"[^>]*>([^<]+)<\/span>/i);
  if (combinedViews) return combinedViews[1].trim();
  // Pattern: generic number after eye/view SVG icon
  const svgEyeNum = htmlBlock.match(/<\/svg>\s*([0-9.,KkMm]+)\s*<\/span>/i);
  if (svgEyeNum) return svgEyeNum[1].trim();
  return '';
}

/** Extract like/favorite count from HTML block */
function extractLikes(htmlBlock: string): string {
  // Pattern: <span class="likes">1.2K</span>
  const likesMatch = htmlBlock.match(/<span[^>]*class="[^"]*(?:likes?|like-count|favou?rites?)[^"]*"[^>]*>([^<]+)<\/span>/i);
  if (likesMatch) return likesMatch[1].trim();
  // Pattern: kodex_like_button with count
  const kodexLike = htmlBlock.match(/kodex_like_button[^>]*>\s*([0-9.,KkMm]+)/i);
  if (kodexLike) return kodexLike[1].trim();
  // Pattern: <i class="fa fa-heart"></i> 1.2K
  const heartIcon = htmlBlock.match(/<i[^>]*class="[^"]*(?:fa-heart|icon-heart)[^"]*"[^>]*><\/i>\s*([0-9.,KkMm]+)/i);
  if (heartIcon) return heartIcon[1].trim();
  return '';
}

/** Known CDN domains for thumbnail validation */
const KNOWN_CDN_DOMAINS = [
  'imgur.com', 'i.imgur.com', 'cdn.', 'cloudfront.net', 'amazonaws.com',
  'googleusercontent.com', 'ggpht.com', 'ytimg.com', 'yt3.ggpht.com',
  'wordpress.com', 'wp.com', 'gravatar.com',
  'pixhost.to', 'imgbox.com', 'imagebam.com',
];

const VALID_IMG_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif', '.svg', '.bmp'];

/** Validate and resolve a thumbnail URL. Returns empty string if invalid. */
function validateAndResolveThumbnail(thumbnail: string, siteBaseUrl: string): string {
  if (!thumbnail || typeof thumbnail !== 'string') return '';
  const trimmed = thumbnail.trim();
  // Reject obviously invalid URLs
  if (!trimmed || trimmed === '#' || trimmed.startsWith('javascript:') || trimmed.startsWith('data:text')) return '';
  // Already a valid absolute URL
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    // Check for valid image extension or known CDN domain
    const lowerUrl = trimmed.toLowerCase();
    const hasImgExt = VALID_IMG_EXTENSIONS.some(ext => lowerUrl.includes(ext));
    const isCdn = KNOWN_CDN_DOMAINS.some(domain => lowerUrl.includes(domain));
    // Allow if it has an image extension, is from a known CDN, or looks like a valid image URL
    // (many CDNs use query params instead of extensions, so we also allow URLs with /image/ or /thumb/ etc.)
    const looksLikeImage = /\/(?:image|img|thumb|thumbnail|media|photo|pic|cover|poster|content)\//i.test(lowerUrl);
    if (hasImgExt || isCdn || looksLikeImage || lowerUrl.includes('?')) return trimmed;
    // If the URL path ends with a numeric or hash-like segment, it's probably an image CDN
    const pathAfterLastSlash = lowerUrl.split('/').pop() || '';
    if (/^[a-z0-9]{6,}(\.[a-z]+)?$/i.test(pathAfterLastSlash)) return trimmed;
    // Fallback: allow any http URL that doesn't look like an HTML page
    if (!lowerUrl.endsWith('.html') && !lowerUrl.endsWith('.htm') && !lowerUrl.endsWith('/')) return trimmed;
    return '';
  }
  // Handle protocol-relative URLs (//cdn.example.com/img.jpg)
  if (trimmed.startsWith('//')) return 'https:' + trimmed;
  // Handle relative URLs — convert to absolute using site base URL
  if (trimmed.startsWith('/')) {
    try {
      const base = new URL(siteBaseUrl);
      return base.origin + trimmed;
    } catch { return ''; }
  }
  // Handle relative URLs without leading slash
  if (!trimmed.startsWith('/') && trimmed.length > 3) {
    try {
      const base = new URL(siteBaseUrl);
      return base.origin + '/' + trimmed;
    } catch { return ''; }
  }
  return '';
}

function extractVideosFromHtml(html: string, site: typeof STREAMING_SITES[0]): VideoItem[] {
  const videos: VideoItem[] = [];
  const seenUrls = new Set<string>();

  // Pattern 1: <a class="video ... style="...url(&quot;IMAGE&quot;)..." title="TITLE" href="URL">
  const videoWithStyleImg = [...html.matchAll(
    /<a[^>]*class="video[^"]*"[^>]*?title="([^"]+)"[^>]*?href="([^"]+)"[^>]*?style="[^"]*url\(&quot;([^&]+)&quot;\)[^"]*"[^>]*?>/gi
  )];
  for (const match of videoWithStyleImg) {
    const title = match[1].replace(/&amp;/g, '&').replace(/&#8217;/g, "'").replace(/&#8211;/g, '-').replace(/&#8220;/g, '"').replace(/&#8221;/g, '"');
    const url = match[2]; const thumbnail = match[3];
    if (seenUrls.has(url)) continue; seenUrls.add(url);
    const timeMatch = match[0].match(/<span class="time[^"]*">([^<]+)<\/span>/);
    const agoMatch = match[0].match(/<span class="ago">([^<]+)<\/span>/);
    const views = extractViews(match[0]);
    const likes = extractLikes(match[0]);
    const id = url.split('/').filter(Boolean).pop() || Math.random().toString(36).substring(7);
    const validThumb = validateAndResolveThumbnail(thumbnail, site.url);
    videos.push({ id: `${site.id}-${id}`, title, url, thumbnail: validThumb, duration: timeMatch?.[1]?.trim() || '', timeAgo: agoMatch?.[1]?.trim() || '', position: videos.length + 1, views, likes, source: { id: site.id, name: site.name, url: site.url, color: site.color } });
  }

  // Pattern 2: style before title (alternate order)
  const videoWithStyleImg2 = [...html.matchAll(
    /<a[^>]*class="video[^"]*"[^>]*?style="[^"]*url\(&quot;([^&]+)&quot;\)[^"]*"[^>]*?title="([^"]+)"[^>]*?href="([^"]+)"[^>]*?>/gi
  )];
  for (const match of videoWithStyleImg2) {
    const thumbnail = match[1]; const title = match[2].replace(/&amp;/g, '&').replace(/&#8217;/g, "'").replace(/&#8211;/g, '-'); const url = match[3];
    if (seenUrls.has(url)) continue; seenUrls.add(url);
    const timeMatch = match[0].match(/<span class="time[^"]*">([^<]+)<\/span>/);
    const agoMatch = match[0].match(/<span class="ago">([^<]+)<\/span>/);
    const views = extractViews(match[0]);
    const likes = extractLikes(match[0]);
    const id = url.split('/').filter(Boolean).pop() || Math.random().toString(36).substring(7);
    const validThumb = validateAndResolveThumbnail(thumbnail, site.url);
    videos.push({ id: `${site.id}-${id}`, title, url, thumbnail: validThumb, duration: timeMatch?.[1]?.trim() || '', timeAgo: agoMatch?.[1]?.trim() || '', position: videos.length + 1, views, likes, source: { id: site.id, name: site.name, url: site.url, color: site.color } });
  }

  // Pattern 3: data-bg attribute (lazy-loaded thumbnails)
  const videoWithDataBg = [...html.matchAll(
    /<a[^>]*class="video[^"]*"[^>]*?data-bg="([^"]+)"[^>]*?title="([^"]+)"[^>]*?href="([^"]+)"[^>]*?>/gi
  )];
  for (const match of videoWithDataBg) {
    const thumbnail = match[1]; const title = match[2].replace(/&amp;/g, '&').replace(/&#8217;/g, "'").replace(/&#8211;/g, '-'); const url = match[3];
    if (seenUrls.has(url)) continue; seenUrls.add(url);
    const timeMatch = match[0].match(/<span class="time[^"]*">([^<]+)<\/span>/);
    const agoMatch = match[0].match(/<span class="ago">([^<]+)<\/span>/);
    const views = extractViews(match[0]);
    const likes = extractLikes(match[0]);
    const id = url.split('/').filter(Boolean).pop() || Math.random().toString(36).substring(7);
    const validThumb = validateAndResolveThumbnail(thumbnail, site.url);
    videos.push({ id: `${site.id}-${id}`, title, url, thumbnail: validThumb, duration: timeMatch?.[1]?.trim() || '', timeAgo: agoMatch?.[1]?.trim() || '', position: videos.length + 1, views, likes, source: { id: site.id, name: site.name, url: site.url, color: site.color } });
  }

  // Pattern 3b: data-bg after href (alternate order)
  const videoWithDataBg2 = [...html.matchAll(
    /<a[^>]*class="video[^"]*"[^>]*?title="([^"]+)"[^>]*?href="([^"]+)"[^>]*?data-bg="([^"]+)"[^>]*?>/gi
  )];
  for (const match of videoWithDataBg2) {
    const title = match[1].replace(/&amp;/g, '&').replace(/&#8217;/g, "'").replace(/&#8211;/g, '-'); const url = match[2]; const thumbnail = match[3];
    if (seenUrls.has(url)) continue; seenUrls.add(url);
    const timeMatch = match[0].match(/<span class="time[^"]*">([^<]+)<\/span>/);
    const agoMatch = match[0].match(/<span class="ago">([^<]+)<\/span>/);
    const views = extractViews(match[0]);
    const likes = extractLikes(match[0]);
    const id = url.split('/').filter(Boolean).pop() || Math.random().toString(36).substring(7);
    const validThumb = validateAndResolveThumbnail(thumbnail, site.url);
    videos.push({ id: `${site.id}-${id}`, title, url, thumbnail: validThumb, duration: timeMatch?.[1]?.trim() || '', timeAgo: agoMatch?.[1]?.trim() || '', position: videos.length + 1, views, likes, source: { id: site.id, name: site.name, url: site.url, color: site.color } });
  }

  // Pattern 4: MXSeries-style - class="godx-box" with single-quote background-image
  const mxVideoMatches = [...html.matchAll(
    /<a[^>]*class="[^"]*godx-box[^"]*"[^>]*?style="[^"]*background-image:\s*url\('([^']+)'\)[^"]*"[^>]*?title="([^"]+)"[^>]*?href="([^"]+)"[^>]*?>/gi
  )];
  for (const match of mxVideoMatches) {
    const thumbnail = match[1]; const title = match[2].replace(/&amp;/g, '&').replace(/&#8217;/g, "'").replace(/&#8211;/g, '-'); const url = match[3];
    if (seenUrls.has(url)) continue; seenUrls.add(url);
    const h2Match = match[0].match(/<h2[^>]*>([\s\S]*?)<\/h2>/);
    const clockMatch = match[0].match(/<span class="clock">([^<]+)<\/span>/);
    const timeDivMatch = match[0].match(/<div class="time[^"]*">([^<]+)<\/div>/);
    const views = extractViews(match[0]);
    const likes = extractLikes(match[0]);
    const id = url.split('/').filter(Boolean).pop() || Math.random().toString(36).substring(7);
    let cleanTitle = title;
    if (h2Match) { const h2Text = h2Match[1].replace(/<[^>]*>/g, '').trim(); if (h2Text.length > title.length) cleanTitle = h2Text.replace(/\s*\d+\s*(?:Dy|Wk|Hr|Min)\s*Ago\s*$/i, '').trim(); }
    const validThumb = validateAndResolveThumbnail(thumbnail, site.url);
    videos.push({ id: `${site.id}-${id}`, title: cleanTitle, url, thumbnail: validThumb, duration: timeDivMatch?.[1]?.trim() || '', timeAgo: clockMatch?.[1]?.trim() || '', position: videos.length + 1, views, likes, source: { id: site.id, name: site.name, url: site.url, color: site.color } });
  }

  // Pattern 5: Also check for other class patterns with single-quote bg images (style → href → title)
  const otherVideoMatches = [...html.matchAll(
    /<a[^>]*class="[^"]*(?:vblock|video|post)[^"]*"[^>]*?style="[^"]*background-image:\s*url\('([^']+)'\)[^"]*"[^>]*?href="([^"]+)"[^>]*?title="([^"]+)"[^>]*?>/gi
  )];
  for (const match of otherVideoMatches) {
    const thumbnail = match[1]; const url = match[2]; const title = match[3].replace(/&amp;/g, '&').replace(/&#8217;/g, "'").replace(/&#8211;/g, '-');
    if (seenUrls.has(url)) continue; seenUrls.add(url);
    const clockMatch = match[0].match(/<span class="clock">([^<]+)<\/span>/);
    const timeDivMatch = match[0].match(/<div class="time[^"]*">([^<]+)<\/div>/);
    const views = extractViews(match[0]);
    const likes = extractLikes(match[0]);
    const id = url.split('/').filter(Boolean).pop() || Math.random().toString(36).substring(7);
    const validThumb = validateAndResolveThumbnail(thumbnail, site.url);
    videos.push({ id: `${site.id}-${id}`, title, url, thumbnail: validThumb, duration: timeDivMatch?.[1]?.trim() || '', timeAgo: clockMatch?.[1]?.trim() || '', position: videos.length + 1, views, likes, source: { id: site.id, name: site.name, url: site.url, color: site.color } });
  }

  // Pattern 5b: single-quote bg images with style → title → href order (webseriess.net)
  const otherVideoMatches2 = [...html.matchAll(
    /<a[^>]*class="[^"]*(?:vblock|video|post)[^"]*"[^>]*?style="[^"]*background-image:\s*url\('([^']+)'\)[^"]*"[^>]*?title="([^"]+)"[^>]*?href="([^"]+)"[^>]*?>/gi
  )];
  for (const match of otherVideoMatches2) {
    const thumbnail = match[1]; const title = match[2].replace(/&amp;/g, '&').replace(/&#8217;/g, "'").replace(/&#8211;/g, '-'); const url = match[3];
    if (seenUrls.has(url)) continue; seenUrls.add(url);
    const clockMatch = match[0].match(/<span class="clock">([^<]+)<\/span>/);
    const timeDivMatch = match[0].match(/<div class="time[^"]*">([^<]+)<\/div>/);
    const views = extractViews(match[0]);
    const likes = extractLikes(match[0]);
    const id = url.split('/').filter(Boolean).pop() || Math.random().toString(36).substring(7);
    const validThumb = validateAndResolveThumbnail(thumbnail, site.url);
    videos.push({ id: `${site.id}-${id}`, title, url, thumbnail: validThumb, duration: timeDivMatch?.[1]?.trim() || '', timeAgo: clockMatch?.[1]?.trim() || '', position: videos.length + 1, views, likes, source: { id: site.id, name: site.name, url: site.url, color: site.color } });
  }

  // Pattern 6: Links with h2 headings (for sites without image thumbnails in static HTML)
  const videosDiv = html.match(/<div[^>]*class="(?:videos|vs|vul-box)"[^>]*>([\s\S]*)/);
  const searchContent = videosDiv ? videosDiv[1] : html;
  const videoLinks = [...searchContent.matchAll(/<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)];
  for (const match of videoLinks) {
    const url = match[1];
    if (seenUrls.has(url)) continue;
    if (url === site.url || url === site.url.replace(/\/$/, '') || url === '#' || url.startsWith('javascript:')) continue;
    if (!url.includes('/episode') && !url.includes('/season') && !url.match(/\/\d+\/[a-z]/i) && !url.match(/\/[a-z]+-[a-z]+/i)) continue;
    const innerContent = match[2];
    const titleMatch = innerContent.match(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/);
    if (!titleMatch) continue;
    const rawTitle = titleMatch[1].replace(/<[^>]*>/g, '').trim();
    const title = rawTitle.replace(/\s*\d+\s*(?:Dy|Wk|Hr|Min)\s*Ago\s*$/i, '').trim().replace(/&amp;/g, '&').replace(/&#8217;/g, "'").replace(/&#8211;/g, '-');
    if (!title) continue;
    const timeMatch = innerContent.match(/<span class="time[^"]*">([^<]+)<\/span>/);
    const agoMatch = innerContent.match(/<span class="ago">([^<]+)<\/span>/);
    const clockMatch = innerContent.match(/<span class="clock">([^<]+)<\/span>/);
    const views = extractViews(innerContent);
    const likes = extractLikes(innerContent);
    const id = url.split('/').filter(Boolean).pop() || Math.random().toString(36).substring(7);
    seenUrls.add(url);
    videos.push({ id: `${site.id}-${id}`, title, url, thumbnail: '', duration: timeMatch?.[1]?.trim() || '', timeAgo: agoMatch?.[1]?.trim() || clockMatch?.[1]?.trim() || '', position: videos.length + 1, views, likes, source: { id: site.id, name: site.name, url: site.url, color: site.color } }); // Pattern 6: no thumbnail from HTML
  }

  // Pattern 7: WordPress-style video themes (uncutmasti/uncutjalwa/aagmaal) — <article data-main-thumb> + <a href title>
  const wpArticles = [...html.matchAll(
    /<article[^>]*data-main-thumb="([^"]+)"[^>]*>([\s\S]*?)<\/article>/gi
  )];
  for (const match of wpArticles) {
    const thumbnail = match[1];
    const inner = match[2];
    const anchor = inner.match(/<a[^>]*href="([^"]+)"[^>]*title="([^"]+)"[^>]*>/) || inner.match(/<a[^>]*title="([^"]+)"[^>]*href="([^"]+)"[^>]*>/);
    if (!anchor) continue;
    const url = anchor[1];
    const title = (anchor[2] || '').replace(/&amp;/g, '&').replace(/&#8217;/g, "'").replace(/&#8211;/g, '-');
    if (!url || !title || seenUrls.has(url)) continue; seenUrls.add(url);
    if (url === site.url || url === '#') continue;
    const views = extractViews(inner);
    const likes = extractLikes(inner);
    const durMatch = inner.match(/<[^>]*class="[^"]*(?:duration|time|clock)[^"]*"[^>]*>([^<]+)</i);
    const id = url.split('/').filter(Boolean).pop() || Math.random().toString(36).substring(7);
    const validThumb = validateAndResolveThumbnail(thumbnail, site.url);
    videos.push({ id: `${site.id}-${id}`, title, url, thumbnail: validThumb, duration: durMatch?.[1]?.trim() || '', timeAgo: '', position: videos.length + 1, views, likes, source: { id: site.id, name: site.name, url: site.url, color: site.color } });
  }

  // Pattern 8: WordPress video-card (hdmaal) — <a href class="video-card"> with <img src>
  const videoCardAnchors = [...html.matchAll(
    /<a[^>]*href="([^"]+)"[^>]*class="[^"]*(?:video-card|video-post|card)[^"]*"[^>]*>([\s\S]*?)<\/a>/gi
  )];
  for (const match of videoCardAnchors) {
    const url = match[1];
    const inner = match[2];
    if (seenUrls.has(url)) continue;
    const titleMatch = inner.match(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/) || inner.match(/title="([^"]+)"/);
    if (!titleMatch) continue;
    const title = titleMatch[1].replace(/<[^>]*>/g, '').trim().replace(/&amp;/g, '&').replace(/&#8217;/g, "'").replace(/&#8211;/g, '-');
    if (!title) continue;
    const imgMatch = inner.match(/<img[^>]*src="([^"]+)"/);
    const views = extractViews(inner);
    const likes = extractLikes(inner);
    const id = url.split('/').filter(Boolean).pop() || Math.random().toString(36).substring(7);
    seenUrls.add(url);
    const validThumb = validateAndResolveThumbnail(imgMatch?.[1] || '', site.url);
    videos.push({ id: `${site.id}-${id}`, title, url, thumbnail: validThumb, duration: '', timeAgo: '', position: videos.length + 1, views, likes, source: { id: site.id, name: site.name, url: site.url, color: site.color } });
  }

  // Pattern 9: generic anchors with href + title pointing at internal video posts (fallback for WP sites)
  const titleAnchors = [...html.matchAll(/<a[^>]*href="([^"]+)"[^>]*title="([^"]+)"[^>]*>/gi)];
  for (const match of titleAnchors) {
    const url = match[1];
    const title = match[2].replace(/&amp;/g, '&').replace(/&#8217;/g, "'").replace(/&#8211;/g, '-').trim();
    if (seenUrls.has(url)) continue;
    if (!url || !title || url.length < 10) continue;
    if (url === site.url || url.startsWith('#') || url.startsWith('javascript:')) continue;
    if (!url.startsWith('/') && !url.includes(new URL(site.url).hostname.replace(/^www\./, ''))) continue;
    if (title.length < 6) continue; // skip short nav titles
    const views = ''; const likes = '';
    const id = url.split('/').filter(Boolean).pop() || Math.random().toString(36).substring(7);
    seenUrls.add(url);
    videos.push({ id: `${site.id}-${id}`, title, url, thumbnail: '', duration: '', timeAgo: '', position: videos.length + 1, views, likes, source: { id: site.id, name: site.name, url: site.url, color: site.color } });
  }

  return videos;
}

async function scrapeSite(site: typeof STREAMING_SITES[0], forceFresh = false, retries = 2): Promise<VideoItem[]> {
  const cached = cache.get(site.id);
  if (!forceFresh && cached && cached.data.length > 0 && Date.now() - cached.timestamp < CACHE_TTL) {
    return cached.data;
  }

  try {
    // Native fetch first (works on any deploy), SDK page_reader as fallback
    const html = await fetchPageHtml(site.url);

    if (!html) {
      console.error(`Failed to fetch ${site.name}: No HTML content`);
      if (retries > 0) { await new Promise(resolve => setTimeout(resolve, 3000)); return scrapeSite(site, forceFresh, retries - 1); }
      return cached?.data || [];
    }

    const videos = extractVideosFromHtml(html, site);
    if (videos.length > 0) { cache.set(site.id, { data: videos, timestamp: Date.now() }); }
    else if (cached?.data && cached.data.length > 0) { return cached.data; }
    return videos;
  } catch (error) {
    console.error(`Error scraping ${site.name}:`, error instanceof Error ? error.message : error);
    if (retries > 0) { await new Promise(resolve => setTimeout(resolve, 3000)); return scrapeSite(site, forceFresh, retries - 1); }
    return cached?.data || [];
  }
}

/** Scrape a site's popular/trending page (Hot Web Series) for "best" sort */
async function scrapePopularSite(site: typeof STREAMING_SITES[0], forceFresh = false): Promise<VideoItem[]> {
  if (!site.popularUrl) return []; // No popular page for this site

  const cacheKey = `popular-${site.id}`;
  const cached = popularCache.get(cacheKey);
  if (!forceFresh && cached && cached.data.length > 0 && Date.now() - cached.timestamp < CACHE_TTL) {
    return cached.data;
  }

  try {
    const html = await fetchPageHtml(site.popularUrl);

    if (!html) {
      console.error(`Failed to fetch ${site.name} popular page: No HTML content`);
      return cached?.data || [];
    }

    const videos = extractVideosFromHtml(html, site);
    if (videos.length > 0) { popularCache.set(cacheKey, { data: videos, timestamp: Date.now() }); }
    return videos;
  } catch (error) {
    console.error(`Error scraping ${site.name} popular:`, error instanceof Error ? error.message : error);
    return cached?.data || [];
  }
}

/** Staggered parallel scraping — fires requests 1.2s apart to avoid 429 while being faster than sequential */
async function scrapeAllSitesStaggered(sites: typeof STREAMING_SITES, forceFresh = false): Promise<VideoItem[]> {
  const results: VideoItem[] = [];

  // Start all scrapes with staggered delays
  const promises = sites.map((site, index) =>
    new Promise<{ site: typeof STREAMING_SITES[0]; data: VideoItem[] }>(async (resolve) => {
      // Stagger: each site starts 1.2s after the previous
      if (index > 0) {
        await new Promise(r => setTimeout(r, index * GLOBAL_SDK_INTERVAL));
      }
      const data = await scrapeSite(site, forceFresh);
      resolve({ site, data });
    })
  );

  const settled = await Promise.allSettled(promises);
  for (const result of settled) {
    if (result.status === 'fulfilled') {
      results.push(...result.value.data);
    } else {
      // Fallback to cache for failed sites
      for (const site of sites) {
        const cached = cache.get(site.id);
        if (cached?.data) results.push(...cached.data);
      }
    }
  }

  return results;
}

// Background revalidation
function revalidateInBackground(sites: typeof STREAMING_SITES) {
  scrapeAllSitesStaggered(sites, true).catch(() => {});
}

// *** CACHE WARMING: Pre-fetch all sites on server start ***
let cacheWarmed = false;
function warmCache() {
  if (cacheWarmed) return;
  cacheWarmed = true;
  // Fire and forget — don't block server startup
  scrapeAllSitesStaggered(STREAMING_SITES, false).then(() => {
    console.log('[videos] Cache warmed — all sites pre-fetched');
  }).catch(() => {});
}
// Immediately trigger cache warming when this module loads
warmCache();

function parseTimeAgo(timeAgo: string): number {
  if (!timeAgo) return 99999;
  const lower = timeAgo.toLowerCase().trim();
  const minMatch = lower.match(/(\d+)\s*min/i); if (minMatch) return parseInt(minMatch[1]);
  const hrMatch = lower.match(/(\d+)\s*hr/i); if (hrMatch) return parseInt(hrMatch[1]) * 60;
  const dyMatch = lower.match(/(\d+)\s*dy/i); if (dyMatch) return parseInt(dyMatch[1]) * 1440;
  const wkMatch = lower.match(/(\d+)\s*wk/i); if (wkMatch) return parseInt(wkMatch[1]) * 10080;
  const moMatch = lower.match(/(\d+)\s*mo/i); if (moMatch) return parseInt(moMatch[1]) * 43200;
  // Also handle "X hours ago", "X days ago" etc.
  const hoursAgo = lower.match(/(\d+)\s*hours?\s*ago/i); if (hoursAgo) return parseInt(hoursAgo[1]) * 60;
  const daysAgo = lower.match(/(\d+)\s*days?\s*ago/i); if (daysAgo) return parseInt(daysAgo[1]) * 1440;
  const weeksAgo = lower.match(/(\d+)\s*weeks?\s*ago/i); if (weeksAgo) return parseInt(weeksAgo[1]) * 10080;
  const monthsAgo = lower.match(/(\d+)\s*months?\s*ago/i); if (monthsAgo) return parseInt(monthsAgo[1]) * 43200;
  const minsAgo = lower.match(/(\d+)\s*mins?\s*ago/i); if (minsAgo) return parseInt(minsAgo[1]);
  return 99999;
}

/** Parse view count string like "1.2K", "3.5M", "1,234" to a number */
function parseViewCount(views: string): number {
  if (!views) return 0;
  const cleaned = views.trim().replace(/,/g, '');
  const kMatch = cleaned.match(/([\d.]+)\s*K/i); if (kMatch) return parseFloat(kMatch[1]) * 1000;
  const mMatch = cleaned.match(/([\d.]+)\s*M/i); if (mMatch) return parseFloat(mMatch[1]) * 1000000;
  const num = parseInt(cleaned);
  return isNaN(num) ? 0 : num;
}

/** Calculate a popularity score for "Best" sort — higher = more popular
 *  Signals are weighted to work even when views/likes data is unavailable:
 *  - Trending page appearance = strongest signal (curated by source site)
 *  - Dual-listing (homepage + popular page) = very strong signal
 *  - Position on page = strong signal (lower = more prominent)
 *  - Thumbnail & duration = completeness signals
 *  - Time-on-page = proven quality (old but still ranked high)
 *  - Views/likes = bonus when available (unreliable for most sources)
 */
function popularityScore(
  video: VideoItem,
  isFromPopularPage: boolean,    // Video appears on the popular/trending page
  isFromHotWebSeries: boolean,   // Popular page is a "hot-web-series" page (curated by source)
  isOnBothPages: boolean,        // Video appears on BOTH homepage AND popular page
  maxPosition: number
): number {
  let score = 0;

  // ── TRENDING PAGE SIGNALS (strongest — curated by source sites) ──

  // Video appears on the popular/trending page (curated by the source site)
  if (isFromPopularPage) {
    // "hot-web-series" pages are specifically curated trending lists → much higher boost
    if (isFromHotWebSeries) {
      score += 25000;
    } else {
      // page/2 style "popular" pages (less curated, more like pagination) → moderate boost
      score += 15000;
    }
  }

  // Video appears on BOTH homepage AND popular/trending page → very strong dual signal
  // This means the source site is featuring it prominently AND it's trending
  if (isOnBothPages) {
    score += 20000;
  }

  // ── COMPLETENESS SIGNALS (available for all videos) ──

  // Has thumbnail = more complete listing = probably more popular
  if (video.thumbnail) score += 8000;

  // Has duration info = more complete metadata
  if (video.duration) score += 1500;

  // ── POSITION SIGNAL (strong — lower position = more prominent on page) ──

  // Invert: position 1 gets maxPosition*100 points, position maxPosition gets 0
  // Weighted heavily since position is a strong editorial signal from the source site
  score += Math.max(0, maxPosition - video.position) * 100;

  // ── TIME-ON-PAGE SIGNAL (proven quality — old but still ranked high) ──

  const timeAgo = parseTimeAgo(video.timeAgo);

  // Video is >1 week old AND still ranked high (position ≤ 10) = proven popularity
  if (timeAgo > 10080 && timeAgo < 99999 && video.position <= 10) {
    score += 8000;
  } else if (timeAgo > 10080 && timeAgo < 99999) {
    // Older than 1 week but still on the page — proven popularity
    score += 5000;
  } else if (timeAgo > 4320 && timeAgo < 99999 && video.position <= 10) {
    // >3 days old and in top 10 — likely proven quality
    score += 4000;
  } else if (timeAgo > 1440 && timeAgo < 99999 && video.position <= 5) {
    // >1 day old and in top 5 — gaining traction
    score += 2000;
  }

  // ── VIEWS/LIKES SIGNAL (bonus when available — unreliable for most sources) ──

  // View count if available (capped low since often empty/unreliable)
  const views = parseViewCount(video.views);
  score += Math.min(views * 0.2, 10000); // Diminished weight, capped at 10K

  // Like count if available (stronger signal but also often empty)
  const likes = parseViewCount(video.likes);
  score += Math.min(likes * 0.5, 5000); // Weighted slightly more per-like, capped at 5K

  return score;
}

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const source = searchParams.get('source');
  const search = searchParams.get('search')?.toLowerCase();
  const sort = searchParams.get('sort') || 'new';
  const refresh = searchParams.get('refresh') === 'true';
  const fresh = searchParams.get('fresh') === 'true';

  if (refresh) { cache.clear(); popularCache.clear(); }

  try {
    let sitesToScrape = STREAMING_SITES;
    if (source && source !== 'all') sitesToScrape = STREAMING_SITES.filter(s => s.id === source);

    // For "best" sort: combine popular page data + homepage data, rank by popularity score
    if (sort === 'best') {
      // First, ensure base homepage data is available
      let hasAllCachedData = true;
      for (const site of sitesToScrape) {
        const cached = cache.get(site.id);
        if (!cached || cached.data.length === 0) { hasAllCachedData = false; break; }
      }
      if (!hasAllCachedData || fresh) {
        await scrapeAllSitesStaggered(sitesToScrape, fresh);
      }

      // Scrape popular/trending pages for ALL sites that have popularUrl
      // Use longer delay (POPULAR_SDK_INTERVAL = 2.5s) to avoid 429 rate-limiting
      const sitesWithPopular = sitesToScrape.filter(s => s.popularUrl);
      const popularResultsMap = new Map<string, VideoItem[]>(); // siteId -> popular videos
      const popularSiteIds = new Set<string>(); // Track which sites had successful popular scrapes
      const popularPromises = sitesWithPopular.map((site, index) =>
        new Promise<{ siteId: string; data: VideoItem[]; success: boolean }>(async (resolve) => {
          // Use longer stagger delay for popular pages to avoid 429 errors
          if (index > 0) await new Promise(r => setTimeout(r, index * POPULAR_SDK_INTERVAL));
          try {
            const data = await scrapePopularSite(site, fresh);
            resolve({ siteId: site.id, data, success: data.length > 0 });
          } catch (error) {
            // Popular page scrape failed — still continue with homepage data
            console.error(`Popular page scrape failed for ${site.name}:`, error instanceof Error ? error.message : error);
            resolve({ siteId: site.id, data: [], success: false });
          }
        })
      );
      const popularSettled = await Promise.allSettled(popularPromises);
      for (const result of popularSettled) {
        if (result.status === 'fulfilled' && result.value.data.length > 0) {
          // Only keep videos WITH thumbnails from popular pages (avoid Pattern 6 noise)
          const withThumbs = result.value.data.filter(v => v.thumbnail);
          popularResultsMap.set(result.value.siteId, withThumbs);
          popularSiteIds.add(result.value.siteId);
        }
      }

      // Merge: homepage videos + popular page videos
      const seenUrls = new Set<string>();
      interface BestVideoEntry {
        video: VideoItem;
        isFromPopularPage: boolean;
        isFromHotWebSeries: boolean;
        isOnBothPages: boolean;
      }
      const allBestVideos: BestVideoEntry[] = [];

      // Build a set of popular page URLs for dual-listing detection
      const popularPageUrls = new Set<string>();
      for (const [, popularVideos] of popularResultsMap) {
        for (const video of popularVideos) {
          popularPageUrls.add(video.url);
        }
      }

      // Build a set of homepage URLs for dual-listing detection
      const homepageUrls = new Set<string>();
      for (const site of sitesToScrape) {
        const homeData = cache.get(site.id)?.data || [];
        for (const video of homeData) {
          if (video.thumbnail) homepageUrls.add(video.url);
        }
      }

      // Add homepage videos for ALL sites
      for (const site of sitesToScrape) {
        const homeData = cache.get(site.id)?.data || [];
        const siteHasHotWebSeries = site.popularUrl?.includes('hot-web-series') ?? false;
        for (const video of homeData) {
          // Only include videos with thumbnails
          if (!video.thumbnail) continue;
          if (!seenUrls.has(video.url)) {
            seenUrls.add(video.url);
            const isOnPopularPage = popularPageUrls.has(video.url);
            allBestVideos.push({
              video,
              isFromPopularPage: isOnPopularPage, // Homepage video also on popular page
              isFromHotWebSeries: isOnPopularPage && siteHasHotWebSeries,
              isOnBothPages: isOnPopularPage, // Appears on both homepage AND popular page
            });
          }
        }
      }

      // Add popular page videos (add new ones, mark dual-listing for existing)
      for (const [siteId, popularVideos] of popularResultsMap) {
        const site = sitesToScrape.find(s => s.id === siteId);
        const siteHasHotWebSeries = site?.popularUrl?.includes('hot-web-series') ?? false;
        for (const video of popularVideos) {
          if (seenUrls.has(video.url)) {
            // Already exists from homepage — upgrade it to popular and mark dual-listing
            const existing = allBestVideos.find(v => v.video.url === video.url);
            if (existing) {
              existing.isFromPopularPage = true;
              existing.isFromHotWebSeries = siteHasHotWebSeries;
              existing.isOnBothPages = true; // On both homepage AND popular page
            }
          } else {
            seenUrls.add(video.url);
            const isOnHomepage = homepageUrls.has(video.url);
            allBestVideos.push({
              video,
              isFromPopularPage: true,
              isFromHotWebSeries: siteHasHotWebSeries,
              isOnBothPages: isOnHomepage, // This video is from popular page; check if also on homepage
            });
          }
        }
      }

      // Filter by search
      let filteredEntries = allBestVideos;
      if (search) filteredEntries = allBestVideos.filter(v => v.video.title.toLowerCase().includes(search));

      // Calculate max position for score normalization
      const maxPosition = Math.max(...filteredEntries.map(v => v.video.position), 1);

      // Sort by popularity score (highest first) — NOT interleaving
      filteredEntries.sort((a, b) => {
        const scoreA = popularityScore(a.video, a.isFromPopularPage, a.isFromHotWebSeries, a.isOnBothPages, maxPosition);
        const scoreB = popularityScore(b.video, b.isFromPopularPage, b.isFromHotWebSeries, b.isOnBothPages, maxPosition);
        return scoreB - scoreA;
      });

      const filteredVideos = filteredEntries.map(v => v.video);

      return NextResponse.json({
        success: true, count: filteredVideos.length, sort,
        sources: STREAMING_SITES.map(s => ({ id: s.id, name: s.name, url: s.url, color: s.color })),
        data: filteredVideos,
      });
    }

    // For all other sorts (new, old, popular): use homepage data
    let hasAllCachedData = true;
    let hasAnyStaleData = false;
    for (const site of sitesToScrape) {
      const cached = cache.get(site.id);
      if (!cached || cached.data.length === 0) hasAllCachedData = false;
      else if (Date.now() - cached.timestamp >= CACHE_TTL) hasAnyStaleData = true;
    }
    if (fresh) hasAllCachedData = false;

    let allVideos: VideoItem[];
    if (hasAllCachedData && !fresh) {
      allVideos = sitesToScrape.flatMap(site => cache.get(site.id)?.data || []);
      if (hasAnyStaleData) revalidateInBackground(sitesToScrape);
    } else {
      allVideos = await scrapeAllSitesStaggered(sitesToScrape, fresh);
    }

    // Filter by search query
    let filteredVideos = allVideos;
    if (search) filteredVideos = allVideos.filter(video => video.title.toLowerCase().includes(search));

    // Sort based on mode
    if (sort === 'new') {
      // Newest videos first (smallest timeAgo = most recent)
      filteredVideos.sort((a, b) => {
        const timeDiff = parseTimeAgo(a.timeAgo) - parseTimeAgo(b.timeAgo);
        if (timeDiff !== 0) return timeDiff;
        // Same timeAgo → use position (lower = shown first on site = newer)
        return a.position - b.position;
      });
    } else if (sort === 'old') {
      // Oldest videos first — sort by highest timeAgo (most time elapsed = oldest)
      filteredVideos.sort((a, b) => {
        const timeDiff = parseTimeAgo(b.timeAgo) - parseTimeAgo(a.timeAgo);
        if (timeDiff !== 0) return timeDiff;
        // Same timeAgo → higher position = older content (lower on the page)
        return b.position - a.position;
      });
    } else if (sort === 'popular') {
      const sourceGroups = new Map<string, VideoItem[]>();
      for (const video of filteredVideos) { const group = sourceGroups.get(video.source.id) || []; group.push(video); sourceGroups.set(video.source.id, group); }
      for (const [, group] of sourceGroups) {
        group.sort((a, b) => { const aH = a.thumbnail ? 1 : 0; const bH = b.thumbnail ? 1 : 0; if (aH !== bH) return bH - aH; return parseTimeAgo(a.timeAgo) - parseTimeAgo(b.timeAgo); });
      }
      const interleaved: VideoItem[] = [];
      const groups = Array.from(sourceGroups.values());
      let maxLen = 0; for (const g of groups) maxLen = Math.max(maxLen, g.length);
      for (let i = 0; i < maxLen; i++) { for (const group of groups) { if (i < group.length) interleaved.push(group[i]); } }
      filteredVideos = interleaved;
    } else {
      const sourceGroups = new Map<string, VideoItem[]>();
      for (const video of filteredVideos) { const group = sourceGroups.get(video.source.id) || []; group.push(video); sourceGroups.set(video.source.id, group); }
      const shuffled: VideoItem[] = [];
      const groups = Array.from(sourceGroups.values());
      let maxLen = 0; for (const g of groups) maxLen = Math.max(maxLen, g.length);
      for (let i = 0; i < maxLen; i++) { for (const group of groups) { if (i < group.length) shuffled.push(group[i]); } }
      filteredVideos = shuffled;
    }

    return NextResponse.json({
      success: true, count: filteredVideos.length, sort,
      sources: STREAMING_SITES.map(s => ({ id: s.id, name: s.name, url: s.url, color: s.color })),
      data: filteredVideos,
    });
  } catch (error) {
    console.error('Error in videos API:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch videos' }, { status: 500 });
  }
}
