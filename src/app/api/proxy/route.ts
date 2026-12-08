import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// In-memory HTML cache (short TTL — sites update frequently)
const htmlCache = new Map<string, { html: string; baseUrl: string; timestamp: number }>();
const HTML_CACHE_TTL = 10 * 60 * 1000; // 10 minutes

/**
 * Rewrite relative URLs in HTML to absolute, so resources load correctly through proxy.
 * Injects a <base> tag so the browser resolves relative URLs against the original site.
 */
function rewriteHtml(html: string, baseUrl: string): string {
  let base = baseUrl;
  try {
    const u = new URL(baseUrl);
    base = `${u.protocol}//${u.host}`;
  } catch {}

  // Inject a <base> tag so relative URLs resolve correctly
  const baseTag = `<base href="${base}/">`;

  // Remove any existing <base> tags
  let out = html.replace(/<base[^>]*>/gi, '');

  // Inject our base tag right after <head> (or at the start if no head)
  if (/<head[^>]*>/i.test(out)) {
    out = out.replace(/<head[^>]*>/i, (m) => `${m}${baseTag}`);
  } else if (/<html[^>]*>/i.test(out)) {
    out = out.replace(/<html[^>]*>/i, (m) => `${m}<head>${baseTag}</head>`);
  } else {
    out = baseTag + out;
  }

  return out;
}

export async function GET(req: NextRequest) {
  const url = req.nextUrl.searchParams.get('url');
  if (!url) {
    return NextResponse.json({ error: 'Missing url param' }, { status: 400 });
  }

  // Validate URL
  let targetUrl: URL;
  try {
    targetUrl = new URL(url);
  } catch {
    return NextResponse.json({ error: 'Invalid url' }, { status: 400 });
  }

  // Only allow http/https
  if (!['http:', 'https:'].includes(targetUrl.protocol)) {
    return NextResponse.json({ error: 'Invalid protocol' }, { status: 400 });
  }

  // Check cache
  const cacheKey = targetUrl.href;
  const cached = htmlCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < HTML_CACHE_TTL) {
    return new NextResponse(cached.html, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'X-Proxy-Source': 'cache',
      },
    });
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    const res = await fetch(targetUrl.href, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Referer': targetUrl.origin,
      },
      redirect: 'follow',
    });
    clearTimeout(timeout);

    const contentType = res.headers.get('content-type') || 'text/html';
    const html = await res.text();

    // Rewrite HTML so relative URLs resolve correctly
    const rewritten = rewriteHtml(html, targetUrl.href);

    // Cache
    htmlCache.set(cacheKey, { html: rewritten, baseUrl: targetUrl.origin, timestamp: Date.now() });
    if (htmlCache.size > 100) {
      const oldest = Array.from(htmlCache.entries()).sort((a, b) => a[1].timestamp - b[1].timestamp)[0];
      if (oldest) htmlCache.delete(oldest[0]);
    }

    return new NextResponse(rewritten, {
      status: res.status,
      headers: {
        'Content-Type': contentType.includes('text/') ? contentType : 'text/html; charset=utf-8',
        'X-Proxy-Source': 'fetch',
      },
    });
  } catch (err: any) {
    console.error('[proxy] Error fetching:', err?.message || err);
    return NextResponse.json(
      { error: 'Failed to fetch', details: err?.message || String(err) },
      { status: 502 }
    );
  }
}
