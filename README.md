# Xmaal — Premium Video Directory

Xmaal is a video directory that lists web series from multiple streaming sources in one place. It aggregates listings from several sites, shows them in a fast, app-like UI, and lets you search, sort and play content via an in-app proxy player.

## Features

- **Multi-source aggregation** — videos and models from all configured streaming sites, merged into one feed
- **Sort modes** — New, Old, Popular and Best (popularity scoring from trending pages, position and views)
- **Models directory** — actress/model listings with per-source video counts
- **In-app player** — plays the original site through a server-side proxy for reliability
- **Thumbnail proxy** — images served through `/api/thumb` to avoid hotlink blocks
- **PWA** — installable, dark/light theme, mobile-first responsive design
- **Secret admin panel** — manage streaming site links without redeploying

## Secret Admin Panel

1. Click the **site logo 10 times** (within 12 seconds)
2. Enter the security PIN
3. Add / update / remove streaming site links — changes apply instantly (no redeploy needed)

Site links and the PIN are stored in `db/sites.json` (server-side) and persist across restarts.

## Tech stack

- Next.js (App Router) + TypeScript
- Tailwind CSS + shadcn/ui + Framer Motion
- z-ai-web-dev-sdk `page_reader` for fetching source site HTML
- Capacitor (Android build available in `android/`)

## Getting started

```bash
bun install        # or: npm install
bun run dev        # or: npm run dev
```

Open http://localhost:3000

## Project structure

```
src/
  app/
    page.tsx                 # main UI (feed, sources, player, admin panel)
    privacy/page.tsx         # privacy policy page
    api/
      videos/route.ts        # video aggregation API (all sources)
      models/route.ts        # models directory API
      models/[id]/route.ts   # per-model videos API
      admin/route.ts         # secret admin API (PIN-protected)
      thumb/route.ts         # thumbnail proxy with caching
      proxy/route.ts         # in-app player page proxy
  lib/
    sites.ts                 # dynamic site config store (db/sites.json)
db/
  sites.json                 # admin-managed site list + PIN
```

## Deployment notes

- The app needs a Node/Bun runtime with filesystem write access to `db/` (the admin panel writes there).
- On serverless platforms without writable disk, swap the file store in `src/lib/sites.ts` for a database or KV store.

## Legal

Xmaal is a directory of third-party content and hosts no videos itself. See the in-site [Privacy Policy](src/app/privacy/page.tsx).
