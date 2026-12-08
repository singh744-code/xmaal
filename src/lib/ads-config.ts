/**
 * Ad Configuration for xhotSeries
 * 
 * To add real ads, paste your ad code (HTML/JavaScript) into the appropriate slots below.
 * 
 * Supported ad networks:
 * - Google AdSense
 * - PropellerAds
 * - ExoClick
 * - Adsterra
 * - TrafficStars
 * - Any HTML/JS ad code
 * 
 * HOW TO USE:
 * 1. Sign up for an ad network (e.g., PropellerAds, Adsterra)
 * 2. Create ad zones for different sizes
 * 3. Paste the ad code into the corresponding slot below
 * 4. The ad will automatically appear on your site
 */

export interface AdSlot {
  id: string;
  name: string;
  description: string;
  /** HTML/JS ad code from your ad network. Leave empty to show placeholder. */
  code: string;
  /** Whether this ad slot is active */
  enabled: boolean;
}

export const AD_SLOTS: AdSlot[] = [
  // ===== HEADER BANNER =====
  {
    id: 'header-banner',
    name: 'Header Banner',
    description: 'Top of page, below navigation. Best size: 728x90 or responsive.',
    code: `
      <!-- PASTE YOUR HEADER BANNER AD CODE HERE -->
      <!-- Example: PropellerAds 728x90 banner -->
    `,
    enabled: true,
  },

  // ===== BETWEEN VIDEOS (appears after every 8 videos) =====
  {
    id: 'between-videos',
    name: 'Between Videos',
    description: 'Appears between video rows. Best size: 728x90 or 300x250.',
    code: `
      <!-- PASTE YOUR BETWEEN-VIDEOS AD CODE HERE -->
      <!-- Example: PropellerAds native banner -->
    `,
    enabled: true,
  },

  // ===== VIDEO SIDEBAR (desktop only) =====
  {
    id: 'sidebar',
    name: 'Sidebar Ad',
    description: 'Right sidebar on desktop. Best size: 300x250 or 300x600.',
    code: `
      <!-- PASTE YOUR SIDEBAR AD CODE HERE -->
      <!-- Example: 300x250 rectangle -->
    `,
    enabled: false,
  },

  // ===== FOOTER BANNER =====
  {
    id: 'footer-banner',
    name: 'Footer Banner',
    description: 'Bottom of page, above footer. Best size: 728x90.',
    code: `
      <!-- PASTE YOUR FOOTER BANNER AD CODE HERE -->
      <!-- Example: 728x90 leaderboard -->
    `,
    enabled: true,
  },

  // ===== POPUNDER / INTERSTITIAL =====
  {
    id: 'popunder',
    name: 'Popunder / Click Ad',
    description: 'Triggers on first click. Use popunder or interstitial code from your ad network.',
    code: `
      <!-- PASTE YOUR POPUNDER/INTERSTITIAL AD CODE HERE -->
      <!-- Example: PropellerAds popunder code -->
    `,
    enabled: false,
  },

  // ===== NATIVE AD (in-feed, matches video card style) =====
  {
    id: 'native-feed',
    name: 'Native In-Feed Ad',
    description: 'Blends into the video grid like a regular card. Best for native ad formats.',
    code: `
      <!-- PASTE YOUR NATIVE AD CODE HERE -->
      <!-- Example: Adsterra native banner -->
    `,
    enabled: false,
  },
];

/**
 * Get ad code for a specific slot
 */
export function getAdCode(slotId: string): string {
  const slot = AD_SLOTS.find(s => s.id === slotId);
  if (!slot || !slot.enabled) return '';
  
  // Trim whitespace and check if there's actual ad code (not just comments)
  const code = slot.code.trim();
  const lines = code.split('\n').filter(l => l.trim() && !l.trim().startsWith('<!--') && !l.trim().startsWith('//'));
  return lines.length > 0 ? code : '';
}

/**
 * Check if a slot has real ad code (not just comments/placeholders)
 */
export function hasRealAdCode(slotId: string): boolean {
  return getAdCode(slotId).length > 0;
}

/**
 * Check if popunder is enabled and has code
 */
export function isPopunderEnabled(): boolean {
  return hasRealAdCode('popunder');
}
