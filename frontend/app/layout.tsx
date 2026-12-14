import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import Link from "next/link";
import "./globals.css";
import { Navigation } from "@/components/navigation";
import { AuthProvider } from "@/lib/auth-context";
import { ThemeProvider, themeInitScript } from "@/lib/theme-context";
import { AnalyticsProvider } from "@/components/AnalyticsProvider";
import { Logo } from "@/components/ot/logo";

const sans = Inter({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const display = Space_Grotesk({ subsets: ["latin"], variable: "--font-display", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });

export const metadata: Metadata = {
  title: {
    default: "OpenThreat – Open Threat Intelligence",
    template: "%s · OpenThreat",
  },
  description:
    "Free, open-source vulnerability intelligence: every CVE from NVD, what attackers are exploiting right now (CISA KEV), and a private check of your own dependencies.",
  alternates: {
    types: {
      "application/rss+xml": [
        { url: "/api/v1/feeds/rss", title: "OpenThreat - Recent Vulnerabilities" },
        { url: "/api/v1/feeds/exploited", title: "OpenThreat - Actively Exploited Vulnerabilities" },
        { url: "/api/v1/feeds/critical", title: "OpenThreat - Critical Vulnerabilities" },
      ],
    },
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#07090d" },
    { media: "(prefers-color-scheme: light)", color: "#f5f7fa" },
  ],
};

const footerColumns = [
  {
    title: "Product",
    links: [
      { href: "/", label: "Threat Feed" },
      { href: "/my-stack", label: "My Stack" },
      { href: "/news", label: "Security News" },
      { href: "/site-stats", label: "Site Stats" },
    ],
  },
  {
    title: "Feeds & API",
    links: [
      { href: "/api/v1/feeds/rss", label: "RSS: Latest", external: true },
      { href: "/api/v1/feeds/exploited", label: "RSS: Exploited", external: true },
      { href: "/api/v1/feeds/critical", label: "RSS: Critical", external: true },
      { href: "/about#api", label: "API & Data" },
    ],
  },
  {
    title: "Project",
    links: [
      { href: "/about", label: "About" },
      { href: "https://github.com/hoodinformatik/OpenThreat", label: "GitHub", external: true },
      { href: "mailto:hoodinformatik@gmail.com", label: "Contact", external: true },
      { href: "/privacy", label: "Privacy" },
    ],
  },
];

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`dark ${sans.variable} ${display.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>
        <ThemeProvider>
          <AuthProvider>
            <AnalyticsProvider>
              <div className="page-backdrop" aria-hidden />
              <div className="flex min-h-screen flex-col overflow-x-hidden">
                <Navigation />
                <main className="container flex-1 pb-16 pt-24">{children}</main>
                <footer className="border-t border-border bg-card/30">
                  <div className="container grid gap-10 py-12 md:grid-cols-[1.4fr_repeat(3,1fr)]">
                    <div className="space-y-3">
                      <Logo />
                      <p className="max-w-xs text-sm text-muted-foreground">
                        Open-source vulnerability intelligence. Free for everyone, no account, no tracking of what you
                        check.
                      </p>
                      <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground/70">
                        Data: NVD · CISA KEV · OSV.dev
                      </p>
                    </div>
                    {footerColumns.map((col) => (
                      <div key={col.title}>
                        <h4 className="mb-3 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground/80">
                          {col.title}
                        </h4>
                        <ul className="space-y-2 text-sm">
                          {col.links.map((l) =>
                            "external" in l && l.external ? (
                              <li key={l.href}>
                                <a
                                  href={l.href}
                                  target={l.href.startsWith("http") ? "_blank" : undefined}
                                  rel="noopener noreferrer"
                                  className="text-muted-foreground transition-colors hover:text-foreground"
                                >
                                  {l.label}
                                </a>
                              </li>
                            ) : (
                              <li key={l.href}>
                                <Link href={l.href} className="text-muted-foreground transition-colors hover:text-foreground">
                                  {l.label}
                                </Link>
                              </li>
                            )
                          )}
                        </ul>
                      </div>
                    ))}
                  </div>
                  <div className="border-t border-border">
                    <div className="container flex flex-col gap-2 py-5 text-xs text-muted-foreground/70 sm:flex-row sm:items-center sm:justify-between">
                      <span>© {new Date().getFullYear()} OpenThreat · AGPL-3.0</span>
                      <span>Information is provided as is. Verify critical decisions with the vendor advisory.</span>
                    </div>
                  </div>
                </footer>
              </div>
            </AnalyticsProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
