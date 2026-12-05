"use client";

import { useState } from "react";

/** Member portrait from the game CDN, falling back to their initial if there's none or it fails to load. */
export function Avatar({ src, name, size = 32 }: { src: string | null; name: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  const initial = [...name.trim()][0]?.toUpperCase() ?? "?";
  const style = { width: size, height: size, fontSize: Math.round(size * 0.42) };
  if (!src || failed) {
    return <span className="avatar avatar-fallback" style={style} aria-hidden>{initial}</span>;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- remote game CDN image; no optimization needed
    <img className="avatar" src={src} alt="" width={size} height={size} style={style}
      loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
  );
}
