import dbState from '@/../db/sites.json';

// ---------- Types ----------
export interface SiteConfig {
  id: string;
  name: string;
  url: string;
  color: string;
  popularUrl?: string; // optional: trending / popular page for "best" sort
  modelsPath?: string;  // optional: models listing path for models API
  enabled: boolean;
}

interface AdminState {
  pin: string;
  sites: SiteConfig[];
}

// ---------- Storage ----------
// The site list is BUNDLED at build time via the JSON import above — no
// filesystem access at request time, so this also runs on Cloudflare
// Workers (where fs doesn't exist). Admin edits mutate an in-memory copy
// and, when a writable filesystem IS available (local dev/server), are
// persisted back to db/sites.json.
const DEFAULT_PIN = '7027255082';

function bundledState(): AdminState {
  const parsed = dbState as AdminState;
  if (parsed && typeof parsed.pin === 'string' && Array.isArray(parsed.sites)) {
    return { pin: parsed.pin, sites: parsed.sites };
  }
  return { pin: DEFAULT_PIN, sites: [] };
}

// In-memory live state — initialized lazily from the bundled JSON.
let liveState: AdminState | null = null;

function readState(): AdminState {
  if (!liveState) liveState = bundledState();
  return liveState;
}

function writeState(state: AdminState) {
  liveState = state; // always keep the in-memory copy in sync
  try {
    // Persist to disk only when a real filesystem exists (dev/standalone
    // server). On edge runtimes the import below throws or is a no-op and
    // we silently keep the in-memory state.
    const fs = require('fs') as typeof import('fs');
    fs.writeFileSync('db/sites.json', JSON.stringify(state, null, 2), 'utf-8');
  } catch { /* edge runtime — in-memory only */ }
}

// ---------- Public API ----------
export function getSites(onlyEnabled = true): SiteConfig[] {
  const state = readState();
  return onlyEnabled ? state.sites.filter(s => s.enabled) : state.sites;
}

export function getSite(id: string): SiteConfig | undefined {
  return readState().sites.find(s => s.id === id);
}

export function verifyPin(pin: string): boolean {
  return typeof pin === 'string' && pin === readState().pin;
}

function sanitizeSiteInput(input: Partial<SiteConfig>): { ok: boolean; error?: string; site?: SiteConfig } {
  const name = (input.name || '').toString().trim();
  const url = (input.url || '').toString().trim();
  if (!name || name.length < 2) return { ok: false, error: 'Name must be at least 2 characters' };
  if (name.length > 40) return { ok: false, error: 'Name too long (max 40)' };
  let parsed: URL;
  try { parsed = new URL(url); } catch { return { ok: false, error: 'Invalid URL (must start with http:// or https://)' }; }
  if (!/^https?:$/.test(parsed.protocol)) return { ok: false, error: 'URL must be http(s)' };
  // derive id from name when absent (lowercase letters/digits/hyphens)
  let id = (input.id || '').toString().trim().toLowerCase();
  if (!id) id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
  if (!id || !/^[a-z0-9-]{2,30}$/.test(id)) return { ok: false, error: 'Could not derive a valid site ID from the name — use letters/digits' };
  const color = /^#[0-9a-fA-F]{6}$/.test((input.color || '').toString()) ? (input.color as string) : '#6B7280';
  let popularUrl = (input.popularUrl || '').toString().trim();
  if (popularUrl) { try { popularUrl = new URL(popularUrl).toString(); } catch { return { ok: false, error: 'Invalid popular URL' }; } }
  let modelsPath = (input.modelsPath || '').toString().trim();
  if (modelsPath && !modelsPath.startsWith('/')) return { ok: false, error: 'Models path must start with /' };
  if (modelsPath && !/^\/[a-z0-9-\/]*\/?$/i.test(modelsPath)) return { ok: false, error: 'Models path contains invalid characters' };
  return { ok: true, site: { id, name, url: parsed.toString(), color, popularUrl, modelsPath, enabled: input.enabled !== false } };
}

export function addSite(pin: string, input: Partial<SiteConfig>): { ok: boolean; error?: string } {
  if (!verifyPin(pin)) return { ok: false, error: 'Wrong PIN' };
  const s = sanitizeSiteInput(input);
  if (!s.ok || !s.site) return { ok: false, error: s.error };
  const state = readState();
  if (state.sites.some(x => x.id === s.site!.id)) return { ok: false, error: 'A site with this ID already exists' };
  state.sites.push(s.site);
  writeState(state);
  return { ok: true };
}

export function updateSite(pin: string, id: string, input: Partial<SiteConfig>): { ok: boolean; error?: string } {
  if (!verifyPin(pin)) return { ok: false, error: 'Wrong PIN' };
  const state = readState();
  const idx = state.sites.findIndex(s => s.id === id);
  if (idx === -1) return { ok: false, error: 'Site not found' };
  // id in body must stay consistent (or absent)
  const merged = { ...state.sites[idx], ...input, id: state.sites[idx].id };
  const s = sanitizeSiteInput(merged);
  if (!s.ok || !s.site) return { ok: false, error: s.error };
  state.sites[idx] = s.site;
  writeState(state);
  return { ok: true };
}

export function deleteSite(pin: string, id: string): { ok: boolean; error?: string } {
  if (!verifyPin(pin)) return { ok: false, error: 'Wrong PIN' };
  const state = readState();
  const before = state.sites.length;
  state.sites = state.sites.filter(s => s.id !== id);
  if (state.sites.length === before) return { ok: false, error: 'Site not found' };
  writeState(state);
  return { ok: true };
}
