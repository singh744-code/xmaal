import { NextRequest, NextResponse } from 'next/server';
import path from 'path';

// Filesystem access is OPTIONAL: on edge runtimes (Cloudflare Workers)
// fs doesn't exist — the require() below throws and disk caching silently
// turns off, leaving the in-memory cache + live fetches fully functional.
let fs: typeof import('fs')['promises'] | null = null;
try { fs = require('fs').promises as typeof import('fs')['promises']; } catch { fs = null; }
const fsAvailable = () => fs !== null;

// In-memory thumbnail cache — stores Buffer + contentType + timestamp
const thumbCache = new Map<string, { data: Buffer; contentType: string; timestamp: number }>();
const THUMB_CACHE_TTL = 4 * 60 * 60 * 1000; // 4 hours (long cache since thumbnails don't change)
const MAX_CACHE_ENTRIES = 2000; // increased for more thumbnails

// Disk cache — thumbnails survive server restarts (fast first paint after deploy)
const DISK_CACHE_DIR = path.join(process.cwd(), '.thumb-cache');
const DISK_MAX_BYTES = 200 * 1024 * 1024; // 200 MB cap
const DISK_INDEX_FILE = path.join(DISK_CACHE_DIR, 'index.json');

interface DiskEntry { url: string; file: string; contentType: string; timestamp: number }

async function readDiskIndex(): Promise<DiskEntry[]> {
  if (!fsAvailable()) return [];
  try {
    const raw = await fs!.readFile(DISK_INDEX_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

async function writeDiskIndex(entries: DiskEntry[]): Promise<void> {
  if (!fsAvailable()) return;
  try { await fs!.mkdir(DISK_CACHE_DIR, { recursive: true }); await fs!.writeFile(DISK_INDEX_FILE, JSON.stringify(entries)); } catch { /* best-effort */ }
}

let diskIndexPromise: Promise<DiskEntry[]> | null = null;
function getDiskIndex(): Promise<DiskEntry[]> {
  if (!diskIndexPromise) diskIndexPromise = readDiskIndex();
  return diskIndexPromise;
}

async function saveToDisk(url: string, data: Buffer, contentType: string): Promise<void> {
  if (!fsAvailable()) return;
  try {
    await fs!.mkdir(DISK_CACHE_DIR, { recursive: true });
    const file = encodeURIComponent(url).replace(/%/g, '_').slice(0, 180) + '.bin';
    await fs!.writeFile(path.join(DISK_CACHE_DIR, file), data);
    const entries = await getDiskIndex();
    const next = entries.filter(e => e.url !== url);
    next.push({ url, file, contentType, timestamp: Date.now() });
    // trim by total size estimate: keep newest 2000 entries
    const trimmed = next.slice(-MAX_CACHE_ENTRIES);
    await writeDiskIndex(trimmed);
  } catch { /* best-effort */ }
}

async function loadFromDisk(url: string): Promise<{ data: Buffer; contentType: string } | null> {
  if (!fsAvailable()) return null;
  try {
    const entries = await getDiskIndex();
    const entry = entries.find(e => e.url === url);
    if (!entry) return null;
    const data = await fs!.readFile(path.join(DISK_CACHE_DIR, entry.file));
    return { data, contentType: entry.contentType };
  } catch { return null; }
}

// Cleanup old entries when cache is too large
function cleanupCache() {
  if (thumbCache.size <= MAX_CACHE_ENTRIES) return;
  const entries = Array.from(thumbCache.entries()).sort((a, b) => a[1].timestamp - b[1].timestamp);
  const toDelete = entries.slice(0, entries.length - MAX_CACHE_ENTRIES);
  for (const [key] of toDelete) thumbCache.delete(key);
}

// Background fetch queue - prevents duplicate fetches for same URL
const pendingFetches = new Map<string, Promise<{ data: Buffer; contentType: string } | null>>();

async function fetchThumbnail(url: string): Promise<{ data: Buffer; contentType: string } | null> {
  // Check if already being fetched
  const pending = pendingFetches.get(url);
  if (pending) return pending;

  const fetchPromise = (async () => {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000); // 8s timeout for reliability

      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'image/webp,image/avif,image/apng,image/*,*/*;q=0.8',
          'Referer': new URL(url).origin + '/',
        },
      });
      clearTimeout(timeout);

      if (!res.ok) return null;

      const contentType = res.headers.get('content-type') || 'image/jpeg';
      const arrayBuffer = await res.arrayBuffer();
      const data = Buffer.from(arrayBuffer);

      // Cache it
      thumbCache.set(url, { data, contentType, timestamp: Date.now() });
      cleanupCache();

      return { data, contentType };
    } catch {
      return null;
    } finally {
      pendingFetches.delete(url);
    }
  })();

  pendingFetches.set(url, fetchPromise);
  return fetchPromise;
}

export async function GET(request: NextRequest) {
  const url = request.nextUrl.searchParams.get('url');

  if (!url) {
    return NextResponse.json({ error: 'Missing url param' }, { status: 400 });
  }

  // Basic URL validation
  try {
    const parsed = new URL(url);
    if (!parsed.protocol.startsWith('http')) throw new Error('Invalid protocol');
  } catch {
    return NextResponse.json({ error: 'Invalid URL' }, { status: 400 });
  }

  // Check cache first — return immediately even if slightly stale
  const cached = thumbCache.get(url);
  if (cached) {
    // Return cached data and optionally revalidate in background
    const age = Date.now() - cached.timestamp;
    const isStale = age > THUMB_CACHE_TTL;

    if (isStale) {
      // Background revalidation — don't block the response
      fetchThumbnail(url).catch(() => {});
    }

    return new NextResponse(cached.data, {
      headers: {
        'Content-Type': cached.contentType,
        'Cache-Control': 'public, max-age=7200, s-maxage=7200, immutable',
        'X-Cache': isStale ? 'STALE-HIT' : 'HIT',
        'CDN-Cache-Control': 'public, max-age=7200',
      },
    });
  }

  // Memory miss → check the disk cache (survives restarts) before hitting the network
  const disk = await loadFromDisk(url);
  if (disk) {
    thumbCache.set(url, { data: disk.data, contentType: disk.contentType, timestamp: Date.now() });
    return new NextResponse(disk.data, {
      headers: {
        'Content-Type': disk.contentType,
        'Cache-Control': 'public, max-age=7200, s-maxage=7200, immutable',
        'X-Cache': 'DISK-HIT',
        'CDN-Cache-Control': 'public, max-age=7200',
      },
    });
  }

  // Fetch the thumbnail
  const result = await fetchThumbnail(url);

  if (result) {
    // Persist to disk in the background — next restart serves it instantly
    saveToDisk(url, result.data, result.contentType).catch(() => {});
    return new NextResponse(result.data, {
      headers: {
        'Content-Type': result.contentType,
        'Cache-Control': 'public, max-age=7200, s-maxage=7200, immutable',
        'X-Cache': 'MISS',
        'CDN-Cache-Control': 'public, max-age=7200',
      },
    });
  }

  // Failed to fetch
  return NextResponse.json({ error: 'Failed to fetch thumbnail' }, { status: 502 });
}

// *** BATCH PREFETCH endpoint: POST with array of URLs to warm cache ***
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const urls: string[] = body.urls || [];

    if (!Array.isArray(urls) || urls.length === 0) {
      return NextResponse.json({ error: 'Missing urls array' }, { status: 400 });
    }

    // Only fetch URLs not already in cache
    const toFetch = urls.filter(url => {
      const cached = thumbCache.get(url);
      return !cached || (Date.now() - cached.timestamp > THUMB_CACHE_TTL);
    }).slice(0, 30); // limit to 30 at a time

    // Fire all fetches in parallel (don't await — return immediately)
    if (toFetch.length > 0) {
      // Start fetching but don't wait — respond immediately
      const fetchPromises = toFetch.map(url => fetchThumbnail(url));
      // Wait for all to complete in background
      Promise.allSettled(fetchPromises).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      queued: toFetch.length,
      cached: urls.length - toFetch.length,
    });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}
