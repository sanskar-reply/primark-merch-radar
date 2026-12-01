import numpy as np

from src.models.trend import Recommendation

_BUY_MOMENTUM_PCT = 20.0  # engagement up ≥20% over last 4w vs prior 4w → BUY
_REMOVE_MOMENTUM_PCT = -20.0  # engagement down ≥20% and past peak ≥4w → REMOVE
_MIN_WEEKS_SINCE_PEAK_FOR_REMOVE = 4
_PEAK_HEADROOM = 0.90  # current must be below 90% of peak to qualify for BUY


def compute_weekly_buzz(social_week: dict) -> float:
    """
    Absolute buzz score for display and peak tracking.
    TikTok views are deflated (÷100) to normalise cross-platform scale.
    """
    ig = social_week.get("instagram_likes", 0) * 2 + social_week.get("instagram_comments", 0) * 5
    tt = (
        social_week.get("tiktok_views", 0) * 0.01
        + social_week.get("tiktok_likes", 0) * 1.0
        + social_week.get("tiktok_comments", 0) * 3.0
    )
    yt = social_week.get("youtube", 0) * 10  # video count proxy
    return ig + tt + yt


def compute_weekly_volume(social_week: dict) -> float:
    """
    Post/video count signal for momentum calculation only.
    Uses counts (not views) because TikTok returns a fixed 135-video sample
    whose view counts are not evenly distributed across weeks — using raw
    counts avoids false momentum signals from sampling artefacts.
    """
    ig = social_week.get("instagram", 0) * 2  # weight IG posts slightly higher (harder to post)
    tt = social_week.get("tiktok", 0)
    yt = social_week.get("youtube", 0) * 3  # YouTube videos are high-intent content
    return ig + tt + yt


def buzz_metrics(social_history: list[dict]) -> dict:
    """
    Derive all scoring fields from 13 weeks of engagement data.
    - momentum_pct uses post/video COUNTS (sampling-bias-resistant)
    - peak_buzz / current_buzz use full engagement scores (for display)
    Returns dict with: current_buzz, peak_buzz, weeks_since_peak, data_weeks,
    momentum_pct (% Δ last 4w vs prior 4w), prior_momentum_pct.
    """
    if not social_history:
        return {
            "current_buzz": 0.0,
            "peak_buzz": 0.0,
            "weeks_since_peak": 0,
            "data_weeks": 0,
            "momentum_pct": 0.0,
            "prior_momentum_pct": 0.0,
        }

    buzz = [compute_weekly_buzz(w) for w in social_history]
    volume = [compute_weekly_volume(w) for w in social_history]
    data_weeks = sum(1 for v in volume if v > 0)

    peak_buzz = max(buzz) if buzz else 0.0
    peak_idx = len(buzz) - 1 - list(reversed(buzz)).index(peak_buzz) if peak_buzz > 0 else 0
    weeks_since_peak = len(buzz) - 1 - peak_idx
    current_buzz = buzz[-1] if buzz else 0.0

    # Momentum uses volume (post counts), not views — avoids TikTok sampling skew
    last4_vol = volume[-4:]
    prior4_vol = volume[-8:-4]
    avg_last4 = sum(last4_vol) / len(last4_vol) if last4_vol else 0.0
    avg_prior4 = sum(prior4_vol) / len(prior4_vol) if prior4_vol else 0.0

    if avg_prior4 > 0:
        momentum_pct = (avg_last4 - avg_prior4) / avg_prior4 * 100.0
    elif avg_last4 > 0:
        momentum_pct = 100.0  # new activity with no prior baseline
    else:
        momentum_pct = 0.0

    prior8_vol = volume[-12:-8]
    avg_prior8 = sum(prior8_vol) / len(prior8_vol) if prior8_vol else 0.0
    if avg_prior8 > 0:
        prior_momentum_pct = (avg_prior4 - avg_prior8) / avg_prior8 * 100.0
    else:
        prior_momentum_pct = 0.0

    return {
        "current_buzz": current_buzz,
        "peak_buzz": peak_buzz,
        "weeks_since_peak": weeks_since_peak,
        "data_weeks": data_weeks,
        "momentum_pct": round(momentum_pct, 1),
        "prior_momentum_pct": round(prior_momentum_pct, 1),
    }


def recommendation_from_buzz(metrics: dict) -> tuple[Recommendation, float]:
    """BUY/WATCH/REMOVE + confidence from engagement metrics."""
    momentum = metrics["momentum_pct"]
    weeks_since_peak = metrics["weeks_since_peak"]
    current_buzz = metrics["current_buzz"]
    peak_buzz = metrics["peak_buzz"]
    data_weeks = metrics["data_weeks"]

    not_yet_peaked = peak_buzz > 0 and current_buzz < peak_buzz * _PEAK_HEADROOM

    if momentum >= _BUY_MOMENTUM_PCT and not_yet_peaked:
        recommendation = Recommendation.BUY
    elif momentum <= _REMOVE_MOMENTUM_PCT and weeks_since_peak >= _MIN_WEEKS_SINCE_PEAK_FOR_REMOVE:
        recommendation = Recommendation.REMOVE
    else:
        recommendation = Recommendation.WATCH

    # Confidence: 60% signal strength, 40% data coverage
    signal_strength = min(abs(momentum) / 50.0, 1.0)  # 50% change = full signal confidence
    data_coverage = min(data_weeks / 8.0, 1.0)  # 8+ weeks with data = full coverage
    confidence = 0.6 * signal_strength + 0.4 * data_coverage

    return recommendation, round(confidence, 2)


def recommendation_from_momentum(momentum: str) -> tuple[Recommendation, float]:
    """Bootstrap recommendation from oracle hint when no engagement data exists."""
    if momentum == "breaking":
        return Recommendation.BUY, 0.70
    if momentum == "rising":
        return Recommendation.BUY, 0.50
    if momentum == "peaked":
        return Recommendation.WATCH, 0.30
    return Recommendation.WATCH, 0.20


def calculate_slope(weekly_scores: list[int], last_n_weeks: int = 4) -> float:
    """Linear regression slope — kept for trajectory chart continuity."""
    if len(weekly_scores) < 2:
        return 0.0
    y = weekly_scores[-last_n_weeks:]
    if len(y) < 2:
        return 0.0
    x = list(range(len(y)))
    slope: float
    slope, _ = np.polyfit(x, y, 1)
    return float(slope)


def get_peak_info(trajectory: list[int]) -> tuple[int, int]:
    """Returns (peak_value, weeks_since_peak) from synthetic trajectory."""
    if not trajectory:
        return 0, 0
    peak_value = max(trajectory)
    peak_idx = len(trajectory) - 1 - list(reversed(trajectory)).index(peak_value)
    weeks_since_peak = len(trajectory) - 1 - peak_idx
    return peak_value, weeks_since_peak


def derive_trajectory_stage(
    recommendation: Recommendation,
    slope_4w: float,
    weeks_since_peak: int,
    current_value: int = 0,
    peak_value: int = 0,
) -> str:
    """
    Map quantitative trend metrics into the 4 Watch.it SoW trajectory stages:
    Emerging | Accelerating | Peaking | Fading.
    """
    if recommendation == Recommendation.REMOVE or (slope_4w <= -15.0 and weeks_since_peak >= 2):
        return "Fading"
    if recommendation == Recommendation.BUY or slope_4w >= 20.0:
        return "Accelerating"
    if peak_value > 0 and current_value >= peak_value * 0.85 and weeks_since_peak <= 2 and slope_4w >= 0:
        return "Peaking"
    return "Emerging"
