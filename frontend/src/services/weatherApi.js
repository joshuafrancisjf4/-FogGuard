
const GEO_URL = 'https://geocoding-api.open-meteo.com/v1/search'
const WX_URL = 'https://api.open-meteo.com/v1/forecast'

// Search locations using Open-Meteo geocoding.
export async function searchLocations(query, signal) {
  const q = query.trim()

  if (q.length < 2) return []

  const url =
    `${GEO_URL}?name=${encodeURIComponent(q)}` +
    '&count=6&language=en&format=json'

  const res = await fetch(url, { signal })

  if (!res.ok) {
    throw new Error(`Location search failed (${res.status})`)
  }

  const data = await res.json()

  return (data.results ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    region: r.admin1 ?? null,
    country: r.country ?? null,
    latitude: r.latitude,
    longitude: r.longitude,
  }))
}

// Fetch weather for any geographical location.
export async function fetchWeather(latitude, longitude, signal) {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),

    current:
      'temperature_2m,relative_humidity_2m,dew_point_2m,wind_speed_10m,precipitation,cloud_cover,weather_code',

    hourly:
      'visibility,temperature_2m,relative_humidity_2m,dew_point_2m,wind_speed_10m,precipitation,cloud_cover',

    wind_speed_unit: 'kmh',
    timezone: 'auto',
    forecast_days: 2,
  })

  const res = await fetch(
    `${WX_URL}?${params.toString()}`,
    { signal },
  )

  if (!res.ok) {
    throw new Error(`Weather service error (${res.status})`)
  }

  const raw = await res.json()

  if (!raw.current || !raw.hourly) {
    throw new Error('Weather data was incomplete.')
  }

  const { current, hourly } = raw

  const key = current.time.slice(0, 13) + ':00'

  let idx = hourly.time.indexOf(key)

  if (idx === -1) idx = 0

  const next12 = []

  for (
    let i = idx;
    i < Math.min(idx + 12, hourly.time.length);
    i++
  ) {
    next12.push({
      time: hourly.time[i],
      visibility: hourly.visibility?.[i] ?? null,
      humidity: hourly.relative_humidity_2m?.[i] ?? null,
      temperature: hourly.temperature_2m?.[i] ?? null,
      dewPoint: hourly.dew_point_2m?.[i] ?? null,
      windSpeed: hourly.wind_speed_10m?.[i] ?? null,
      precipitation: hourly.precipitation?.[i] ?? null,
      cloudCover: hourly.cloud_cover?.[i] ?? null,
    })
  }

  // Preserve the existing nested structure used by the Dashboard.
  const currentWeather = {
    time: current.time,
    temperature: current.temperature_2m ?? null,
    humidity: current.relative_humidity_2m ?? null,
    dewPoint: current.dew_point_2m ?? null,
    windSpeed: current.wind_speed_10m ?? null,
    precipitation: current.precipitation ?? null,
    cloudCover: current.cloud_cover ?? null,
    weatherCode: current.weather_code ?? null,
  }

  // Return both nested and top-level fields.
  // Top-level fields are used by the route risk engine.
  return {
    ...currentWeather,

    current: currentWeather,

    // Open-Meteo visibility is in metres.
    visibility: hourly.visibility?.[idx] ?? null,

    hourly: next12,
    timezone: raw.timezone,
    fetchedAt: new Date().toISOString(),
  }
}
