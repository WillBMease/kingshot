"use client";

import { useState } from "react";
import Link from "next/link";

/** Member portrait from the game CDN, falling back to their initial if there's none or it fails to load. */
export function Avatar({ src, name, size = 32 }: { src: string | null; name: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  const initial = [...name.trim()][0]?.toUpperCase() ?? "?";
  const style = { width: size, height: size, fontSize: Math.round(size * 0.42) };
  const cls = "flex-none rounded-lg border bg-well object-cover";
  if (!src || failed) {
    return <span className={`${cls} inline-flex items-center justify-center font-display font-bold text-muted-foreground`} style={style} aria-hidden>{initial}</span>;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- remote game CDN image; no optimization needed
    <img className={cls} src={src} alt="" width={size} height={size} style={style}
      loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
  );
}

/** Avatar + name (+ governor id) linking to the member page. Truncates long names. */
export function MemberLink({ uid, name, avatar, gid, size = 32, sub }: {
  uid: number | string; name: string; avatar: string | null; gid?: string | number | null; size?: number; sub?: React.ReactNode;
}) {
  return (
    <Link href={`/member/${uid}`} className="group flex min-w-0 items-center gap-2.5">
      <Avatar src={avatar} name={name} size={size} />
      <span className="min-w-0">
        <span className="block truncate font-medium group-hover:underline group-hover:underline-offset-2">{name}</span>
        {(sub ?? gid) != null && <span className="block truncate font-mono text-[11px] text-muted-foreground">{sub ?? gid}</span>}
      </span>
    </Link>
  );
}
