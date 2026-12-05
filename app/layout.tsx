import type { Metadata } from "next";
import { Cinzel, Inter, JetBrains_Mono } from "next/font/google";
import { ALLIANCES, HOME } from "@/lib/config";
import { Suspense } from "react";
import { SiteNav } from "@/components/SiteNav";
import { SiteNavView } from "@/components/SiteNavView";
import { Freshness } from "@/components/Freshness";
import "./globals.css";

const display = Cinzel({ variable: "--font-display", subsets: ["latin"], weight: ["600", "700"] });
const body = Inter({ variable: "--font-body", subsets: ["latin"] });
const mono = JetBrains_Mono({ variable: "--font-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: `[${HOME.tag}] Roster Tracker`, template: `%s · [${HOME.tag}] Roster Tracker` },
  description: "Alliance member growth, participation, events and KvK from MightPulse data.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <body>
        <div className="wrap">
          <div className="topbar">
            <Suspense fallback={<SiteNavView tags={ALLIANCES.map((a) => a.tag)} path="" />}>
              <SiteNav tags={ALLIANCES.map((a) => a.tag)} />
            </Suspense>
            <Suspense fallback={null}>
              <Freshness />
            </Suspense>
          </div>
          {children}
        </div>
      </body>
    </html>
  );
}
