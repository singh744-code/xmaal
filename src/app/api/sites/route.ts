import { NextResponse } from 'next/server';
import { getSites } from '@/lib/sites';

/**
 * GET /api/sites
 * Public: returns the ENABLED site list for the directory homepage.
 * No PIN required — admin-only fields are not exposed.
 */
export async function GET() {
  const sites = getSites(true).map((s) => ({
    id: s.id,
    name: s.name,
    url: s.url,
    color: s.color,
  }));
  return NextResponse.json({ success: true, sites });
}
