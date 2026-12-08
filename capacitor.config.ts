import { CapacitorConfig } from '@capacitor/cli';

// ============================================================================
// M Series Android App Configuration
// ============================================================================
// This is the config for the native Android APK build.
//
// To build for PRODUCTION (Play Store upload):
//   1. Deploy your Next.js site to a public HTTPS domain (e.g. Vercel, Netlify)
//   2. Update SERVER_URL below with your deployed domain
//   3. Run: bun run apk:release
//
// The APK wraps your website in a native Android shell — when users open the
// app, it loads your site in a full-screen WebView (no browser address bar).
// ============================================================================

// The URL where your site is deployed. Change this to your production domain.
const SERVER_URL = process.env.XHOT_APP_URL || 'http://10.28.239.171:3000';

const config: CapacitorConfig = {
  appId: 'com.xhotseries.app',
  appName: 'M Series',
  webDir: 'out', // unused when server.url is set, but required by Capacitor
  backgroundColor: '#0B0B0C',
  server: {
    url: SERVER_URL,
    cleartext: true, // HTTPS only — required for Play Store
  },
  android: {
    backgroundColor: '#0B0B0C',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false, // false for production
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1500,
      launchAutoHide: true,
      backgroundColor: '#0B0B0C',
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
      androidSpinnerStyle: 'large',
      iosSpinnerStyle: 'small',
      spinnerColor: '#999999',
      splashFullScreen: true,
      splashImmersive: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0B0B0C',
      overlaysWebView: false,
    },
    App: {
      // Handle back button to close in-app player instead of exiting
      // (handled in JS via @capacitor/app)
    },
  },
};

export default config;
