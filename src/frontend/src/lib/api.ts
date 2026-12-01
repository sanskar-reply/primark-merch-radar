import type { DashboardResponse, OraclePreviewResponse, RefreshJob, SubmitTrendRequest, SystemStatus, Trend, TrendDesignResponse, UserProfile } from "./types";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "/api";

export async function fetchDashboard(region?: string): Promise<DashboardResponse> {
  const url = region ? `${API_BASE}/trends?region=${region}` : `${API_BASE}/trends`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

export async function fetchTrend(id: string): Promise<Trend> {
  const res = await fetch(`${API_BASE}/trends/${id}`);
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
  const res = await fetch(url, { method: "POST" });
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

export async function triggerBackfill(): Promise<{ job_id: string | null; status: string; trend_count?: number; message?: string }> {
  const res = await fetch(`${API_BASE}/backfill`, { method: "POST" });
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

export async function fetchBackfillStatus(jobId: string): Promise<{ job_id: string; status: string; finished_at?: string; error?: string }> {
  const res = await fetch(`${API_BASE}/backfill/${jobId}`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

export async function fetchRefreshStatus(jobId: string): Promise<RefreshJob> {
  const res = await fetch(`${API_BASE}/refresh/${jobId}`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

export async function fetchTrendDesign(trendId: string, force = false): Promise<TrendDesignResponse> {
  const qs = force ? "?force=true" : "";
  const res = await fetch(`${API_BASE}/trends/${trendId}/design${qs}`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

export async function fetchCurrentUser(): Promise<UserProfile> {
  const res = await fetch(`${API_BASE}/me`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

export async function fetchSystemStatus(): Promise<SystemStatus> {
  const res = await fetch(`${API_BASE}/status`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

export async function backfillSingleTrend(trendId: string): Promise<Trend> {
  const res = await fetch(`${API_BASE}/trends/${trendId}/backfill`, { method: "POST" });
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

export async function triggerPreview(regions: string[]): Promise<OraclePreviewResponse> {
  const params = regions.map((r) => `regions=${r}`).join("&");
  const res = await fetch(`${API_BASE}/research/preview?${params}`, { method: "POST" });
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

export async function submitTrend(body: SubmitTrendRequest): Promise<Trend> {
  const res = await fetch(`${API_BASE}/trends/submit`, {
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
