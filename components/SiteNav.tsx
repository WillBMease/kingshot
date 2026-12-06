"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { SiteNavView } from "./SiteNavView";

export function SiteNav({ tags, kid }: { tags: string[]; kid: number }) {
  const path = usePathname();
  const ref = useRef<HTMLDivElement>(null);
  // On phones the links scroll sideways: bring the current page's link into view.
  useEffect(() => {
    ref.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [path]);
  return <div ref={ref} className="min-w-0"><SiteNavView tags={tags} kid={kid} path={path} /></div>;
}
