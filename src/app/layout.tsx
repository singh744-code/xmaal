import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";

const inter = Inter({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Xmaal — Premium Video Directory",
  description: "Discover and stream the hottest web series from multiple sources. Your gateway to unlimited entertainment.",
  keywords: ["Xmaal", "streaming", "web series", "video directory", "entertainment"],
  manifest: "/manifest.json",
  icons: {
    icon: "/logo.png",
    apple: "/logo.png",
    shortcut: "/logo.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Xmaal",
  },
  applicationName: "Xmaal",
  formatDetection: {
    telephone: false,
  },
  other: {
    "monetag": "6cszY8kkmZXYYTA4VSgHeyJu2sncypg69WZ3djYAVvc2",
    "mobile-web-app-capable": "yes",
    "apple-mobile-web-app-capable": "yes",
    "apple-mobile-web-app-status-bar-style": "black-translucent",
    "apple-mobile-web-app-title": "Xmaal",
    "theme-color": "#0B0B0C",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Monetag verification meta tag is set via metadata.other below — no duplicate needed here */}
        {/* Monetag ad script — enables banner/native/push ads */}
        <script data-cfasync="false" src="https://3nbf4.com/act/files/monetag.js" async />
        {/* Theme init — runs before paint to prevent FOUC. Default: dark */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var t = localStorage.getItem('xhot-theme');
                  if (t !== 'light' && t !== 'dark') t = 'dark';
                  if (t === 'light') document.documentElement.classList.remove('dark');
                  else document.documentElement.classList.add('dark');
                } catch (e) {
                  document.documentElement.classList.add('dark');
                }
              })();
            `,
          }}
        />
      </head>
      <body
        className={`${inter.variable} antialiased bg-background text-foreground`}
      >
        {children}
        <Toaster />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator) {
                window.addEventListener('load', function() {
                  navigator.serviceWorker.register('/sw.js').then(function(reg) {
                    console.log('Monetag SW registered:', reg.scope);
                  }).catch(function(err) {
                    console.log('Monetag SW registration failed:', err);
                  });
                });
              }
            `,
          }}
        />
      </body>
    </html>
  );
}
