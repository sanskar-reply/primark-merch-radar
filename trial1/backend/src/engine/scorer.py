import os

import numpy as np

from src.models.trend import Recommendation

_BUY_THRESHOLD = float(os.getenv("SCORE_BUY_THRESHOLD", "2.0"))
_REMOVE_THRESHOLD = float(os.getenv("SCORE_REMOVE_THRESHOLD", "-2.0"))
_PEAK_HEADROOM = 0.85  # current must be below this fraction of peak to qualify for BUY
_MIN_WEEKS_SINCE_PEAK_FOR_REMOVE = 4
_MAX_SLOPE_FOR_NORMALISE = 15.0  # clamp before normalising to confidence 0-1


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


def get_recommendation(
    trajectory: list[int],
    current_value: int,
    peak_value: int,
) -> tuple[Recommendation, float]:
    slope_4w = calculate_slope(trajectory, 4)
    _, weeks_since_peak = get_peak_info(trajectory)

    not_yet_peaked = current_value < peak_value * _PEAK_HEADROOM

    if slope_4w > _BUY_THRESHOLD and not_yet_peaked:
        recommendation = Recommendation.BUY
    elif slope_4w < _REMOVE_THRESHOLD and weeks_since_peak >= _MIN_WEEKS_SINCE_PEAK_FOR_REMOVE:
        recommendation = Recommendation.REMOVE
    else:
        recommendation = Recommendation.WATCH

    raw_confidence = abs(slope_4w) / _MAX_SLOPE_FOR_NORMALISE
    confidence = min(raw_confidence, 1.0)

    return recommendation, confidence
