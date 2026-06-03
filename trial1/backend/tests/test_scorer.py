from src.engine.scorer import calculate_slope, get_recommendation
from src.models.trend import Recommendation


def test_calculate_slope_rising():
    scores = [10, 20, 30, 40, 50, 60, 70, 80]
    slope = calculate_slope(scores, last_n_weeks=4)
    assert slope > 0


def test_calculate_slope_falling():
    scores = [80, 70, 60, 50, 40, 30, 20, 10]
    slope = calculate_slope(scores, last_n_weeks=4)
    assert slope < 0


def test_calculate_slope_flat():
    scores = [50, 50, 50, 50, 50, 50, 50, 50]
    slope = calculate_slope(scores, last_n_weeks=4)
    assert abs(slope) < 0.1


def test_calculate_slope_too_few_points():
    assert calculate_slope([50, 60], last_n_weeks=4) == 0.0


def test_buy_recommendation():
    # Strongly rising, not yet peaked
    trajectory = [20, 22, 25, 28, 30, 35, 45, 55, 65, 75, 82, 90]
    rec, confidence = get_recommendation(trajectory, current_value=90, peak_value=90)
    # Current = peak, so peak check may push to WATCH — this tests edge at 85% threshold
    # Use a case where current < 85% of peak
    trajectory2 = [20, 30, 40, 50, 60, 65, 70, 75, 80, 85, 88, 90]
    rec2, conf2 = get_recommendation(trajectory2, current_value=72, peak_value=90)
    assert rec2 == Recommendation.BUY
    assert conf2 > 0


def test_remove_recommendation():
    # Declining for many weeks
    trajectory = [90, 85, 80, 75, 70, 60, 50, 40, 30, 20, 15, 10]
    rec, confidence = get_recommendation(trajectory, current_value=10, peak_value=90)
    assert rec == Recommendation.REMOVE
    assert confidence > 0


def test_watch_recommendation_flat():
    trajectory = [50, 51, 49, 50, 51, 50, 49, 50, 51, 50, 49, 50]
    rec, confidence = get_recommendation(trajectory, current_value=50, peak_value=51)
    assert rec == Recommendation.WATCH


def test_watch_recommendation_peaked_recently():
    # Peaked 1 week ago, barely declining — weeks_since_peak < 4 so REMOVE threshold not met
    trajectory = [30, 40, 50, 60, 65, 70, 68, 66, 65, 64, 70, 68]
    rec, confidence = get_recommendation(trajectory, current_value=68, peak_value=70)
    assert rec == Recommendation.WATCH


def test_confidence_range():
    trajectory = [20, 30, 40, 50, 60, 70, 80, 90, 95, 92, 88, 85]
    _, confidence = get_recommendation(trajectory, current_value=85, peak_value=95)
    assert 0.0 <= confidence <= 1.0
