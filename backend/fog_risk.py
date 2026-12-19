
from typing import Optional

WEIGHTS = {
    "visibility": 50,
    "moisture": 25,
    "wind": 15,
    "weather": 10,
}


def score_visibility(visibility: Optional[float]):
    if visibility is None:
        return None
    if visibility <= 500:
        return 50
    if visibility <= 1000:
        return 40
    if visibility <= 2000:
        return 25
    if visibility <= 4000:
        return 10
    return 0


def score_moisture(
    humidity: Optional[float],
    dew_point: Optional[float],
    temperature: Optional[float],
):
    if humidity is None and (dew_point is None or temperature is None):
        return None

    score = 0

    if humidity is not None:
        if humidity >= 95:
            score += 15
        elif humidity >= 90:
            score += 12
        elif humidity >= 80:
            score += 8
        elif humidity >= 70:
            score += 4

    if dew_point is not None and temperature is not None:
        gap = temperature - dew_point

        if gap <= 1:
            score += 10
        elif gap <= 2:
            score += 8
        elif gap <= 4:
            score += 5
        elif gap <= 6:
            score += 2

    return score


def score_wind(wind_speed: Optional[float]):
    if wind_speed is None:
        return None
    if wind_speed < 5:
        return 15
    if wind_speed < 10:
        return 10
    if wind_speed < 20:
        return 5
    return 0


def score_weather(weather_code: Optional[int]):
    if weather_code is None:
        return None

    if weather_code in [45, 48]:
        return 10

    if weather_code in [
        51, 53, 55, 56, 57,
        61, 63, 65, 66, 67,
        71, 73, 75, 77,
        80, 81, 82, 85, 86,
    ]:
        return 5

    return 0



def get_risk_level(score: int):
    if score < 25:
        return "LOW"
    elif score < 50:
        return "MODERATE"
    elif score < 75:
        return "HIGH"
    return "CRITICAL"



def calculate_fog_risk(weather: dict):
    factors = [
        {
            "name": "Visibility",
            "weight": WEIGHTS["visibility"],
            "points": score_visibility(weather.get("visibility")),
        },
        {
            "name": "Humidity and dew-point gap",
            "weight": WEIGHTS["moisture"],
            "points": score_moisture(
                weather.get("humidity"),
                weather.get("dew_point"),
                weather.get("temperature"),
            ),
        },
        {
            "name": "Wind speed",
            "weight": WEIGHTS["wind"],
            "points": score_wind(weather.get("wind_speed")),
        },
        {
            "name": "Weather condition",
            "weight": WEIGHTS["weather"],
            "points": score_weather(weather.get("weather_code")),
        },
    ]

    available = [
        factor for factor in factors
        if factor["points"] is not None
    ]

    if not available:
        return {
            "score": None,
            "level": "NONE",
            "basis": "unavailable",
            "factors": factors,
            "message": "Not enough weather data to calculate risk.",
        }

    earned_points = sum(f["points"] for f in available)
    available_weight = sum(f["weight"] for f in available)

    score = round((earned_points / available_weight) * 100)

    has_visibility = weather.get("visibility") is not None

    for factor in factors:
        factor["percentage"] = (
            round((factor["points"] / factor["weight"]) * 100)
            if factor["points"] is not None
            else None
        )

    return {
        "score": score,
        "level": get_risk_level(score),
        "basis": (
            "visibility-supported"
            if has_visibility
            else "estimated"
        ),
        "factors": factors,
        "message": (
            "Risk score includes provider-reported visibility."
            if has_visibility
            else "Estimated fog potential only. Provider visibility is unavailable."
        ),
    }
