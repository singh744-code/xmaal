'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ExternalLink,
  Search,
  Tv,
  X,
  ArrowUp,
  Globe,
  Lock,
  ShieldCheck,
  Plus,
  Pencil,
  Trash2,
  Loader2,
  Sun,
  Moon,
  Menu,
  Compass,
  Eye,
  Zap,
  MousePointerClick,
  Shield,
  Sparkles,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

// --- Types ---
interface DirectorySite {
  id: string;
  name: string;
  url: string;
  color: string;
}

// --- Admin panel types ---
interface AdminSite {
  id: string;
  name: string;
  url: string;
  color: string;
  popularUrl?: string;
  modelsPath?: string;
  enabled: boolean;
}
interface AdminSiteForm {
  name: string;
  url: string;
  popularUrl: string;
  modelsPath: string;
  color: string;
  enabled: boolean;
}
const EMPTY_ADMIN_FORM: AdminSiteForm = { name: '', url: '', popularUrl: '', modelsPath: '', color: '#6B7280', enabled: true };

// Instant-render list — shown immediately (0 network wait), then swapped
// with the admin-managed list from /api/sites in the background.
const FALLBACK_SITES: DirectorySite[] = [
  { id: 'aagmaal', name: 'Aagmaal', url: 'https://aagmaal.gg/', color: '#F87171' },
  { id: 'ulluhub', name: 'UlluHub', url: 'https://ulluhub.net/', color: '#F87171' },
  { id: 'ullutv', name: 'UlluTV', url: 'https://ullutv.net/', color: '#60A5FA' },
  { id: 'ullumaal', name: 'UlluMaal', url: 'https://ullumaal.movie/', color: '#F472B6' },
  { id: 'ulluseries', name: 'UlluSeries', url: 'https://ulluseries.net/', color: '#4ECDC4' },
  { id: 'ulluvdo', name: 'UlluVDO', url: 'https://ulluvdo.com/', color: '#FBBF24' },
  { id: 'ulluxxx', name: 'UlluXXX', url: 'https://ulluxxx.tv/', color: '#FF6B6B' },
  { id: 'xmaza', name: 'XMaza', url: 'https://xmaza.movie/', color: '#FF6B6B' },
  { id: 'xomaza', name: 'Xomaza', url: 'https://xomaza.cc/', color: '#34D399' },
  { id: 'xreels', name: 'XReels', url: 'https://xreels.co/', color: '#60A5FA' },
  { id: 'xwebseries', name: 'XWebSeries', url: 'https://xwebseries.com.co/', color: '#F472B6' },
  { id: 'hdmaal', name: 'HDMaal', url: 'https://hdmaal.adult/', color: '#60A5FA' },
  { id: 'mxseries', name: 'MXSeries', url: 'https://mxseries.vc/', color: '#4ECDC4' },
  { id: 'mxmaal', name: 'MXmaal', url: 'https://mxmaal.com/', color: '#A78BFA' },
  { id: 'mxporn', name: 'MXPorn', url: 'https://mxporn.cc/', color: '#FF6B6B' },
  { id: 'webxseries', name: 'WebxSeries', url: 'https://webxseries.vc/', color: '#A78BFA' },
  { id: 'webmaal', name: 'Webmaal', url: 'https://webmaal.to/', color: '#4ECDC4' },
  { id: 'ottdude', name: 'OTTDude', url: 'https://ottdude.net/', color: '#60A5FA' },
  { id: 'ottmaal', name: 'OTTmaal', url: 'https://ottmaal.cc/', color: '#F87171' },
  { id: 'ottmela', name: 'OTTmela', url: 'https://ottmela.co/', color: '#4ECDC4' },
  { id: 'ottzone', name: 'OTTzone', url: 'https://ottzone.net/', color: '#A78BFA' },
  { id: 'badott', name: 'BadOTT', url: 'https://badott.com/', color: '#60A5FA' },
  { id: 'hotmaal', name: 'Hotmaal', url: 'https://hotmaal.adult/', color: '#FF6B6B' },
  { id: 'hotmaza', name: 'Hotmaza', url: 'https://hotmaza.net/', color: '#F87171' },
  { id: 'hotxmaal', name: 'Hotxmaal', url: 'https://hotxmaal.net/', color: '#A78BFA' },
  { id: 'goldmaal', name: 'Goldmaal', url: 'https://goldmaal.net/', color: '#FBBF24' },
  { id: 'goodmaal', name: 'Goodmaal', url: 'https://goodmaal.net/', color: '#4ECDC4' },
  { id: 'lovemaal', name: 'Lovemaal', url: 'https://lovemaal.gg/', color: '#F472B6' },
  { id: 'newmaal', name: 'Newmaal', url: 'https://newmaal.com/', color: '#C084FC' },
  { id: 'ogmaal', name: 'OGmaal', url: 'https://ogmaal.net/', color: '#34D399' },
  { id: 'redmaal', name: 'Redmaal', url: 'https://redmaal.cc/', color: '#FF6B6B' },
  { id: 'vipmaal', name: 'Vipmaal', url: 'https://vipmaal.net/', color: '#FBBF24' },
  { id: 'wowmaal', name: 'Wowmaal', url: 'https://wowmaal.net/', color: '#C084FC' },
  { id: 'umaal', name: 'Umaal', url: 'https://umaal.net/', color: '#A78BFA' },
  { id: 'tmaal', name: 'Tmaal', url: 'https://tmaal.net/', color: '#C084FC' },
  { id: 'ymaal', name: 'Ymaal', url: 'https://ymaal.co/', color: '#FBBF24' },
  { id: 'qmaal', name: 'Qmaal', url: 'https://qmaal.com/', color: '#FBBF24' },
  { id: 'uffmaal', name: 'Uffmaal', url: 'https://uffmaal.com/', color: '#60A5FA' },
  { id: 'dotmaal', name: 'Dotmaal', url: 'https://dotmaal.com/', color: '#A78BFA' },
  { id: 'botmaal', name: 'Botmaal', url: 'https://botmaal.mov/', color: '#34D399' },
  { id: 'maaltv', name: 'MaalTV', url: 'https://maaltv.mov/', color: '#60A5FA' },
  { id: 'maalvdo', name: 'MaalVDO', url: 'https://maalvdo.ac/', color: '#FBBF24' },
  { id: 'maal99', name: 'Maal99', url: 'https://maal99.net/', color: '#34D399' },
  { id: 'mastiwala', name: 'Mastiwala', url: 'https://mastiwala.com/', color: '#4ECDC4' },
  { id: 'serieswala', name: 'SeriesWala', url: 'https://serieswala.ac/', color: '#34D399' },
  { id: 'xmasti', name: 'Xmasti', url: 'https://xmasti.gg/', color: '#F87171' },
  { id: 'ymasti', name: 'Ymasti', url: 'https://ymasti.com/', color: '#4ECDC4' },
  { id: 'zmasti', name: 'Zmasti', url: 'https://zmasti.tv/', color: '#A78BFA' },
  { id: 'desivdo', name: 'DesiVDO', url: 'https://desivdo.now/', color: '#FBBF24' },
  { id: 'fapxseries', name: 'FapxSeries', url: 'https://fapxseries.com/', color: '#F472B6' },
  { id: 'oolveri', name: 'Oolveri', url: 'https://oolveri.net/', color: '#FBBF24' },
  { id: 'uncutmaza', name: 'UncutMaza', url: 'https://uncutmaza.adult/', color: '#34D399' },
  { id: 'fuckmaal', name: 'Fuckmaal', url: 'https://fuckmaal.com/', color: '#FF6B6B' },
];

// How-to steps shown under the hero (xmaal.net-style guidance)
const HOW_STEPS = [
  { icon: Compass, title: 'Find a Site', text: 'Browse the directory below — every card shows the site name and its live URL.' },
  { icon: MousePointerClick, title: 'Tap Visit', text: 'One tap on the Visit button opens the site in a new tab — no redirects, no wait.' },
  { icon: Shield, title: 'Watch & Enjoy', text: 'Stream directly on the source site. Come back anytime — the list stays fresh.' },
];

// --- Main Page ---
export default function Home() {
  const [sites, setSites] = useState<DirectorySite[]>(FALLBACK_SITES);
  const [query, setQuery] = useState('');
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Theme — 'dark' default, synced with localStorage & <html> class
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  useEffect(() => {
    try {
      const saved = localStorage.getItem('xhot-theme');
      const initial = saved === 'light' || saved === 'dark' ? saved : 'dark';
      setTheme(initial);
    } catch { setTheme('dark'); }
  }, []);
  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem('xhot-theme', next);
        if (next === 'dark') document.documentElement.classList.add('dark');
        else document.documentElement.classList.remove('dark');
      } catch {}
      return next;
    });
  }, []);

  // Load the enabled site list from the server (admin-managed).
  // The fallback list renders instantly first — the API only syncs admin
  // edits in the background, so the page is never blocked on network.
  const fetchSites = useCallback(async () => {
    try {
      const res = await fetch('/api/sites', { cache: 'no-store' });
      const data = await res.json();
      if (data.success && Array.isArray(data.sites) && data.sites.length > 0) setSites(data.sites);
    } catch { /* keep fallback list */ }
  }, []);

  useEffect(() => { fetchSites(); }, [fetchSites]);

  // Scroll-to-top visibility
  useEffect(() => {
    const handleScroll = () => { setShowScrollTop(window.scrollY > 400); };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Escape closes sidebar
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => { if (e.key === 'Escape') setSidebarOpen(false); };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, []);

  // Client-side search filter (name or URL match)
  const filteredSites = query.trim().length === 0
    ? sites
    : sites.filter((s) =>
        s.name.toLowerCase().includes(query.toLowerCase()) ||
        s.url.toLowerCase().includes(query.toLowerCase())
      );

  // Secret admin panel: logo 10-click trigger -> PIN dialog -> panel
  const [adminOpen, setAdminOpen] = useState(false);
  const [showPinDialog, setShowPinDialog] = useState(false);
  const logoClickCountRef = useRef(0);
  const logoClickTimestampRef = useRef(0);
  const [adminPin, setAdminPin] = useState('');
  const [adminSites, setAdminSites] = useState<AdminSite[]>([]);
  const [adminMode, setAdminMode] = useState<'none' | 'add' | 'edit'>('none');
  const [adminEditId, setAdminEditId] = useState<string | null>(null);
  const [adminForm, setAdminForm] = useState<AdminSiteForm>(EMPTY_ADMIN_FORM);
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminError, setAdminError] = useState('');
  const [adminMessage, setAdminMessage] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  const handleLogoClick = useCallback(() => {
    const now = Date.now();
    if (now - (logoClickTimestampRef.current || 0) > 12000) logoClickCountRef.current = 0;
    logoClickTimestampRef.current = now;
    logoClickCountRef.current += 1;
    if (logoClickCountRef.current >= 10) {
      logoClickCountRef.current = 0;
      setShowPinDialog(true);
    }
  }, []);

  const callAdminApi = useCallback(async (action: string, extra: Record<string, unknown> = {}) => {
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, pin: adminPin, ...extra }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || 'Request failed');
    return data;
  }, [adminPin]);

  const verifyAdminPin = useCallback(async (pin: string) => {
    setAdminBusy(true); setAdminError('');
    try {
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify-pin', pin }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Wrong PIN');
      setAdminPin(pin);
      setShowPinDialog(false);
      setAdminOpen(true);
      const sitesRes = await fetch(`/api/admin?pin=${encodeURIComponent(pin)}`);
      const sitesData = await sitesRes.json();
      if (sitesData.success) setAdminSites(sitesData.sites);
      return true;
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Wrong PIN';
      setAdminError(msg);
      setPinError(msg);
      return false;
    } finally { setAdminBusy(false); }
  }, []);

  const handleAdminSave = useCallback(async () => {
    setAdminError(''); setAdminMessage('');
    const name = adminForm.name.trim();
    const url = adminForm.url.trim();
    if (!name || name.length < 2) { setAdminError('Site name is required (2+ characters)'); return; }
    if (!/^https?:\/\/.+\..+/.test(url)) { setAdminError('Site URL must start with http:// or https://'); return; }
    setAdminBusy(true);
    try {
      const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || `site-${Date.now()}`;
      const sitePayload = {
        id: adminMode === 'edit' && adminEditId ? adminEditId : id,
        name, url,
        popularUrl: adminForm.popularUrl.trim(),
        modelsPath: adminForm.modelsPath.trim() || '/models/',
        color: adminForm.color,
        enabled: adminForm.enabled,
      };
      const action = adminMode === 'edit' ? 'update-site' : 'add-site';
      const extra = adminMode === 'edit' ? { id: adminEditId, site: sitePayload } : { site: sitePayload };
      const data = await callAdminApi(action, extra);
      if (data.sites) setAdminSites(data.sites);
      setAdminMessage(adminMode === 'edit' ? 'Site updated successfully' : 'Site added successfully');
      setAdminMode('none'); setAdminEditId(null);
      setAdminForm(EMPTY_ADMIN_FORM);
      // directory list changed — refetch the public list
      fetchSites();
    } catch (e) { setAdminError(e instanceof Error ? e.message : 'Save failed'); }
    finally { setAdminBusy(false); }
  }, [adminForm, adminMode, adminEditId, callAdminApi, fetchSites]);

  const handleAdminDelete = useCallback(async (id: string) => {
    setAdminError(''); setAdminMessage('');
    setAdminBusy(true);
    try {
      const data = await callAdminApi('delete-site', { id });
      if (data.sites) setAdminSites(data.sites);
      setAdminMessage('Site removed');
      fetchSites();
    } catch (e) { setAdminError(e instanceof Error ? e.message : 'Delete failed'); }
    finally { setAdminBusy(false); }
  }, [callAdminApi, fetchSites]);

  // --- Quick Add: paste a URL, everything else is auto-derived ---
  const [quickUrl, setQuickUrl] = useState('');
  // Random pleasant color from a fixed palette (no thought needed)
  const QUICK_COLORS = ['#FF6B6B', '#4ECDC4', '#A78BFA', '#F472B6', '#34D399', '#FBBF24', '#60A5FA', '#F87171', '#C084FC'];
  const deriveName = (raw: string): string => {
    try {
      const host = new URL(raw).hostname.replace(/^www\./, '');
      // "aagmaal.gg" -> "Aagmaal", "mx-series.tv" -> "MX Series"
      const brand = host.split('.')[0];
      return brand.charAt(0).toUpperCase() + brand.slice(1);
    } catch {
      return '';
    }
  };
  const normalizeUrl = (raw: string): string => {
    let u = raw.trim();
    if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
    return /\/$/.test(u) ? u : `${u}/`;
  };
  const handleQuickAdd = useCallback(async () => {
    setAdminError(''); setAdminMessage('');
    const raw = quickUrl.trim();
    if (!raw) { setAdminError('Paste a site URL first (e.g. https://example.com)'); return; }
    const url = normalizeUrl(raw);
    const name = deriveName(url);
    if (!name) { setAdminError('Invalid URL — must look like https://example.com'); return; }
    setAdminBusy(true);
    try {
      const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || `site-${Date.now()}`;
      const color = QUICK_COLORS[Math.floor(Math.random() * QUICK_COLORS.length)];
      const data = await callAdminApi('add-site', {
        site: { id, name, url, popularUrl: '', modelsPath: '/models/', color, enabled: true },
      });
      if (data.sites) setAdminSites(data.sites);
      setQuickUrl('');
      setAdminMessage(`"${name}" added to the directory`);
      fetchSites();
    } catch (e) { setAdminError(e instanceof Error ? e.message : 'Add failed'); }
    finally { setAdminBusy(false); }
  }, [quickUrl, callAdminApi, fetchSites]);

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">

      {/* ===== HEADER ===== */}
      <header className="border-b border-white/[0.06] sticky top-0 z-40 bg-background/85 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2.5 sm:py-3.5">
          <div className="flex items-center justify-between gap-2 sm:gap-3">
            {/* Logo — 10 quick clicks open the secret admin PIN dialog */}
            <div className="flex items-center gap-2 shrink-0 cursor-pointer select-none" onClick={handleLogoClick}>
              <div className="relative wobble">
                <img src="/logo.png" alt="Xmaal" className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl object-cover border-2 border-white/15 shadow-lg shadow-cyan-500/20" decoding="async" />
              </div>
              <div className="hidden sm:block">
                <h1 className="text-lg sm:text-xl font-black tracking-tight leading-none gradient-text">Xmaal</h1>
                <p className="text-[9px] text-muted-foreground tracking-widest uppercase font-semibold">{sites.length} Sites • Direct Links</p>
              </div>
              <h1 className="sm:hidden text-base font-black tracking-tight leading-none gradient-text">Xmaal</h1>
            </div>

            {/* Search — filters the directory */}
            <div className="flex-1 max-w-md mx-2 sm:mx-4 relative">
              <div className="glass rounded-xl p-0.5">
                <div className="relative flex items-center">
                  <Search className="absolute left-3 w-4 h-4 text-muted-foreground" />
                  <Input
                    type="text"
                    placeholder="Search sites by name or URL..."
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    className="h-10 pl-9 pr-9 py-1 bg-transparent border-0 text-foreground placeholder:text-muted-foreground focus-visible:ring-0 text-sm"
                  />
                  {query && (
                    <button onClick={() => setQuery('')} className="absolute right-2 w-5 h-5 rounded-full bg-[#8A8A9A]/20 flex items-center justify-center">
                      <X className="w-3 h-3 text-muted-foreground" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Right: live pill, theme toggle, mobile menu */}
            <div className="flex items-center gap-2 shrink-0">
              <span className="hidden md:inline-flex items-center gap-1.5 sticker-badge sticker-green" title="Live directory">
                <span className="live-dot" /> Live
              </span>
              <div className="hidden sm:flex glass rounded-lg px-2.5 py-1.5 text-[11px] text-muted-foreground">
                <span className="text-foreground font-semibold">{filteredSites.length}</span> {query ? 'matches' : 'sites'}
              </div>
              <button
                onClick={toggleTheme}
                className="flex items-center justify-center w-9 h-9 rounded-lg glass hover:bg-secondary transition-colors"
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              >
                {theme === 'dark' ? <Sun className="w-4 h-4 text-foreground/70" /> : <Moon className="w-4 h-4 text-foreground/70" />}
              </button>
              <button onClick={() => setSidebarOpen(true)} className="sm:hidden flex items-center justify-center w-9 h-9 rounded-lg glass" aria-label="Open menu">
                <Menu className="w-4 h-4 text-foreground/70" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* ===== HERO ===== */}
      <section className="relative overflow-hidden">
        {/* neon glow orbs + grid */}
        <div className="pointer-events-none absolute -top-20 -left-16 w-64 h-64 rounded-full bg-[#00D2FF]/15 blur-3xl orb-1" />
        <div className="pointer-events-none absolute -bottom-24 -right-12 w-72 h-72 rounded-full bg-[#FF2D75]/10 blur-3xl orb-2" />
        <div className="absolute inset-0 grid-bg opacity-60 pointer-events-none" />

        <div className="relative max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-8 sm:py-12">
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <span className="sticker-badge sticker-pink">★ 100% Free</span>
            <span className="sticker-badge sticker-cyan">⚡ One-Tap Access</span>
            <span className="sticker-badge sticker-yellow">🏆 {sites.length} Verified Sites</span>
          </div>
          <h2 className="hero-sticker-title text-3xl sm:text-5xl lg:text-6xl gradient-text mb-3 max-w-3xl">
            Every Site You Need, One Tap Away
          </h2>
          <p className="text-sm sm:text-base text-muted-foreground max-w-xl leading-relaxed mb-6">
            Xmaal is your direct directory — pick a site below, tap Visit, and you&apos;re watching in seconds. No redirects, no middle pages, no waiting.
          </p>

          {/* stat stickers */}
          <div className="flex flex-wrap items-stretch gap-2 sm:gap-3">
            <div className="stat-sticker">
              <span className="stat-num">{sites.length}</span>
              <span className="stat-label">Sites Listed</span>
            </div>
            <div className="stat-sticker">
              <span className="stat-num">1-Tap</span>
              <span className="stat-label">Direct Access</span>
            </div>
            <div className="stat-sticker">
              <span className="stat-num">0</span>
              <span className="stat-label">Redirects</span>
            </div>
            <div className="stat-sticker">
              <span className="stat-num">24/7</span>
              <span className="stat-label">Always On</span>
            </div>
          </div>
        </div>

        {/* source ticker */}
        <div className="ticker-wrap border-t border-white/[0.06] py-2 bg-background/40">
          <div className="ticker-track">
            {[...sites, ...sites].map((site, i) => (
              <span key={`${site.id}-${i}`} className="ticker-item">
                <Tv className="w-3 h-3" style={{ color: site.color }} />
                {site.name}
                <span className="text-white/20">•</span>
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* ===== DIRECTORY — the whole point of the site ===== */}
      <main className="flex-1 max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-8 w-full pb-24 sm:pb-8">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <span className="section-chip"><Globe className="w-3 h-3" /> Directory</span>
            <div>
              <h3 className="text-base sm:text-lg font-bold leading-tight">Pick a Site &amp; Start Watching</h3>
              <p className="text-[11px] sm:text-xs text-muted-foreground mt-0.5">Tap Visit to open the site in a new tab</p>
            </div>
          </div>
          <span className="text-[11px] text-muted-foreground font-semibold">{filteredSites.length} / {sites.length}</span>
        </div>

        {/* Site cards grid — renders instantly from the bundled list,
            never blocked on the API (it only syncs admin edits) */}
        {filteredSites.length > 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"
          >
            {filteredSites.map((site, idx) => (
              <motion.a
                key={site.id}
                href={site.url}
                target="_blank"
                rel="noopener noreferrer"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(idx * 0.05, 0.4), duration: 0.25 }}
                className="group relative flex items-center gap-3 rounded-xl border border-white/[0.08] bg-card/60 backdrop-blur px-4 py-4 transition-all duration-200 neon-ring"
              >
                <span className="card-strip" />
                <span
                  className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 font-black text-base"
                  style={{ background: `${site.color}22`, color: site.color, border: `1px solid ${site.color}55` }}
                >
                  {site.name.charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <h4 className="text-sm font-bold leading-tight truncate group-hover:text-[#00E5FF] transition-colors">{site.name}</h4>
                  <p className="text-[11px] text-muted-foreground truncate mt-0.5">{site.url.replace(/^https?:\/\//, '').replace(/\/$/, '')}</p>
                </div>
                <span className="shrink-0 flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11px] font-black uppercase tracking-wider bg-[#00D2FF]/10 text-[#00E5FF] border border-[#00D2FF]/30 group-hover:bg-[#00D2FF] group-hover:text-[#04202C] transition-all">
                  Visit <ExternalLink className="w-3 h-3" />
                </span>
              </motion.a>
            ))}
          </motion.div>
        ) : (
          <div className="text-center py-14">
            <Search className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
            <h3 className="text-lg font-semibold mb-1">No sites match &ldquo;{query}&rdquo;</h3>
            <p className="text-sm text-muted-foreground mb-4">Try a different name or URL part</p>
            <Button variant="outline" size="sm" onClick={() => setQuery('')} className="border-white/10 text-foreground hover:bg-white/5 text-xs">Clear search</Button>
          </div>
        )}

        {/* How it works */}
        <div className="mt-10 sm:mt-14">
          <div className="flex items-center gap-2.5 mb-4">
            <span className="section-chip"><Sparkles className="w-3 h-3" /> How It Works</span>
            <h3 className="text-base sm:text-lg font-bold">Three steps, zero friction</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {HOW_STEPS.map((step, i) => (
              <div key={step.title} className="group relative rounded-xl border border-white/[0.08] bg-card/60 backdrop-blur p-5 transition-all duration-200 neon-ring">
                <span className="card-strip" />
                <div className="flex items-center gap-3 mb-2.5">
                  <span className={`sticker-badge ${i === 0 ? 'sticker-cyan' : i === 1 ? 'sticker-yellow' : 'sticker-green'}`}>{i + 1}</span>
                  <step.icon className="w-5 h-5 text-[#00E5FF]" />
                </div>
                <h4 className="text-sm font-bold mb-1">{step.title}</h4>
                <p className="text-xs text-muted-foreground leading-relaxed">{step.text}</p>
              </div>
            ))}
          </div>
        </div>
      </main>

      {/* ===== FOOTER ===== */}
      <footer className="mt-auto border-t border-border bg-background">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-5">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <img src="/logo.png" alt="Xmaal" className="w-6 h-6 rounded object-cover" decoding="async" />
              <span className="text-sm font-semibold gradient-text">Xmaal</span>
            </div>
            <div className="flex items-center gap-2 flex-wrap justify-center">
              {sites.slice(0, 9).map((site) => (
                <a key={site.id} href={site.url} target="_blank" rel="noopener noreferrer" className="text-[10px] font-semibold text-muted-foreground hover:text-foreground transition-all flex items-center gap-1 rounded-full px-2 py-0.5 border border-white/10 hover:border-white/25 bg-white/[0.03]">
                  <span className="w-1.5 h-1.5 rounded-full" style={{ background: site.color }} />
                  {site.name}<ExternalLink className="w-2.5 h-2.5" />
                </a>
              ))}
            </div>
            <p className="text-[10px] gradient-text font-semibold">&copy; {new Date().getFullYear()} Xmaal</p>
            <a href="/privacy" className="text-[10px] text-muted-foreground hover:text-foreground transition-colors underline underline-offset-2">
              Privacy Policy
            </a>
          </div>
        </div>
      </footer>

      {/* Scroll to top */}
      <AnimatePresence>
        {showScrollTop && (
          <motion.button initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="fixed bottom-4 right-4 z-40 w-10 h-10 rounded-full bg-white/10 border border-white/10 flex items-center justify-center hover:bg-white/20 transition-colors" aria-label="Scroll to top">
            <ArrowUp className="w-4 h-4 text-white" />
          </motion.button>
        )}
      </AnimatePresence>

      {/* ===== MOBILE MENU ===== */}
      <AnimatePresence>
        {sidebarOpen && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" onClick={() => setSidebarOpen(false)} />
            <motion.div initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'spring', damping: 25, stiffness: 300 }} className="fixed top-0 right-0 bottom-0 z-50 w-[280px] bg-background border-l border-border flex flex-col overflow-hidden">
              <div className="flex items-center justify-between px-4 py-4 border-b border-white/[0.06]">
                <div className="flex items-center gap-2">
                  <img src="/logo.png" alt="Xmaal" className="w-7 h-7 rounded-lg object-cover" />
                  <span className="text-base font-bold gradient-text">Xmaal</span>
                </div>
                <button onClick={() => setSidebarOpen(false)} className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white/5 transition-colors">
                  <X className="w-5 h-5 text-muted-foreground" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto py-3">
                <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider px-3 mb-2">Quick Links</p>
                <a href="/privacy" className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-muted-foreground hover:bg-white/5">
                  <Shield className="w-5 h-5" /> Privacy Policy
                </a>
                <button onClick={() => { setSidebarOpen(false); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-muted-foreground hover:bg-white/5">
                  <ArrowUp className="w-5 h-5" /> Back to Top
                </button>
                <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider px-3 mt-4 mb-2">All Sites</p>
                {sites.map((site) => (
                  <a key={site.id} href={site.url} target="_blank" rel="noopener noreferrer" className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-muted-foreground hover:bg-white/5">
                    <span className="w-2 h-2 rounded-full" style={{ background: site.color }} />
                    <span className="flex-1 text-left truncate">{site.name}</span>
                    <ExternalLink className="w-3.5 h-3.5 opacity-40" />
                  </a>
                ))}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* ===== SECRET ADMIN: PIN DIALOG (after 10 logo clicks) ===== */}
      <AnimatePresence>
        {showPinDialog && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[110] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setShowPinDialog(false)}>
            <motion.div initial={{ scale: 0.92, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.92, opacity: 0 }} className="glass rounded-2xl border border-border w-full max-w-xs p-6" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-center w-12 h-12 rounded-xl bg-secondary mx-auto mb-4">
                <Lock className="w-6 h-6 text-foreground" />
              </div>
              <h2 className="text-base font-bold text-center mb-1">Admin Access</h2>
              <p className="text-[11px] text-muted-foreground text-center mb-4">Enter your security PIN to continue</p>
              <Input
                type="password"
                inputMode="numeric"
                autoFocus
                placeholder="• • • • • •"
                value={pinInput}
                onChange={(e) => { setPinInput(e.target.value.replace(/\D/g, '').slice(0, 12)); setPinError(''); }}
                onKeyDown={(e) => { if (e.key === 'Enter' && pinInput.length >= 4) verifyAdminPin(pinInput); }}
                className="text-center text-lg tracking-[0.3em] mb-2"
              />
              {pinError && <p className="text-[11px] text-red-400 text-center mb-2">{pinError}</p>}
              <Button className="w-full h-10 mt-1" disabled={adminBusy || pinInput.length < 4} onClick={() => verifyAdminPin(pinInput)}>
                {adminBusy ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : 'Unlock Admin Panel'}
              </Button>
              <button onClick={() => setShowPinDialog(false)} className="w-full text-[11px] text-muted-foreground hover:text-foreground mt-3 py-1">Cancel</button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ===== SECRET ADMIN PANEL ===== */}
      <AnimatePresence>
        {adminOpen && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[110] bg-black/80 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-6 overflow-y-auto">
            <motion.div initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 24, opacity: 0 }} className="glass rounded-2xl border border-border w-full max-w-lg my-4 max-h-[92vh] overflow-y-auto">
              {/* Panel header */}
              <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 border-b border-border bg-background/90 backdrop-blur">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-green-400" />
                  <div>
                    <h2 className="text-sm font-bold">Xmaal Admin</h2>
                    <p className="text-[10px] text-muted-foreground">Manage directory site links</p>
                  </div>
                </div>
                <button onClick={() => { setAdminOpen(false); setAdminMode('none'); }} className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white/5 transition-colors" aria-label="Close admin panel">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 sm:p-5">
                {adminError && <div className="mb-3 rounded-lg bg-red-500/10 border border-red-500/20 px-3 py-2 text-[11px] text-red-400">{adminError}</div>}
                {adminMessage && <div className="mb-3 rounded-lg bg-green-500/10 border border-green-500/20 px-3 py-2 text-[11px] text-green-400">{adminMessage}</div>}

                {/* QUICK ADD — paste a URL, name & color are auto-derived */}
                {adminMode === 'none' && (
                  <div className="mb-4 rounded-xl border border-[#00D2FF]/25 bg-[#00D2FF]/[0.04] p-3 sm:p-4">
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="text-xs font-semibold flex items-center gap-1.5"><Zap className="w-3.5 h-3.5 text-[#00E5FF]" /> Quick Add — paste a site URL</h3>
                      <span className="text-[9px] text-muted-foreground font-medium">name &amp; color auto</span>
                    </div>
                    <div className="flex gap-2">
                      <Input
                        type="url"
                        placeholder="https://example-site.com"
                        value={quickUrl}
                        onChange={(e) => setQuickUrl(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter' && !adminBusy) handleQuickAdd(); }}
                        className="h-9 text-sm flex-1"
                      />
                      <Button size="sm" className="h-9 px-4 text-xs shrink-0" disabled={adminBusy || !quickUrl.trim()} onClick={handleQuickAdd}>
                        {adminBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin mx-auto" /> : <><Plus className="w-3 h-3 mr-1" /> Add</>}
                      </Button>
                    </div>
                    {quickUrl.trim() && (
                      <p className="text-[10px] text-muted-foreground mt-2 flex items-center gap-1">
                        <Eye className="w-3 h-3" /> Will be added as <span className="text-[#00E5FF] font-semibold">{deriveName(normalizeUrl(quickUrl.trim())) || '— invalid —'}</span> ({normalizeUrl(quickUrl.trim())})
                      </p>
                    )}
                  </div>
                )}

                {/* Add/Edit site form */}
                {adminMode !== 'none' && (
                  <div className="mb-4 rounded-xl border border-border p-3 sm:p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold flex items-center gap-1.5"><Plus className="w-3.5 h-3.5" /> {adminMode === 'add' ? 'Add new site' : 'Update site'}</h3>
                      <button onClick={() => { setAdminMode('none'); setAdminEditId(null); setAdminForm(EMPTY_ADMIN_FORM); }} className="text-muted-foreground hover:text-foreground"><X className="w-3.5 h-3.5" /></button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[10px] text-muted-foreground mb-1 block">Site name *</label>
                        <Input placeholder="e.g. UlluHUB" value={adminForm.name} onChange={(e) => setAdminForm(f => ({ ...f, name: e.target.value }))} className="h-9 text-sm" />
                      </div>
                      <div>
                        <label className="text-[10px] text-muted-foreground mb-1 block">Badge color</label>
                        <div className="flex items-center gap-2">
                          <input type="color" value={adminForm.color} onChange={(e) => setAdminForm(f => ({ ...f, color: e.target.value }))} className="w-9 h-9 rounded-lg border border-border bg-transparent cursor-pointer" />
                          <span className="text-[10px] text-muted-foreground">{adminForm.color}</span>
                        </div>
                      </div>
                    </div>
                    <div>
                      <label className="text-[10px] text-muted-foreground mb-1 block">Site URL *</label>
                      <Input placeholder="https://example-site.com/" value={adminForm.url} onChange={(e) => setAdminForm(f => ({ ...f, url: e.target.value.trim() }))} className="h-9 text-sm" />
                    </div>
                    <div>
                      <label className="text-[10px] text-muted-foreground mb-1 block">Popular / trending page URL (optional)</label>
                      <Input placeholder="https://example-site.com/hot-web-series/" value={adminForm.popularUrl} onChange={(e) => setAdminForm(f => ({ ...f, popularUrl: e.target.value.trim() }))} className="h-9 text-sm" />
                    </div>
                    <div>
                      <label className="text-[10px] text-muted-foreground mb-1 block">Models page path (optional, starts with /)</label>
                      <Input placeholder="/models/" value={adminForm.modelsPath} onChange={(e) => setAdminForm(f => ({ ...f, modelsPath: e.target.value.trim() }))} className="h-9 text-sm" />
                    </div>
                    <label className="flex items-center gap-2 text-[11px] text-muted-foreground cursor-pointer">
                      <input type="checkbox" checked={adminForm.enabled} onChange={(e) => setAdminForm(f => ({ ...f, enabled: e.target.checked }))} className="accent-white w-3.5 h-3.5" />
                      Enabled (show this site in the Xmaal directory)
                    </label>
                    <Button size="sm" className="h-9 w-full text-xs" disabled={adminBusy} onClick={handleAdminSave}>
                      {adminBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin mx-auto" /> : adminMode === 'add' ? 'Add site' : 'Save changes'}
                    </Button>
                  </div>
                )}

                {/* Sites list */}
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-semibold">Sites ({adminSites.length})</h3>
                  {adminMode === 'none' && (
                    <Button size="sm" className="h-7 text-[11px] px-3" onClick={() => { setAdminMode('add'); setAdminEditId(null); setAdminForm(EMPTY_ADMIN_FORM); setAdminMessage(''); setAdminError(''); }}>
                      <Plus className="w-3 h-3 mr-1" /> Add site
                    </Button>
                  )}
                </div>
                <div className="space-y-2">
                  {adminSites.map((s) => (
                    <div key={s.id} className={`rounded-xl border p-3 flex items-center gap-3 ${s.enabled ? 'border-border' : 'border-border/50 opacity-60'}`}>
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="text-xs font-semibold truncate">{s.name}</p>
                          {!s.enabled && <span className="text-[9px] px-1.5 py-0.5 rounded bg-white/10 text-white/60">disabled</span>}
                        </div>
                        <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-[10px] text-muted-foreground hover:text-foreground truncate block">{s.url}</a>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button onClick={() => {
                          setAdminMode('edit'); setAdminEditId(s.id);
                          setAdminForm({ name: s.name, url: s.url, popularUrl: s.popularUrl || '', modelsPath: s.modelsPath || '', color: s.color, enabled: s.enabled });
                          setAdminMessage(''); setAdminError('');
                        }} className="w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-white/5" title="Update">
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => handleAdminDelete(s.id)} disabled={adminBusy} className="w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-red-400 hover:bg-red-500/10" title="Remove">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                  {adminSites.length === 0 && <p className="text-[11px] text-muted-foreground text-center py-6">No sites yet — add one above.</p>}
                </div>

                <p className="text-[9px] text-muted-foreground/60 text-center mt-4">After adding or updating a site, the directory list updates instantly.</p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
