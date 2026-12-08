import { NextRequest, NextResponse } from 'next/server';
import { getSites, verifyPin, addSite, updateSite, deleteSite } from '@/lib/sites';

/**
 * GET /api/admin?pin=XXXX
 * Returns the full site list (for the admin panel UI).
 * PIN required — otherwise 401.
 */
export async function GET(request: NextRequest) {
  const pin = request.nextUrl.searchParams.get('pin') || '';
  if (!verifyPin(pin)) {
    return NextResponse.json({ success: false, error: 'Wrong PIN' }, { status: 401 });
  }
  return NextResponse.json({ success: true, sites: getSites(false) });
}

/**
 * POST /api/admin
 * Body: { action, pin, ... }
 *   action=verify-pin  { pin }                      -> { success }
 *   action=add-site    { pin, site: {...} }         -> adds a site
 *   action=update-site { pin, id, site: {...} }     -> updates a site
 *   action=delete-site { pin, id }                  -> deletes a site
 */
export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
  }
  const action = String(body.action || '');
  const pin = String(body.pin || '');

  switch (action) {
    case 'verify-pin': {
      if (!verifyPin(pin)) return NextResponse.json({ success: false, error: 'Wrong PIN' }, { status: 401 });
      return NextResponse.json({ success: true });
    }
    case 'add-site': {
      const site = (body.site || {}) as Record<string, unknown>;
      const res = addSite(pin, site as never);
      if (!res.ok) return NextResponse.json({ success: false, error: res.error }, { status: 400 });
      return NextResponse.json({ success: true, sites: getSites(false) });
    }
    case 'update-site': {
      const id = String(body.id || '');
      const site = (body.site || {}) as Record<string, unknown>;
      const res = updateSite(pin, id, site as never);
      if (!res.ok) return NextResponse.json({ success: false, error: res.error }, { status: 400 });
      return NextResponse.json({ success: true, sites: getSites(false) });
    }
    case 'delete-site': {
      const id = String(body.id || '');
      const res = deleteSite(pin, id);
      if (!res.ok) return NextResponse.json({ success: false, error: res.error }, { status: 400 });
      return NextResponse.json({ success: true, sites: getSites(false) });
    }
    default:
      return NextResponse.json({ success: false, error: 'Unknown action' }, { status: 400 });
  }
}
