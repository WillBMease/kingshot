import type { Metadata, Viewport } from "next";
import { Cinzel, Inter, JetBrains_Mono } from "next/font/google";
import { Suspense } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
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
  themeColor: "#09090b",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const tags = ALLIANCES.map((a) => a.tag);
  return (
    <html lang="en" className={cn("dark", display.variable, body.variable, mono.variable)}>
      <body className="min-h-dvh">
        <TooltipProvider delayDuration={200}>
          <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
            <div className="mx-auto flex max-w-[1240px] items-center justify-between gap-2 px-3 py-1.5 sm:gap-6 sm:px-5 sm:py-2">
              <Suspense fallback={<SiteNavView tags={tags} kid={KID} path="" />}>
                <SiteNav tags={tags} kid={KID} />
              </Suspense>
              <div className="flex flex-none items-center gap-1">
                <Link href="/search" aria-label="Find a player" title="Find a player"
                  className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
                  <Search className="size-4" />
                </Link>
                <Suspense fallback={null}>
                  <Freshness />
                </Suspense>
              </div>
            </div>
          </header>
          <main className="mx-auto max-w-[1240px] px-3 pt-4 pb-16 sm:px-5 sm:pt-6">{children}</main>
        </TooltipProvider>
      </body>
    </html>
  );
}
