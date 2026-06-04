import os

import numpy as np

from src.models.trend import Recommendation

_PEAK_HEADROOM = 0.85  # current must be below this fraction of peak to qualify for BUY
_MIN_WEEKS_SINCE_PEAK_FOR_REMOVE = 4
# Normalised slope thresholds (slope expressed as fraction of score range per week).
# 0.05 = score rising by 5% of its max range per week → BUY signal.
_BUY_THRESHOLD_NORM = float(os.getenv("SCORE_BUY_THRESHOLD", "0.05"))
_REMOVE_THRESHOLD_NORM = float(os.getenv("SCORE_REMOVE_THRESHOLD", "-0.05"))
_MAX_SLOPE_FOR_NORMALISE = 15.0  # used for confidence scaling only


def calculate_slope(weekly_scores: list[int], last_n_weeks: int = 4) -> float:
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
    """Returns (peak_value, weeks_since_peak)."""
    if not trajectory:
        return 0, 0
    peak_value = max(trajectory)
    peak_idx = len(trajectory) - 1 - trajectory[::-1].index(peak_value)
    weeks_since_peak = len(trajectory) - 1 - peak_idx
    return peak_value, weeks_since_peak


def recommendation_from_momentum(momentum: str) -> tuple[Recommendation, float]:
    """
    Bootstrap a recommendation from an oracle momentum hint when there isn't
    enough trajectory history for slope-based scoring.
    Confidence is deliberately moderate — we have limited data.
    """
    if momentum == "breaking":
        return Recommendation.BUY, 0.75
    if momentum == "rising":
        return Recommendation.BUY, 0.55
    if momentum == "peaked":
        return Recommendation.WATCH, 0.35
    return Recommendation.WATCH, 0.25


def compute_weekly_buzz(social_week: dict) -> float:
    """
    Convert one week of social engagement into a single dimensionless buzz score.
    Weights are chosen to normalise cross-platform scale differences:
    - TikTok views are 100-1000× larger than Instagram likes, so deflated.
    - Comments are weighted higher than likes (active vs passive engagement).
    """
    ig_score = social_week.get("instagram_likes", 0) * 2 + social_week.get("instagram_comments", 0) * 5
    tt_score = (
        social_week.get("tiktok_views", 0) * 0.01
        + social_week.get("tiktok_likes", 0) * 1
        + social_week.get("tiktok_comments", 0) * 3
    )
    yt_score = social_week.get("youtube", 0) * 10  # video count proxy (no view data)
    return ig_score + tt_score + yt_score


def social_buzz_slope(social_history: list[dict], last_n_weeks: int = 4) -> float:
    """Compute linear regression slope over weekly buzz scores."""
    if not social_history:
        return 0.0
    buzz = [compute_weekly_buzz(w) for w in social_history]
    if len(buzz) < 2:
        return 0.0
    y = buzz[-last_n_weeks:]
    if len(y) < 2:
        return 0.0
    x = list(range(len(y)))
    slope: float
    slope, _ = np.polyfit(x, y, 1)
    return float(slope)


def blend_slopes(norm_google_slope: float, buzz_slope: float) -> float:
    """Blend normalised Google slope (30%) with social buzz slope (70%).
    norm_google_slope is already in fractional units (raw_slope / score_range).
    buzz_slope is normalised to the same scale using a typical max weekly buzz delta.
    """
    _BUZZ_NORM = 500.0  # typical max weekly buzz change (yt_posts*10); scales to ~0.05–0.5 range
    buzz_normalised = float(np.clip(buzz_slope / _BUZZ_NORM, -1.0, 1.0)) * _BUY_THRESHOLD_NORM * 10
    return 0.3 * norm_google_slope + 0.7 * buzz_normalised


def get_recommendation(
    trajectory: list[int],
    current_value: int,
    peak_value: int,
) -> tuple[Recommendation, float]:
    raw_slope = calculate_slope(trajectory, 4)
    _, weeks_since_peak = get_peak_info(trajectory)

    # Normalise slope to score range so thresholds are scale-independent.
    score_range = max(peak_value, 1)
    norm_slope = raw_slope / score_range

    not_yet_peaked = current_value < peak_value * _PEAK_HEADROOM

    if norm_slope > _BUY_THRESHOLD_NORM and not_yet_peaked:
        recommendation = Recommendation.BUY
    elif norm_slope < _REMOVE_THRESHOLD_NORM and weeks_since_peak >= _MIN_WEEKS_SINCE_PEAK_FOR_REMOVE:
        recommendation = Recommendation.REMOVE
    else:
        recommendation = Recommendation.WATCH

    # Confidence: how far norm_slope is from zero, capped at 1.0
    confidence = min(abs(norm_slope) / _BUY_THRESHOLD_NORM, 1.0)

    return recommendation, confidence
