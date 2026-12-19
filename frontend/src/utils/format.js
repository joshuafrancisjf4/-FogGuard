
export function formatTemperature(value) {
  if (value == null) return '--'
  return `${Math.round(value)}°C`
}

export function formatVisibility(value) {
  if (value == null) return 'Unavailable'

  if (value >= 1000) {
    return `${(value / 1000).toFixed(1)} km`
  }

  return `${Math.round(value)} m`
}

export function formatWindSpeed(value) {
  if (value == null) return '--'
  return `${Math.round(value)} km/h`
}

export function formatHumidity(value) {
  if (value == null) return '--'
  return `${Math.round(value)}%`
}

export function formatTime(value) {
  if (!value) return '--'

  return new Date(value).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatDateTime(value) {
  if (!value) return '--'

  return new Date(value).toLocaleString([], {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}
