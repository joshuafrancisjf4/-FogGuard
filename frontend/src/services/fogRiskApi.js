
const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000'

// Convert frontend weather field names to the backend's expected format.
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

// Send one weather reading to the backend.
export async function calculateFogRiskRemote(weather, signal) {
  const response = await fetch(`${API_BASE_URL}/api/fog-risk`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(toApiWeather(weather)),
    signal,
  })

  if (!response.ok) {
    throw new Error(`Fog risk API failed: ${response.status}`)
  }

  return response.json()
}

// Send multiple checkpoint readings in one request.
export async function calculateFogRiskBatch(weatherItems, signal) {
  if (!Array.isArray(weatherItems) || weatherItems.length === 0) {
    return []
  }

  const response = await fetch(`${API_BASE_URL}/api/fog-risk/batch`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      items: weatherItems.map(toApiWeather),
    }),
    signal,
  })

  if (!response.ok) {
    throw new Error(`Fog risk batch API failed: ${response.status}`)
  }

  const data = await response.json()

  if (!Array.isArray(data.results)) {
    throw new Error('Invalid response from FogGuard batch API')
  }

  return data.results
}
