// Shared cache lifetime for the heavy page loaders ("use cache: remote", shared across all server
// instances). Collection runs hourly, so pages can be up to ~15 minutes behind; in exchange the
// database is read once per window instead of on every view, keeping network transfer inside the
// database plan's monthly allowance (it ran out on 2026-12-12 and suspended the database).
export const DATA_CACHE = { stale: 300, revalidate: 900, expire: 3600 } as const;
