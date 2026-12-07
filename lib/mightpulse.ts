// Minimal MightPulse API client (https://api.mightpulse.com). Server-only: needs MIGHTPULSE_KEY.
const BASE = "https://api.mightpulse.com/v1";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function apiGet<T = unknown>(
  path: string,
  { retries = 2, timeoutMs = 90_000 } = {},
): Promise<{ data: T; remainingDay: number | null }> {
  const key = process.env.MIGHTPULSE_KEY?.trim();
  if (!key) throw new Error("MIGHTPULSE_KEY is not set. Add it to web/.env.local");

  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(BASE + path, {
        headers: { Authorization: `Bearer ${key}`, "User-Agent": "alliance-roster-tracker/2.0" },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      if (attempt < retries) { await sleep(5000); continue; }
      throw err;
    }
    if (res.ok) {
      const remaining = res.headers.get("X-RateLimit-Remaining-Day");
      return { data: (await res.json()) as T, remainingDay: remaining ? Number(remaining) : null };
    }
    if (res.status === 429 && attempt < retries) {
      const wait = Number(res.headers.get("Retry-After") ?? 60);
      console.warn(`429 rate limited, waiting ${wait}s`);
      await sleep(wait * 1000);
      continue;
    }
    if (res.status >= 500 && attempt < retries) { await sleep(5000); continue; }
    throw new ApiError(res.status, `HTTP ${res.status} on ${path}: ${(await res.text()).slice(0, 300)}`);
  }
}

// Response shapes (only the fields we use)
export type ApiMember = {
  uid: number;
  governor_id?: number | null;
  fid?: number | null;
  nick_name?: string | null;
  power?: number | null;
  town_center_level?: number | null;
  kills?: number | null;
  alliance_rank?: number | null;
  alliance_rank_label?: string | null;
  avatar_url?: string | null;
};

export type ApiAlliance = {
  alliance?: {
    aid?: number; name?: string; abbr?: string; power?: number; count?: number;
    power_rank?: number; leader_name?: string;
  };
  members?: ApiMember[];
  roster?: ApiMember[];
  fresh?: boolean;
  cached_at?: number; // unix seconds: when the API's copy of this roster was taken
  age_seconds?: number;
  members_fresh?: number;
  members_pending?: number;
};

export type ApiBoard = {
  boards?: { key: string; rows?: { rank?: number; aid?: number; abbr?: string; name?: string; score?: number }[] }[];
};
