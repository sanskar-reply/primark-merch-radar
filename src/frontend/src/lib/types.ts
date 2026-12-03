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

export interface SubRegionScore {
  region: string;
  country: string;
  score: number;
  rank?: number | null;
  percent_gain?: number | null;
  weeks_active?: number;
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
  google_trends_history?: TrajectoryPoint[];
  google_trends_percent_gain?: number | null;
  google_trends_rank?: number | null;
  subregion_interest?: SubRegionScore[];
  data_completeness?: "dual" | "google_trends" | "youtube" | "insufficient" | string;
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
  why_signal?: string;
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
    bigquery_google_trends?: boolean;
    google_trends_alpha?: boolean;
    youtube_api: boolean;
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

export interface HistoryLogItem {
  logged_date: string;
  trend_id: string;
  name: string;
  vertical: string;
  regions: string[];
  recommendation: Recommendation;
  confidence: number;
  slope_4w: number;
  gt_rank: number | null;
  gt_percent_gain: number | null;
  yt_videos_13w: number;
  data_completeness: string;
  summary: string;
}

export interface TrendHistoryResponse {
  days: number;
  region: string;
  dates_logged: number;
  total_entries: number;
  snapshots_by_date: { date: string; count: number; trends: HistoryLogItem[] }[];
  movers: {
    new_entrants: HistoryLogItem[];
    upgraded_to_buy: HistoryLogItem[];
    fading_or_dropped: HistoryLogItem[];
  };
}

export interface MarketProfile {
  code: string;
  name: string;
  stores: number;
  population_m: number;
  gdp_per_capita_usd: number;
  flagships: string[];
}

export interface MarketOpportunity {
  term: string;
  source_geo: string;
  target_geo: string;
  source_score: number;
  source_rank: number | null;
  source_percent_gain: number | null;
  source_subregions: SubRegionScore[];
  target_score: number;
  target_rank: number | null;
  target_subregions: SubRegionScore[];
  opportunity_score: number;
  commercial_multiplier: number;
  dual_series: { week: string; source_score: number; target_score: number }[];
  spillover_verdict: "HIGH_OPPORTUNITY" | "MONITOR" | "LOCAL_ONLY" | string;
  commercial_brief: string;
  flagship_rollout: string;
}

export interface MarketCompareResponse {
  source_geo: string;
  target_geo: string;
  market_profile: {
    source: MarketProfile;
    target: MarketProfile;
    store_ratio: number;
    gdp_ratio: number;
    population_ratio: number;
    composite_multiplier: number;
    formula: string;
  };
  opportunities: MarketOpportunity[];
  total_source_terms: number;
  total_target_terms: number;
}

export type WatchlistStatus = "watching" | "shortlisted" | "approved" | "none";

export interface WatchlistResponse {
  user: string;
  items: Record<string, { status: Exclude<WatchlistStatus, "none">; updated_at: string }>;
  count: number;
}

export interface ProactivePlay extends MarketOpportunity {
  where_breaking: string;
  where_to_stock_first: string;
  why_it_matters_here: string;
  market_profile?: MarketCompareResponse["market_profile"];
}

export interface ProactivePlaysResponse {
  plays: ProactivePlay[];
  markets_scanned: number;
  commercial_signals_evaluated: number;
}
