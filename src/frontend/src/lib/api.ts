import type {
  DashboardResponse,
  MarketCompareResponse,
  OraclePreviewResponse,
  ProactivePlaysResponse,
  RefreshJob,
  SubmitTrendRequest,
  SystemStatus,
  Trend,
  TrendDesignResponse,
  TrendHistoryResponse,
  UserProfile,
  WatchlistResponse,
  WatchlistStatus,
} from "./types";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "/api";

let _authTokenProvider: (() => Promise<string | null>) | null = null;

export function setAuthTokenProvider(fn: (() => Promise<string | null>) | null) {
  _authTokenProvider = fn;
}

async function apiFetch(url: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers ?? {});
  if (_authTokenProvider) {
    try {
      const token = await _authTokenProvider();
      if (token) headers.set("Authorization", `Bearer ${token}`);
    } catch {
      // fall through unauthenticated
    }
  }
  return fetch(url, { ...init, headers });
}

export async function fetchDashboard(region?: string): Promise<DashboardResponse> {
  const url = region ? `${API_BASE}/trends?region=${region}` : `${API_BASE}/trends`;
  const res = await apiFetch(url);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

export async function fetchTrend(id: string): Promise<Trend> {
  const res = await apiFetch(`${API_BASE}/trends/${id}`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

export async function triggerRefresh(
  region?: string,
  dryRun?: boolean,
  demographic?: string,
  days?: number
): Promise<RefreshJob> {
  const params = new URLSearchParams();
  if (region) params.set("region", region);
  if (dryRun) params.set("dry_run", "true");
  if (demographic && demographic !== "all") params.set("demographic", demographic);
  if (days && days !== 90) params.set("days", String(days));
  const qs = params.toString();
  const url = qs ? `${API_BASE}/refresh?${qs}` : `${API_BASE}/refresh`;
  const res = await apiFetch(url, { method: "POST" });
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

export async function fetchRefreshStatus(jobId: string): Promise<RefreshJob> {
  const res = await apiFetch(`${API_BASE}/refresh/${jobId}`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

export async function fetchTrendDesign(trendId: string, force = false): Promise<TrendDesignResponse> {
  const qs = force ? "?force=true" : "";
  const res = await apiFetch(`${API_BASE}/trends/${trendId}/design${qs}`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

export async function fetchCurrentUser(): Promise<UserProfile> {
  const res = await apiFetch(`${API_BASE}/me`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

export async function fetchSystemStatus(): Promise<SystemStatus> {
  const res = await apiFetch(`${API_BASE}/status`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

export async function triggerPreview(regions: string[]): Promise<OraclePreviewResponse> {
  const params = regions.map((r) => `regions=${r}`).join("&");
  const res = await apiFetch(`${API_BASE}/research/preview?${params}`, { method: "POST" });
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

export async function submitTrend(body: SubmitTrendRequest): Promise<Trend> {
  const res = await apiFetch(`${API_BASE}/trends/submit`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { detail?: string }).detail ?? `API error ${res.status}`);
  }
  return res.json();
}

export async function fetchTrendHistory(days = 7, region?: string): Promise<TrendHistoryResponse> {
  const params = new URLSearchParams({ days: String(days) });
  if (region) params.set("region", region);
  const res = await apiFetch(`${API_BASE}/trends/history?${params.toString()}`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

export async function fetchMarketCompare(source = "ES", target = "GB"): Promise<MarketCompareResponse> {
  const params = new URLSearchParams({ source, target });
  const res = await apiFetch(`${API_BASE}/compare/markets?${params.toString()}`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

export async function fetchProactivePlays(limit = 6): Promise<ProactivePlaysResponse> {
  const res = await apiFetch(`${API_BASE}/compare/proactive?limit=${limit}`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

export async function fetchWatchlist(): Promise<WatchlistResponse> {
  const res = await apiFetch(`${API_BASE}/watchlist`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

export async function updateWatchlist(trendId: string, status: WatchlistStatus): Promise<WatchlistResponse> {
  const res = await apiFetch(`${API_BASE}/watchlist/${trendId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status }),
  });
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}
