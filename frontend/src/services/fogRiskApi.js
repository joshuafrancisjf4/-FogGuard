
const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL !== undefined
    ? import.meta.env.VITE_API_BASE_URL
    : import.meta.env.DEV
      ? 'http://127.0.0.1:8000'
      : ''

function toApiWeather(weather) {
  return {
    temperature: weather.temperature ?? null,
    humidity: weather.humidity ?? null,
    dew_point: weather.dewPoint ?? null,
    wind_speed: weather.windSpeed ?? null,
    visibility: weather.visibility ?? null,
    weather_code: weather.weatherCode ?? null,
  }
}

async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  })

  if (!response.ok) {
    const detail = await response.text()
    throw new Error(`FogGuard API error ${response.status}: ${detail}`)
  }

  return response.json()
}

export async function calculateFogRiskRemote(weather, signal) {
  return apiRequest('/api/fog-risk', {
    method: 'POST',
    body: JSON.stringify(toApiWeather(weather)),
    signal,
  })
}

export async function calculateFogRiskBatch(weatherItems, signal) {
  if (!Array.isArray(weatherItems) || weatherItems.length === 0) return []

  const data = await apiRequest('/api/fog-risk/batch', {
    method: 'POST',
    body: JSON.stringify({
      items: weatherItems.map(toApiWeather),
    }),
    signal,
  })

  if (!Array.isArray(data.results)) {
    throw new Error('Invalid response from FogGuard batch API')
  }

  return data.results
}

export async function syncRouteAlerts(origin, destination, alerts) {
  return apiRequest('/api/alerts/sync', {
    method: 'POST',
    body: JSON.stringify({ origin, destination, alerts }),
  })
}

export async function getAlerts(limit = 50, unreadOnly = false) {
  const params = new URLSearchParams({
    limit: String(limit),
    unread_only: String(unreadOnly),
  })

  return apiRequest(`/api/alerts?${params.toString()}`)
}

export async function markAlertRead(alertId) {
  return apiRequest(`/api/alerts/${alertId}/read`, {
    method: 'PATCH',
  })
}
