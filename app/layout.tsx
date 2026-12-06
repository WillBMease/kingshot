import type { Metadata, Viewport } from "next";
import { Cinzel, Inter, JetBrains_Mono } from "next/font/google";
import { Suspense } from "react";
import { ALLIANCES, HOME, KID } from "@/lib/config";
import { SiteNav } from "@/components/SiteNav";
import { SiteNavView } from "@/components/SiteNavView";
import { Freshness } from "@/components/Freshness";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import "./globals.css";

const display = Cinzel({ variable: "--font-cinzel", subsets: ["latin"], weight: ["600", "700"] });
const body = Inter({ variable: "--font-body", subsets: ["latin"] });
const mono = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: `[${HOME.tag}] Roster Tracker`, template: `%s · [${HOME.tag}] Roster Tracker` },
  description: "Alliance member growth, participation, events and KvK from MightPulse data.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3f2ee" },
    { media: "(prefers-color-scheme: dark)", color: "#09090b" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const tags = ALLIANCES.map((a) => a.tag);
  return (
    <html lang="en" className={cn(display.variable, body.variable, mono.variable)}>
      <body className="min-h-dvh">
        <TooltipProvider delayDuration={200}>
          <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
            <div className="mx-auto flex max-w-[1240px] flex-col gap-x-6 gap-y-1 px-3 pt-2 pb-1.5 sm:px-5 lg:flex-row lg:items-center lg:justify-between lg:py-2.5">
              <Suspense fallback={<SiteNavView tags={tags} kid={KID} path="" />}>
                <SiteNav tags={tags} kid={KID} />
              </Suspense>
              <Suspense fallback={null}>
                <Freshness />
              </Suspense>
            </div>
          </header>
          <main className="mx-auto max-w-[1240px] px-3 pt-4 pb-16 sm:px-5 sm:pt-6">{children}</main>
        </TooltipProvider>
      </body>
    </html>
  );
}
