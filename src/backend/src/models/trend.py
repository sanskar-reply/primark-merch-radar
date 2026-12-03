from enum import Enum

from pydantic import BaseModel, Field


class Recommendation(str, Enum):
    BUY = "BUY"
    WATCH = "WATCH"
    REMOVE = "REMOVE"


class TrendSource(str, Enum):
    GOOGLE = "google_trends"
    YOUTUBE = "youtube"
    X = "x"
    TIKTOK = "tiktok"
    INSTAGRAM = "instagram"


class TrajectoryPoint(BaseModel):
    week: str
    score: int


class SubRegionScore(BaseModel):
    region: str
    country: str
    score: int
    rank: int | None = None
    percent_gain: int | None = None
    weeks_active: int = 1


class SocialWeekPoint(BaseModel):
    week: str  # YYYY-MM-DD (Monday)
    instagram: int = 0
    instagram_likes: int = 0
    instagram_comments: int = 0
    tiktok: int = 0
    tiktok_views: int = 0
    tiktok_likes: int = 0
    tiktok_comments: int = 0
    youtube: int = 0

    @property
    def total(self) -> int:
        return self.instagram + self.tiktok + self.youtube


class SafetyAdvisory(BaseModel):
    flagged: bool
    reason: str | None = None


class TopPost(BaseModel):
    url: str
    image_url: str | None = None
    caption: str | None = None
    likes_count: int = 0
    source: str = "instagram"


class Trend(BaseModel):
    id: str
    name: str
    recommendation: Recommendation
    confidence: float
    cluster: str | None = None
    trajectory: list[TrajectoryPoint] = []
    google_trends_history: list[TrajectoryPoint] = []  # real weekly Google Search interest (0-100, up to 52w)
    google_trends_percent_gain: int | None = None  # real rising % gain from BigQuery Google Trends
    google_trends_rank: int | None = None  # real rank (1-25) in BigQuery Google Trends
    subregion_interest: list[SubRegionScore] = []  # real sub-region interest scores
    data_completeness: str = "insufficient"  # "dual" | "google_trends" | "youtube" | "insufficient"
    social_history: list[SocialWeekPoint] = []  # raw weekly video counts per source
    top_post: TopPost | None = None
    slope_4w: float
    slope_4w_prior: float
    peak_value: int
    weeks_since_peak: int
    current_value: int
    related_queries_rising: list[str]
    related_queries_top: list[str]
    sources: list[TrendSource]
    source_count: int
    regions: list[str] = []
    safety_advisory: SafetyAdvisory
    summary: str
    why_signal: str = ""  # plain-English 1-line explanation of BUY / WATCH / REMOVE verdict
    vertical: str = "Music"  # "Music" | "Sport × Culture" | "Film & Gaming" | "Aesthetics"
    trajectory_stage: str = "Emerging"  # "Emerging" | "Accelerating" | "Peaking" | "Fading"
    evidence: list[dict] = []  # grounded source citations: [{"source", "metric", "detail"}]
    refreshed_at: str
    first_seen_at: str = ""  # ISO — set once on first discovery, never overwritten
    last_seen_at: str = ""  # ISO — updated every time the trend is re-discovered


class TrendCluster(BaseModel):
    id: str
    name: str
    trend_ids: list[str]
    description: str


class DashboardResponse(BaseModel):
    refreshed_at: str
    trends: list[Trend]
    clusters: list[TrendCluster]
    total_discovered: int
    total_classified_music: int


class RawSignal(BaseModel):
    raw_text: str
    source: TrendSource
    score: int = 0
    geo: str = "GB"
    metadata: dict = {}


class DesignConcept(BaseModel):
    aesthetic: str
    product_title: str
    search_keyword: str
    svg: str
    image_data_url: str | None = None
    demographic: str  # "gen_z" | "millennial"
    provenance: str = "ai"


class TechPack(BaseModel):
    sku: str
    name: str
    designer_notes: str
    materials: list[str]
    colorways: list[str]
    specifications: list[dict]
    manufacturing_lead_time: str
    target_cost_usd: float
    suggested_retail_gbp: float
    demographic: str
    provenance: str = "ai"


class TrendDesignResponse(BaseModel):
    trend_id: str
    gen_z: DesignConcept
    millennial: DesignConcept
    gen_z_tech_pack: TechPack
    millennial_tech_pack: TechPack
    generated_at: str


class SubmitTrendRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    hashtags: list[str] | None = None
    region: str | None = None
    force: bool = False


class OracleCandidate(BaseModel):
    name: str
    geo: str
    type: str
    momentum: str
    why: str
    hashtags: list[str]
    search_keyword: str
    google_trends_score: int | None = None
    sources: list[str]


class OraclePreviewResponse(BaseModel):
    generated_at: str
    regions: list[str]
    candidates: list[OracleCandidate]
    total_candidates: int
