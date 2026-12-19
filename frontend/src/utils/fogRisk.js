
import { levelFromScore } from './risk'
import { isFogCode } from './weatherCodes'

// Project scoring weights.
const WEIGHTS = {
  visibility: 50,
  moisture: 25,
  wind: 15,
  weather: 10,
}

function scoreVisibility(visibility) {
  if (visibility == null) return null
  if (visibility <= 500) return 50
  if (visibility <= 1000) return 40
  if (visibility <= 2000) return 25
  if (visibility <= 4000) return 10
  return 0
}

function scoreMoisture(humidity, dewPoint, temperature) {
  if (humidity == null && (dewPoint == null || temperature == null)) {
    return null
  }

  let score = 0

  if (humidity != null) {
    if (humidity >= 95) score += 15
    else if (humidity >= 90) score += 12
    else if (humidity >= 80) score += 8
    else if (humidity >= 70) score += 4
  }

  if (dewPoint != null && temperature != null) {
    const gap = temperature - dewPoint

    if (gap <= 1) score += 10
    else if (gap <= 2) score += 8
    else if (gap <= 4) score += 5
    else if (gap <= 6) score += 2
  }

  return score
}

function scoreWind(windSpeed) {
  if (windSpeed == null) return null
  if (windSpeed < 5) return 15
  if (windSpeed < 10) return 10
  if (windSpeed < 20) return 5
  return 0
}

function scoreWeather(weatherCode) {
  if (weatherCode == null) return null

  if (isFogCode(weatherCode)) return 10

  // Drizzle, rain and snow indicate moisture in the air,
  // but do not automatically mean fog is present.
  if (
    [51, 53, 55, 56, 57, 61, 63, 65, 66, 67,
      71, 73, 75, 77, 80, 81, 82, 85, 86].includes(weatherCode)
  ) {
    return 5
  }

  return 0
}

export function calculateFogRisk(weather) {
  if (!weather) {
    return {
      score: null,
      level: 'NONE',
      basis: 'unavailable',
      factors: [],
      message: 'Weather data is unavailable.',
    }
  }

  const factors = [
    {
      name: 'Visibility',
      weight: WEIGHTS.visibility,
      points: scoreVisibility(weather.visibility),
    },
    {
      name: 'Humidity and dew-point gap',
      weight: WEIGHTS.moisture,
      points: scoreMoisture(
        weather.humidity,
        weather.dewPoint,
        weather.temperature
      ),
    },
    {
      name: 'Wind speed',
      weight: WEIGHTS.wind,
      points: scoreWind(weather.windSpeed),
    },
    {
      name: 'Weather condition',
      weight: WEIGHTS.weather,
      points: scoreWeather(weather.weatherCode),
    },
  ]

  const available = factors.filter((factor) => factor.points != null)

  if (available.length === 0) {
    return {
      score: null,
      level: 'NONE',
      basis: 'unavailable',
      factors,
      message: 'Not enough weather data to calculate risk.',
    }
  }

  const earnedPoints = available.reduce(
    (total, factor) => total + factor.points,
    0
  )

  const availableWeight = available.reduce(
    (total, factor) => total + factor.weight,
    0
  )

  // Re-scale when some provider measurements are unavailable.
  const score = Math.round((earnedPoints / availableWeight) * 100)

  const hasVisibility = weather.visibility != null

  return {
    score,
    level: levelFromScore(score),
    basis: hasVisibility ? 'visibility-supported' : 'estimated',
    factors: factors.map((factor) => ({
      ...factor,
      percentage:
        factor.points == null
          ? null
          : Math.round((factor.points / factor.weight) * 100),
    })),
    message: hasVisibility
      ? 'Risk score includes provider-reported visibility.'
      : 'Estimated fog potential only. Provider visibility is unavailable.',
  }
}
