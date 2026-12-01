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

export interface EvidenceItem {
  source: string;
  metric: string;
  detail: string;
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
  vertical?: string;
  trajectory_stage?: string;
  evidence?: EvidenceItem[];
  refreshed_at: string;
  first_seen_at: string;
  last_seen_at: string;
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

export interface DesignConcept {
  aesthetic: string;
  product_title: string;
  search_keyword: string;
  svg: string;
  image_data_url?: string | null;
  demographic: string;
  provenance?: string;
}

export interface TechPack {
  sku: string;
  name: string;
  designer_notes: string;
  materials: string[];
  colorways: string[];
  specifications: { part: string; description: string }[];
  manufacturing_lead_time: string;
  target_cost_usd: number;
  suggested_retail_gbp: number;
  demographic: string;
  provenance?: string;
}

export interface UserProfile {
  email: string;
  name: string;
  initials: string;
  role: string;
  authenticated_via: string;
}

export interface SystemStatus {
  ai_provider: string;
  ai_configured: boolean;
  connectors: {
    gemini_ai: boolean;
    youtube_api: boolean;
    apify_social: boolean;
    google_trends_rss: boolean;
    apple_music_rss: boolean;
    music_press_rss: boolean;
  };
  time: string;
}

export interface TrendDesignResponse {
  trend_id: string;
  gen_z: DesignConcept;
  millennial: DesignConcept;
  gen_z_tech_pack: TechPack;
  millennial_tech_pack: TechPack;
  generated_at: string;
}

export interface SubmitTrendRequest {
  name: string;
  hashtags?: string[];
  region?: string;
  force?: boolean;
}

export interface OracleCandidate {
  name: string;
  geo: string;
  type: string;
  momentum: string;
  why: string;
  hashtags: string[];
  search_keyword: string;
  google_trends_score: number | null;
  sources: string[];
}

export interface OraclePreviewResponse {
  generated_at: string;
  regions: string[];
  candidates: OracleCandidate[];
  total_candidates: number;
}
