import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy — Xmaal",
  description: "How Xmaal handles your data, cookies and third-party content.",
};

const sections = [
  {
    title: "1. Overview",
    body: [
      "Xmaal is a video directory that indexes and lists web series from multiple third-party streaming sources. We do not host, upload or own any of the video content shown on this site. All videos are embedded or linked from their original source sites, and playback happens through those sources.",
      "This policy explains what information we collect, how we use it, and the choices you have. By using Xmaal you agree to the practices described here.",
    ],
  },
  {
    title: "2. Information we collect",
    body: [
      "We do not require an account and we do not ask for your name, email address or phone number. The site works without any sign-up.",
      "Like most websites, our servers automatically receive standard technical data when you visit: your IP address, browser type, device type, pages requested and timestamps. This data is used only to serve the site, keep it secure and diagnose errors.",
      "Search terms you type on Xmaal are processed to filter the listing in your browser and on our server for the search request. They are not stored long-term or linked to your identity.",
    ],
  },
  {
    title: "3. Local storage",
    body: [
      "Xmaal saves a few preferences in your browser's local storage, such as your theme choice (dark/light mode). These stay on your device and can be cleared anytime from your browser settings.",
      "We do not use local storage to track you across other websites.",
    ],
  },
  {
    title: "4. Cookies and advertising",
    body: [
      "The site may display advertisements served by third-party ad networks. These partners may use cookies or similar technologies to show you ads and measure their performance. Which ads you see and how those networks use their data is governed by their own privacy policies, not this one.",
      "You can block or delete third-party cookies in your browser settings at any time. Blocking them will not break the core functionality of Xmaal.",
    ],
  },
  {
    title: "5. Third-party content",
    body: [
      "All videos, thumbnails and series information on Xmaal come from external streaming sites. When you open a video, your request may be proxied through our server to load the original page reliably, and the content is delivered by the original source.",
      "These external sites may have their own data practices. We encourage you to review the privacy policies of any third-party site you visit from Xmaal. We are not responsible for their content or their handling of your data.",
    ],
  },
  {
    title: "6. Children",
    body: [
      "Xmaal is intended for adults only. The site lists web series from streaming sources that may include mature (18+) content. It is not directed at children under 18, and we do not knowingly collect any personal information from children.",
    ],
  },
  {
    title: "7. Your choices",
    body: [
      "You can clear your browser's cookies and local storage to remove any stored preferences. You can use ad-blocking tools to limit third-party tracking. Because we do not maintain user profiles, there is no account data for you to request, export or delete.",
    ],
  },
  {
    title: "8. Changes to this policy",
    body: [
      "We may update this privacy policy from time to time to reflect changes in how the site works or in legal requirements. The latest version will always be available on this page.",
    ],
  },
  {
    title: "9. Contact",
    body: [
      "If you have any questions about this policy or about Xmaal, you can reach out through the GitHub repository that hosts this project.",
    ],
  },
];

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <a href="/" className="inline-flex items-center gap-2 mb-6 text-sm text-muted-foreground hover:text-foreground transition-colors">
          ← Back to Xmaal
        </a>

        <h1 className="text-2xl sm:text-3xl font-bold mb-2">Privacy Policy</h1>
        <p className="text-xs text-muted-foreground mb-8">Last updated: December 2026</p>

        <div className="space-y-8">
          {sections.map((section) => (
            <section key={section.title}>
              <h2 className="text-base sm:text-lg font-semibold mb-2">{section.title}</h2>
              {section.body.map((p, i) => (
                <p key={i} className="text-sm leading-relaxed text-muted-foreground mb-2">
                  {p}
                </p>
              ))}
            </section>
          ))}
        </div>

        <div className="mt-12 pt-6 border-t border-border">
          <p className="text-xs text-muted-foreground">
            Xmaal is a directory of third-party content and hosts no videos itself.
          </p>
        </div>
      </div>
    </div>
  );
}
