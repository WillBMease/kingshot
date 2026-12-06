"use client";

import { usePathname } from "next/navigation";
import { SiteNavView } from "./SiteNavView";

export function SiteNav({ tags, kid }: { tags: string[]; kid: number }) {
  return <SiteNavView tags={tags} kid={kid} path={usePathname()} />;
}
