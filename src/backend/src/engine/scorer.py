import numpy as np

from src.models.trend import Recommendation

_BUY_MOMENTUM_PCT = 20.0  # momentum up ≥20% over last 4w vs prior 4w → BUY
_REMOVE_MOMENTUM_PCT = -20.0  # momentum down ≥20% and past peak ≥4w → REMOVE
_MIN_WEEKS_SINCE_PEAK_FOR_REMOVE = 4
_PEAK_HEADROOM = 0.90  # current must be below 90% of peak to qualify for BUY


def compute_weekly_buzz(social_week: dict) -> float:
    """
    Absolute buzz score for display and peak tracking.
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
    Post/video count signal for momentum calculation.
    """
    ig = social_week.get("instagram", 0) * 2
    tt = social_week.get("tiktok", 0)
    yt = social_week.get("youtube", 0) * 3  # YouTube videos are high-intent content
    return ig + tt + yt


def buzz_metrics(social_history: list[dict]) -> dict:
    """
    Derive deterministic scoring fields from 13 weeks of YouTube/social data.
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

    last4_vol = volume[-4:]
    prior4_vol = volume[-8:-4]
    avg_last4 = sum(last4_vol) / len(last4_vol) if last4_vol else 0.0
    avg_prior4 = sum(prior4_vol) / len(prior4_vol) if prior4_vol else 0.0

    if avg_prior4 > 0:
        momentum_pct = (avg_last4 - avg_prior4) / avg_prior4 * 100.0
    elif avg_last4 > 0:
        momentum_pct = 100.0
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


def google_trends_metrics(gt_history: list[dict]) -> dict:
    """
    Derive deterministic scoring fields from real BigQuery / Alpha Google Trends
    weekly search interest (0-100 scale, up to 52 weeks).
    Uses the most recent 13 weeks for 4w-vs-prior-4w velocity and 13w peak headroom.
    """
    if not gt_history:
        return {
            "current_score": 0,
            "peak_score": 0,
            "weeks_since_peak": 0,
            "data_weeks": 0,
            "momentum_pct": 0.0,
            "prior_momentum_pct": 0.0,
        }

    recent = gt_history[-13:]
    scores = [int(p.get("score", 0)) for p in recent]
    data_weeks = sum(1 for s in scores if s > 0)

    peak_score = max(scores) if scores else 0
    peak_idx = len(scores) - 1 - list(reversed(scores)).index(peak_score) if peak_score > 0 else 0
    weeks_since_peak = len(scores) - 1 - peak_idx
    current_score = scores[-1] if scores else 0

    last4 = scores[-4:]
    prior4 = scores[-8:-4]
    avg_last4 = sum(last4) / len(last4) if last4 else 0.0
    avg_prior4 = sum(prior4) / len(prior4) if prior4 else 0.0

    if avg_prior4 > 0:
        momentum_pct = (avg_last4 - avg_prior4) / avg_prior4 * 100.0
    elif avg_last4 > 0:
        momentum_pct = 100.0
    else:
        momentum_pct = 0.0

    prior8 = scores[-12:-8]
    avg_prior8 = sum(prior8) / len(prior8) if prior8 else 0.0
    if avg_prior8 > 0:
        prior_momentum_pct = (avg_prior4 - avg_prior8) / avg_prior8 * 100.0
    else:
        prior_momentum_pct = 0.0

    return {
        "current_score": current_score,
        "peak_score": peak_score,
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

    signal_strength = min(abs(momentum) / 50.0, 1.0)
    data_coverage = min(data_weeks / 8.0, 1.0)
    confidence = 0.6 * signal_strength + 0.4 * data_coverage

    return recommendation, round(confidence, 2)


def compute_blended_metrics(
    gt_history: list[dict],
    social_history: list[dict],
    rising_percent_gain: int | None = None,
) -> dict:
    """
    Unified zero-synthetic deterministic scoring combining real Google Trends
    weekly search interest (60% weight when dual) and YouTube 13w volume (40% weight).

    If neither source has >= 2 active weeks, returns `has_real_data = False`
    and `data_completeness = "insufficient"` — never fabricates a BUY or slope.
    """
    gt = google_trends_metrics(gt_history)
    yt = buzz_metrics(social_history)

    has_gt = gt["data_weeks"] >= 2
    has_yt = yt["data_weeks"] >= 2

    if has_gt and has_yt:
        momentum = round(0.60 * gt["momentum_pct"] + 0.40 * yt["momentum_pct"], 1)
        prior_momentum = round(0.60 * gt["prior_momentum_pct"] + 0.40 * yt["prior_momentum_pct"], 1)
        current_val = gt["current_score"]
        peak_val = gt["peak_score"]
        weeks_since_peak = gt["weeks_since_peak"]
        data_weeks = max(gt["data_weeks"], yt["data_weeks"])
        completeness = "dual"
    elif has_gt:
        momentum = gt["momentum_pct"]
        prior_momentum = gt["prior_momentum_pct"]
        current_val = gt["current_score"]
        peak_val = gt["peak_score"]
        weeks_since_peak = gt["weeks_since_peak"]
        data_weeks = gt["data_weeks"]
        completeness = "google_trends"
    elif has_yt:
        momentum = yt["momentum_pct"]
        prior_momentum = yt["prior_momentum_pct"]
        current_val = int(yt["current_buzz"])
        peak_val = int(yt["peak_buzz"])
        weeks_since_peak = yt["weeks_since_peak"]
        data_weeks = yt["data_weeks"]
        completeness = "youtube"
    else:
        return {
            "has_real_data": False,
            "data_completeness": "insufficient",
            "recommendation": Recommendation.WATCH,
            "confidence": 0.0,
            "momentum_pct": 0.0,
            "prior_momentum_pct": 0.0,
            "current_value": 0,
            "peak_value": 0,
            "weeks_since_peak": 0,
            "data_weeks": 0,
        }

    not_yet_peaked = peak_val > 0 and current_val < peak_val * _PEAK_HEADROOM
    # Breakout rising search term in BigQuery (>= +200% gain) with non-negative velocity also qualifies
    is_breakout_gt = bool(rising_percent_gain is not None and rising_percent_gain >= 200 and momentum >= 0)

    if (momentum >= _BUY_MOMENTUM_PCT and not_yet_peaked) or (is_breakout_gt and not_yet_peaked):
        recommendation = Recommendation.BUY
    elif momentum <= _REMOVE_MOMENTUM_PCT and weeks_since_peak >= _MIN_WEEKS_SINCE_PEAK_FOR_REMOVE:
        recommendation = Recommendation.REMOVE
    else:
        recommendation = Recommendation.WATCH

    signal_strength = min(abs(momentum) / 50.0, 1.0)
    data_coverage = min(data_weeks / 8.0, 1.0)
    dual_bonus = 0.10 if completeness == "dual" else 0.0
    confidence = min(1.0, round(0.55 * signal_strength + 0.35 * data_coverage + dual_bonus, 2))

    return {
        "has_real_data": True,
        "data_completeness": completeness,
        "recommendation": recommendation,
        "confidence": confidence,
        "momentum_pct": momentum,
        "prior_momentum_pct": prior_momentum,
        "current_value": int(current_val),
        "peak_value": int(peak_val),
        "weeks_since_peak": int(weeks_since_peak),
        "data_weeks": int(data_weeks),
    }


def calculate_slope(weekly_scores: list[int], last_n_weeks: int = 4) -> float:
    """Linear regression slope helper."""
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
    """Returns (peak_value, weeks_since_peak) from a weekly score list."""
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
    has_real_data: bool = True,
) -> str:
    """
    Map quantitative trend metrics into the 4 Watch.it SoW trajectory stages:
    Emerging | Accelerating | Peaking | Fading (or Insufficient Data when unbacked).
    """
    if not has_real_data:
        return "Emerging"
    if recommendation == Recommendation.REMOVE or (slope_4w <= -15.0 and weeks_since_peak >= 2):
        return "Fading"
    if recommendation == Recommendation.BUY or slope_4w >= 20.0:
        return "Accelerating"
    if peak_value > 0 and current_value >= peak_value * 0.85 and weeks_since_peak <= 2 and slope_4w >= 0:
        return "Peaking"
    return "Emerging"
