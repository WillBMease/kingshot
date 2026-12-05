"use client";

import { usePathname } from "next/navigation";
import { SiteNavView } from "./SiteNavView";

export function SiteNav({ tags }: { tags: string[] }) {
  return <SiteNavView tags={tags} path={usePathname()} />;
}
