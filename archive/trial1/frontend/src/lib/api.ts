import type { DashboardResponse, RefreshJob, Trend } from "./types";

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api";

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

export async function triggerRefresh(region?: string): Promise<RefreshJob> {
  const url = region ? `${API_BASE}/refresh?region=${region}` : `${API_BASE}/refresh`;
  const res = await fetch(url, { method: "POST" });
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

export async function fetchRefreshStatus(jobId: string): Promise<RefreshJob> {
  const res = await fetch(`${API_BASE}/refresh/${jobId}`);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}
