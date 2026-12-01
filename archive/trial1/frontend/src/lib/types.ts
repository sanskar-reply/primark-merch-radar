export type Recommendation = "BUY" | "WATCH" | "REMOVE";
export type TrendSource =
  | "google_trends"
  | "youtube"
  | "x"
  | "tiktok"
  | "instagram";

export interface TrajectoryPoint {
  week: string;
  score: number;
}

export interface SocialWeekPoint {
  week: string;
  instagram: number;
  instagram_likes: number;
  instagram_comments: number;
  tiktok: number;
  tiktok_views: number;
  tiktok_likes: number;
  tiktok_comments: number;
  youtube: number;
}

export interface SafetyAdvisory {
  flagged: boolean;
  reason: string | null;
}

export interface TopPost {
  url: string;
  image_url: string | null;
  caption: string | null;
  likes_count: number;
  source: string;
}

export interface Trend {
  id: string;
  name: string;
  recommendation: Recommendation;
  confidence: number;
  cluster: string | null;
  trajectory: TrajectoryPoint[];
  social_history: SocialWeekPoint[];
  top_post: TopPost | null;
  slope_4w: number;
  slope_4w_prior: number;
  peak_value: number;
  weeks_since_peak: number;
  current_value: number;
  related_queries_rising: string[];
  related_queries_top: string[];
  sources: TrendSource[];
  source_count: number;
  regions: string[];
  safety_advisory: SafetyAdvisory;
  summary: string;
  refreshed_at: string;
}

export interface TrendCluster {
  id: string;
  name: string;
  trend_ids: string[];
  description: string;
}

export interface DashboardResponse {
  refreshed_at: string;
  trends: Trend[];
  clusters: TrendCluster[];
  total_discovered: number;
  total_classified_music: number;
}

export interface RefreshJob {
  job_id: string | null;
  status: "running" | "done" | "failed" | "already_running";
  started_at?: string;
  finished_at?: string;
  error?: string;
  message?: string;
}
