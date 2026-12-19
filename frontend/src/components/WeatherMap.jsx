
import { useEffect, useState } from 'react'
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  ZoomControl,
  useMap,
  Polyline,
  CircleMarker,
} from 'react-leaflet'
import L from 'leaflet'
import { ArrowDownUp, Route } from 'lucide-react'

import {
  calculateFogRisk,
} from '../utils/fogRisk'

import {
  calculateFogRiskBatch,
} from '../services/fogRiskApi'
import {
  searchLocations,
  fetchWeather,
} from '../services/weatherApi'

const DEFAULT_CENTER = [10.6583, 77.0085]
const CHECKPOINT_INTERVAL = 10

const createMarker = (color) =>
  L.divIcon({
    className: 'custom-map-marker',
    html: `<div style="
      background:${color};
      width:22px;
      height:22px;
      border:3px solid white;
      border-radius:50%;
      box-shadow:0 2px 8px rgba(0,0,0,.35);
    "></div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  })

const startIcon = createMarker('#16a34a')
const destinationIcon = createMarker('#dc2626')

function displayValue(value, suffix = '') {
  return value === null || value === undefined
    ? 'N/A'
    : `${value}${suffix}`
}

function getCheckpointRiskColor(level) {
  switch (level?.toUpperCase()) {
    case 'LOW':
      return '#22c55e'
    case 'MODERATE':
      return '#eab308'
    case 'HIGH':
      return '#f97316'
    case 'CRITICAL':
      return '#ef4444'
    default:
      return '#64748b'
  }
}

function buildRouteRiskSummary(checkpoints) {
  const assessed = checkpoints.filter((point) => point.fogRisk)

  if (!assessed.length) return null

  const highest = [...assessed].sort(
    (a, b) => (b.fogRisk.score ?? 0) - (a.fogRisk.score ?? 0),
  )[0]

  const counts = {
    LOW: 0,
    MODERATE: 0,
    HIGH: 0,
    CRITICAL: 0,
  }

  assessed.forEach((point) => {
    const level = point.fogRisk.level?.toUpperCase()
    if (level in counts) counts[level] += 1
  })

  return {
    total: assessed.length,
    highest,
    counts,
  }
}

async function fetchCheckpointPlaceName(latitude, longitude) {
  try {
    const response = await fetch(
      `https://photon.komoot.io/reverse?lat=${latitude}&lon=${longitude}`,
    )

    if (!response.ok) return null

    const data = await response.json()
    const feature = data.features?.[0]
    const properties = feature?.properties

    return (
      properties?.name ||
      properties?.locality ||
      properties?.district ||
      properties?.city ||
      properties?.county ||
      null
    )
  } catch {
    return null
  }
}

function calculateDistance(a, b) {
  const earthRadius = 6371
  const toRadians = (degrees) => (degrees * Math.PI) / 180

  const latitudeDifference = toRadians(b[0] - a[0])
  const longitudeDifference = toRadians(b[1] - a[1])

  const value =
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(toRadians(a[0])) *
      Math.cos(toRadians(b[0])) *
      Math.sin(longitudeDifference / 2) ** 2

  return (
    earthRadius *
    2 *
    Math.atan2(Math.sqrt(value), Math.sqrt(1 - value))
  )
}

function generateCheckpoints(positions) {
  if (!positions.length) return []

  const checkpoints = []
  let distanceSinceLast = 0
  let totalDistance = 0
  let checkpointNumber = 0

  checkpoints.push({
    id: 0,
    latitude: positions[0][0],
    longitude: positions[0][1],
    distanceKm: 0,
    weather: null,
    fogRisk: null,
    weatherLoading: true,
    weatherError: null,
    placeName: null,
    placeNameLoading: true,
  })

  for (let i = 1; i < positions.length; i += 1) {
    const segmentDistance = calculateDistance(
      positions[i - 1],
      positions[i],
    )

    totalDistance += segmentDistance
    distanceSinceLast += segmentDistance

    if (distanceSinceLast >= CHECKPOINT_INTERVAL) {
      checkpointNumber += 1

      checkpoints.push({
        id: checkpointNumber,
        latitude: positions[i][0],
        longitude: positions[i][1],
        distanceKm: Math.round(totalDistance),
        weather: null,
        fogRisk: null,
        weatherLoading: true,
        weatherError: null,
        placeName: null,
        placeNameLoading: true,
      })

      distanceSinceLast = 0
    }
  }

  const lastPosition = positions[positions.length - 1]

  if (checkpoints.length > 0) {
    const lastCheckpoint = checkpoints[checkpoints.length - 1]
    const remainingDistance = calculateDistance(
      [lastCheckpoint.latitude, lastCheckpoint.longitude],
      lastPosition,
    )

    if (remainingDistance > 2) {
      checkpointNumber += 1

      checkpoints.push({
        id: checkpointNumber,
        latitude: lastPosition[0],
        longitude: lastPosition[1],
        distanceKm: Math.round(totalDistance),
        weather: null,
        fogRisk: null,
        weatherLoading: true,
        weatherError: null,
        placeName: null,
        placeNameLoading: true,
      })
    }
  }

  return checkpoints
}


async function loadCheckpointWeather(checkpoints, updateCheckpoints) {
  const weatherResults = new Array(checkpoints.length).fill(null)
  let nextIndex = 0

  const worker = async () => {
    while (nextIndex < checkpoints.length) {
      const index = nextIndex
      nextIndex += 1

      const checkpoint = checkpoints[index]

      try {
        const weather = await fetchWeather(
          checkpoint.latitude,
          checkpoint.longitude,
        )

        weatherResults[index] = weather

        updateCheckpoints((current) =>
          current.map((item) =>
            item.id === checkpoint.id
              ? {
                  ...item,
                  weather,
                  weatherLoading: false,
                  weatherError: null,
                }
              : item
          )
        )
      } catch (error) {
        updateCheckpoints((current) =>
          current.map((item) =>
            item.id === checkpoint.id
              ? {
                  ...item,
                  weatherLoading: false,
                  weatherError: error.message || 'Weather unavailable',
                }
              : item
          )
        )
      }
    }
  }

  await Promise.all([
    worker(),
    worker(),
    worker(),
  ])

  const validItems = weatherResults
    .map((weather, index) => ({ weather, index }))
    .filter((item) => item.weather)

  if (validItems.length === 0) return

  try {
    const riskResults = await calculateFogRiskBatch(
      validItems.map((item) => item.weather),
    )

    if (riskResults.length !== validItems.length) {
      throw new Error('Risk result count mismatch')
    }

    validItems.forEach((item, resultIndex) => {
      const checkpointId = checkpoints[item.index].id

      updateCheckpoints((current) =>
        current.map((checkpoint) =>
          checkpoint.id === checkpointId
            ? {
                ...checkpoint,
                fogRisk: riskResults[resultIndex],
              }
            : checkpoint
        )
      )
    })
  } catch (error) {
    console.warn('Batch risk calculation failed; using local fallback.', error)

    validItems.forEach((item) => {
      const checkpointId = checkpoints[item.index].id
      const localRisk = calculateFogRisk(item.weather)

      updateCheckpoints((current) =>
        current.map((checkpoint) =>
          checkpoint.id === checkpointId
            ? {
                ...checkpoint,
                fogRisk: localRisk,
              }
            : checkpoint
        )
      )
    })
  }
}



async function loadCheckpointPlaceNames(checkpoints, updateCheckpoints) {
  for (let i = 0; i < checkpoints.length; i += 1) {
    const checkpoint = checkpoints[i]

    try {
      const placeName = await fetchCheckpointPlaceName(
        checkpoint.latitude,
        checkpoint.longitude,
      )

      updateCheckpoints((current) =>
        current.map((item) =>
          item.id === checkpoint.id
            ? {
                ...item,
                placeName,
                placeNameLoading: false,
              }
            : item
        )
      )
    } catch {
      updateCheckpoints((current) =>
        current.map((item) =>
          item.id === checkpoint.id
            ? {
                ...item,
                placeNameLoading: false,
              }
            : item
        )
      )
    }

    if (i < checkpoints.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, 1100))
    }
  }
}


function MapController({ positions }) {
  const map = useMap()

  useEffect(() => {
    if (positions.length) {
      map.fitBounds(positions, { padding: [40, 40] })
    }
  }, [positions, map])

  return null
}

function RouteLine({
  route,
  onStatusChange,
  onCheckpointsChange,
}) {
  const [positions, setPositions] = useState([])
  const [checkpoints, setCheckpoints] = useState([])

  useEffect(() => {
    onCheckpointsChange(checkpoints)
  }, [checkpoints, onCheckpointsChange])

  useEffect(() => {
    const controller = new AbortController()

    async function loadRoute() {
      if (!route?.from || !route?.to) {
        setPositions([])
        setCheckpoints([])
        onStatusChange('Select both locations')
        return
      }

      setPositions([])
      setCheckpoints([])
      onStatusChange('Loading road route...')

      try {
        const start = route.from
        const end = route.to

        const url =
          `https://router.project-osrm.org/route/v1/driving/` +
          `${start.longitude},${start.latitude};` +
          `${end.longitude},${end.latitude}` +
          '?overview=full&geometries=geojson'

        const response = await fetch(url, {
          signal: controller.signal,
        })

        if (!response.ok) {
          throw new Error('Unable to load road route')
        }

        const data = await response.json()

        if (!data.routes?.length) {
          throw new Error('No driving route found')
        }

        const coordinates = data.routes[0].geometry.coordinates

        const routePositions = coordinates.map(([longitude, latitude]) => [
          latitude,
          longitude,
        ])

        setPositions(routePositions)

        const generatedCheckpoints =
          generateCheckpoints(routePositions)

        setCheckpoints(generatedCheckpoints)
        onStatusChange('Road route loaded. Loading checkpoint weather...')

        await Promise.all([
          loadCheckpointWeather(
            generatedCheckpoints,
            setCheckpoints,
          ),
          loadCheckpointPlaceNames(
            generatedCheckpoints,
            setCheckpoints,
          ),
        ])

        if (!controller.signal.aborted) {
          onStatusChange('Route and checkpoint analysis complete')
        }
      } catch (error) {
        if (error.name !== 'AbortError') {
          onStatusChange(error.message || 'Route loading failed')
          setPositions([])
          setCheckpoints([])
        }
      }
    }

    loadRoute()

    return () => controller.abort()
  }, [route, onStatusChange])

  return (
    <>
      {positions.length > 0 && (
        <>
          <Polyline
            positions={positions}
            pathOptions={{
              color: '#2563eb',
              weight: 5,
              opacity: 0.85,
            }}
          />

          {positions.length > 1 && (
            <MapController positions={positions} />
          )}

          {checkpoints.map((checkpoint, index) => (
            <CircleMarker
              key={checkpoint.id}
              center={[
                checkpoint.latitude,
                checkpoint.longitude,
              ]}
              radius={7}
              pathOptions={{
                color: '#ffffff',
                weight: 2,
                fillColor: getCheckpointRiskColor(
                  checkpoint.fogRisk?.level,
                ),
                fillOpacity: 1,
              }}
            >
              <Popup>
                <div style={{ minWidth: 190 }}>
                  <strong>
                    {checkpoint.placeName ||
                      `Checkpoint ${index + 1}`}
                  </strong>

                  <p>
                    Distance: {checkpoint.distanceKm} km
                  </p>

                  <p>
                    Risk:{' '}
                    {checkpoint.fogRisk?.level || 'Loading'}
                  </p>

                  <p>
                    Score:{' '}
                    {checkpoint.fogRisk?.score ?? 'N/A'}/100
                  </p>

                  {checkpoint.weatherLoading && (
                    <p>Loading weather...</p>
                  )}

                  {checkpoint.weatherError && (
                    <p>{checkpoint.weatherError}</p>
                  )}

                  {checkpoint.weather && (
                    <>
                      <p>
                        Temperature:{' '}
                        {displayValue(
                          checkpoint.weather.temperature,
                          '°C',
                        )}
                      </p>

                      <p>
                        Humidity:{' '}
                        {displayValue(
                          checkpoint.weather.humidity,
                          '%',
                        )}
                      </p>

                      <p>
                        Visibility:{' '}
                        {displayValue(
                          checkpoint.weather.visibility,
                          ' m',
                        )}
                      </p>

                      <p>
                        Wind:{' '}
                        {displayValue(
                          checkpoint.weather.windSpeed,
                          ' km/h',
                        )}
                      </p>
                    </>
                  )}
                </div>
              </Popup>
            </CircleMarker>
          ))}
        </>
      )}
    </>
  )
}

function LocationPicker({
  label,
  value,
  onChange,
  placeholder,
}) {
  const [query, setQuery] = useState(value?.name || '')
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    setQuery(value?.name || '')
  }, [value])

  async function handleSearch(event) {
    event.preventDefault()

    if (query.trim().length < 2) {
      setError('Enter at least 2 characters')
      return
    }

    setLoading(true)
    setError('')
    setResults([])

    try {
      const locations = await searchLocations(query.trim())
      setResults(locations || [])

      if (!locations?.length) {
        setError('No locations found')
      }
    } catch {
      setError('Location search failed. Try again.')
    } finally {
      setLoading(false)
    }
  }

  function selectLocation(location) {
    onChange({
      name: location.name,
      latitude: location.latitude,
      longitude: location.longitude,
    })

    setQuery(location.name)
    setResults([])
    setError('')
  }

  return (
    <div className="location-picker">
      <label>{label}</label>

      <form onSubmit={handleSearch} className="location-search">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={placeholder}
        />

        <button type="submit" disabled={loading}>
          {loading ? 'Searching...' : 'Search'}
        </button>
      </form>

      {error && <p className="location-error">{error}</p>}

      {results.length > 0 && (
        <div className="location-results">
          {results.map((location, index) => (
            <button
              type="button"
              key={`${location.latitude}-${location.longitude}-${index}`}
              onClick={() => selectLocation(location)}
              className="location-result"
            >
              {location.name}
            </button>
          ))}
        </div>
      )}

      {value && (
        <p className="selected-location">
          Selected: {value.name}
        </p>
      )}
    </div>
  )
}

export default function WeatherMap({
  route,
  onRouteChange,
  routeCheckpoints = [],
  onCheckpointsChange,
}) {
  const [routeStatus, setRouteStatus] = useState(
    'Select both locations',
  )

  const routeSummary = buildRouteRiskSummary(routeCheckpoints)

  function updateRoute(key, value) {
    onRouteChange({
      ...route,
      [key]: value,
    })
  }

  function swapLocations() {
    onRouteChange({
      from: route?.to || null,
      to: route?.from || null,
    })
  }

  return (
    <div className="weather-map-page">
      <div className="page-header">
        <div>
          <h1>Weather Map</h1>
          <p>
            Explore live weather and fog-risk conditions along
            your selected road route.
          </p>
        </div>
      </div>

      <div className="route-planner">
        <div className="route-planner-heading">
          <Route size={20} />
          <h2>Plan Your Route</h2>
        </div>

        <div className="route-inputs">
          <LocationPicker
            label="FROM"
            value={route?.from}
            onChange={(value) => updateRoute('from', value)}
            placeholder="Search starting location"
          />

          <button
            type="button"
            className="swap-route-button"
            onClick={swapLocations}
            title="Swap locations"
          >
            <ArrowDownUp size={20} />
          </button>

          <LocationPicker
            label="TO"
            value={route?.to}
            onChange={(value) => updateRoute('to', value)}
            placeholder="Search destination"
          />
        </div>

        <p className="route-status">
          {routeStatus}
        </p>
      </div>

      <div className="map-container">
        <MapContainer
          center={DEFAULT_CENTER}
          zoom={8}
          scrollWheelZoom
          zoomControl={false}
          style={{
            height: '520px',
            width: '100%',
            borderRadius: '16px',
          }}
        >
          <ZoomControl position="bottomright" />

          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          {route?.from && (
            <Marker
              position={[
                route.from.latitude,
                route.from.longitude,
              ]}
              icon={startIcon}
            >
              <Popup>
                <strong>Start: {route.from.name}</strong>
              </Popup>
            </Marker>
          )}

          {route?.to && (
            <Marker
              position={[
                route.to.latitude,
                route.to.longitude,
              ]}
              icon={destinationIcon}
            >
              <Popup>
                <strong>Destination: {route.to.name}</strong>
              </Popup>
            </Marker>
          )}

          <RouteLine
            route={route}
            onStatusChange={setRouteStatus}
            onCheckpointsChange={onCheckpointsChange}
          />
        </MapContainer>
      </div>

      {routeSummary && (
        <section className="route-risk-summary">
          <h2>Route Fog Risk Summary</h2>

          <div className="route-summary-stats">
            <div>
              <strong>{routeSummary.total}</strong>
              <span>Assessed checkpoints</span>
            </div>

            <div>
              <strong>
                {routeSummary.counts.LOW}
              </strong>
              <span>Low risk</span>
            </div>

            <div>
              <strong>
                {routeSummary.counts.MODERATE}
              </strong>
              <span>Moderate risk</span>
            </div>

            <div>
              <strong>
                {routeSummary.counts.HIGH}
              </strong>
              <span>High risk</span>
            </div>

            <div>
              <strong>
                {routeSummary.counts.CRITICAL}
              </strong>
              <span>Critical risk</span>
            </div>
          </div>

          {routeSummary.highest && (
            <div className="highest-risk-checkpoint">
              <strong>Highest-risk checkpoint</strong>

              <p>
                {routeSummary.highest.placeName ||
                  `Checkpoint ${routeSummary.highest.id}`}
                {' · '}
                {routeSummary.highest.distanceKm} km
              </p>

              <p>
                Risk:{' '}
                {routeSummary.highest.fogRisk.level}
                {' · '}
                Score:{' '}
                {routeSummary.highest.fogRisk.score}/100
              </p>
            </div>
          )}
        </section>
      )}

      <div className="map-legend">
        <h3>Fog Risk Legend</h3>

        <div className="legend-items">
          {[
            ['LOW', '#22c55e'],
            ['MODERATE', '#eab308'],
            ['HIGH', '#f97316'],
            ['CRITICAL', '#ef4444'],
          ].map(([label, color]) => (
            <div className="legend-item" key={label}>
              <span
                className="legend-dot"
                style={{ background: color }}
              />
              {label}
            </div>
          ))}
        </div>
      </div>

      <p className="map-disclaimer">
        Weather readings at route checkpoints are estimates from
        the weather provider at sampled coordinates, not direct
        roadside sensor measurements. Fog-risk scores are
        prototype estimates and should not be treated as a
        guarantee of road safety.
      </p>
    </div>
  )
}
