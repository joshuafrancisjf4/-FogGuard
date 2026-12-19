
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  MapContainer,
  TileLayer,
  Polyline,
  CircleMarker,
  Marker,
  Popup,
  ZoomControl,
  useMap,
} from 'react-leaflet'
import L from 'leaflet'
import {
  Play,
  Pause,
  RotateCcw,
  SkipForward,
  Navigation,
  Wind,
  Eye,
  Droplets,
  Thermometer,
  CloudFog,
  CheckCircle2,
  AlertTriangle,
  Flag,
  Route,
  MapPin,
} from 'lucide-react'

import { searchLocations, fetchWeather } from '../services/weatherApi'
import { calculateFogRisk } from '../utils/fogRisk'
import { calculateFogRiskBatch } from '../services/fogRiskApi'

const DEFAULT_CENTER = [10.6583, 77.0085]
const SAMPLE_INTERVAL = 10
const TICK_MS = 40
const STOP_TRAVEL_FACTOR = 0.07

const vehicleIcon = L.divIcon({
  className: 'journey-vehicle-marker',
  html: `<div style="
    background:#0f766e;color:white;border:3px solid white;
    border-radius:50%;width:42px;height:42px;
    display:flex;align-items:center;justify-content:center;
    font-size:22px;box-shadow:0 3px 15px #0007
  ">🚗</div>`,
  iconSize: [48, 48],
  iconAnchor: [24, 24],
})

const riskColors = {
  LOW: '#16a34a',
  MODERATE: '#eab308',
  HIGH: '#f97316',
  CRITICAL: '#dc2626',
  UNAVAILABLE: '#64748b',
}

const cardStyle = {
  background: '#fff',
  border: '1px solid #e2e8f0',
  borderRadius: 15,
  padding: 16,
  boxShadow: '0 4px 15px #0f172a08',
}

const inputStyle = {
  width: '100%',
  boxSizing: 'border-box',
  padding: 12,
  border: '1px solid #cbd5e1',
  borderRadius: 10,
  fontSize: 14,
  background: '#fff',
}

const primaryButton = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
  padding: '11px 15px',
  border: '1px solid #0f766e',
  borderRadius: 10,
  background: '#0f766e',
  color: '#fff',
  fontWeight: 800,
  cursor: 'pointer',
}

const secondaryButton = {
  ...primaryButton,
  background: '#fff',
  color: '#0f172a',
  borderColor: '#cbd5e1',
}

function distanceKm(a, b) {
  const rad = value => value * Math.PI / 180
  const dLat = rad(b[0] - a[0])
  const dLng = rad(b[1] - a[1])

  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a[0])) *
    Math.cos(rad(b[0])) *
    Math.sin(dLng / 2) ** 2

  return 6371 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x))
}

function getRouteSamples(positions) {
  const samples = []
  let total = 0
  let next = SAMPLE_INTERVAL

  for (let i = 1; i < positions.length; i++) {
    const a = positions[i - 1]
    const b = positions[i]
    const segment = distanceKm(a, b)

    if (!segment) continue

    while (next <= total + segment) {
      const fraction = (next - total) / segment

      samples.push({
        id: samples.length + 1,
        latitude: a[0] + fraction * (b[0] - a[0]),
        longitude: a[1] + fraction * (b[1] - a[1]),
        distanceKm: next,
      })

      next += SAMPLE_INTERVAL
    }

    total += segment
  }

  return { samples, total }
}

function interpolatePosition(positions, travelled) {
  if (!positions.length) return DEFAULT_CENTER
  if (travelled <= 0) return positions[0]

  let distance = 0

  for (let i = 1; i < positions.length; i++) {
    const a = positions[i - 1]
    const b = positions[i]
    const segment = distanceKm(a, b)

    if (distance + segment >= travelled) {
      const fraction = segment
        ? (travelled - distance) / segment
        : 0

      return [
        a[0] + fraction * (b[0] - a[0]),
        a[1] + fraction * (b[1] - a[1]),
      ]
    }

    distance += segment
  }

  return positions[positions.length - 1]
}

function splitRoute(positions, travelled) {
  if (!positions.length) return { completed: [], remaining: [] }
  if (travelled <= 0) return { completed: [], remaining: positions }

  let distance = 0
  const completed = [positions[0]]

  for (let i = 1; i < positions.length; i++) {
    const a = positions[i - 1]
    const b = positions[i]
    const segment = distanceKm(a, b)

    if (distance + segment >= travelled) {
      const fraction = segment
        ? (travelled - distance) / segment
        : 0

      const current = [
        a[0] + fraction * (b[0] - a[0]),
        a[1] + fraction * (b[1] - a[1]),
      ]

      completed.push(current)

      return {
        completed,
        remaining: [current, ...positions.slice(i)],
      }
    }

    completed.push(b)
    distance += segment
  }

  return { completed, remaining: [] }
}

async function reverseGeocode(latitude, longitude) {
  try {
    const response = await fetch(
      `https://photon.komoot.io/reverse?lat=${latitude}&lon=${longitude}`
    )

    if (!response.ok) return null

    const data = await response.json()
    const properties = data.features?.[0]?.properties

    if (!properties) return null

    return (
      properties.city ||
      properties.town ||
      properties.village ||
      properties.suburb ||
      properties.locality ||
      properties.name ||
      properties.district ||
      properties.county ||
      null
    )
  } catch {
    return null
  }
}

async function runWorkers(items, workerCount, task) {
  let nextIndex = 0
  const results = new Array(items.length)

  async function worker() {
    while (true) {
      const index = nextIndex++
      if (index >= items.length) return

      try {
        results[index] = await task(items[index], index)
      } catch (error) {
        console.warn('Journey data task failed:', error)
        results[index] = null
      }
    }
  }

  await Promise.all(
    Array.from(
      { length: Math.min(workerCount, items.length) },
      () => worker()
    )
  )

  return results
}

function toRiskInput(weather) {
  return {
    temperature: weather.current.temperature,
    humidity: weather.current.humidity,
    dewPoint: weather.current.dewPoint,
    windSpeed: weather.current.windSpeed,
    visibility: weather.visibility,
    weatherCode: weather.current.weatherCode,
  }
}

function formatValue(value, unit = '') {
  if (value == null || !Number.isFinite(Number(value))) {
    return 'Unavailable'
  }

  return `${Number(value).toFixed(1)}${unit}`
}

function buildInsight(stop) {
  if (!stop?.fogRisk) {
    return 'Fog-risk information is unavailable for this location.'
  }

  const factors = [...(stop.fogRisk.factors || [])]
    .filter(factor => Number(factor.points) > 0)
    .sort((a, b) => b.points - a.points)
    .slice(0, 2)

  if (!factors.length) {
    return 'No major fog-risk contributors were identified in the available weather data.'
  }

  return `The main contributors are ${factors
    .map(factor => factor.name.toLowerCase())
    .join(' and ')}. This is a weather-based estimate, not a direct road measurement.`
}

function MapController({ positions, vehiclePosition }) {
  const map = useMap()
  const fitted = useRef(false)

  useEffect(() => {
    if (positions.length > 1) {
      map.fitBounds(positions, { padding: [45, 45] })
      fitted.current = true
    }
  }, [positions, map])

  useEffect(() => {
    if (fitted.current && vehiclePosition) {
      map.panTo(vehiclePosition, {
        animate: true,
        duration: 0.3,
      })
    }
  }, [vehiclePosition, map])

  return null
}

function LocationSearch({ label, value, onChange }) {
  const [query, setQuery] = useState(value?.name || '')
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    setQuery(value?.name || '')
  }, [value])

  useEffect(() => {
    if (query.trim().length < 2 || query === value?.name) {
      setResults([])
      return
    }

    const controller = new AbortController()

    const timer = setTimeout(async () => {
      setLoading(true)

      try {
        const places = await searchLocations(query, controller.signal)
        setResults(places)
      } catch (error) {
        if (error.name !== 'AbortError') setResults([])
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, 350)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, value])

  return (
    <div style={{ position: 'relative', flex: 1, minWidth: 190 }}>
      <label style={{
        display: 'block',
        fontSize: 12,
        fontWeight: 800,
        color: '#475569',
        marginBottom: 7,
      }}>
        {label}
      </label>

      <input
        value={query}
        onChange={event => setQuery(event.target.value)}
        placeholder={`Search ${label.toLowerCase()}`}
        style={inputStyle}
        autoComplete="off"
      />

      {loading && (
        <small style={{ color: '#64748b' }}>Searching locations...</small>
      )}

      {results.length > 0 && (
        <div style={{
          position: 'absolute',
          zIndex: 1200,
          top: '100%',
          left: 0,
          right: 0,
          background: '#fff',
          border: '1px solid #cbd5e1',
          borderRadius: 9,
          maxHeight: 220,
          overflowY: 'auto',
          boxShadow: '0 8px 20px #0002',
        }}>
          {results.map(place => (
            <button
              key={place.id}
              type="button"
              onClick={() => {
                onChange(place)
                setQuery(place.name)
                setResults([])
              }}
              style={{
                display: 'block',
                width: '100%',
                textAlign: 'left',
                padding: 11,
                border: 0,
                borderBottom: '1px solid #e2e8f0',
                background: '#fff',
                cursor: 'pointer',
              }}
            >
              <strong>{place.name}</strong>
              <small style={{ display: 'block', color: '#64748b' }}>
                {[place.region, place.country].filter(Boolean).join(', ')}
              </small>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function WeatherCard({ title, stop, kind }) {
  const weather = stop?.weather?.current
  const risk = stop?.fogRisk
  const color = riskColors[risk?.level] || riskColors.UNAVAILABLE

  return (
    <div style={{
      ...cardStyle,
      borderTop: `4px solid ${kind === 'current' ? '#0f766e' : '#64748b'}`,
      minWidth: 0,
    }}>
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
      }}>
        <strong style={{ fontSize: 13 }}>{title}</strong>
        {kind === 'current'
          ? <MapPin size={17} color="#0f766e"/>
          : <Navigation size={17} color="#64748b"/>}
      </div>

      <h2 style={{ margin: '12px 0 3px', fontSize: 21 }}>
        {stop?.name || 'Waiting for journey'}
      </h2>

      {stop ? (
        <>
          <div style={{
            display: 'inline-block',
            margin: '5px 0 12px',
            padding: '5px 9px',
            borderRadius: 20,
            background: `${color}18`,
            color,
            fontSize: 11,
            fontWeight: 850,
          }}>
            {risk ? `${risk.level} · ${risk.score}/100` : 'Risk unavailable'}
          </div>

          <div style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 8,
          }}>
            {[
              [Thermometer, 'Temperature', formatValue(weather?.temperature, ' °C')],
              [Droplets, 'Humidity', formatValue(weather?.humidity, '%')],
              [Eye, 'Visibility', formatValue(stop.weather?.visibility, ' m')],
              [Wind, 'Wind', formatValue(weather?.windSpeed, ' km/h')],
            ].map(([Icon, label, value]) => (
              <div key={label} style={{
                background: '#f1f5f9',
                padding: 10,
                borderRadius: 10,
              }}>
                <div style={{
                  display: 'flex',
                  gap: 5,
                  alignItems: 'center',
                  color: '#64748b',
                  fontSize: 11,
                }}>
                  <Icon size={13}/>
                  {label}
                </div>
                <strong style={{
                  display: 'block',
                  marginTop: 6,
                  fontSize: 15,
                }}>
                  {value}
                </strong>
              </div>
            ))}
          </div>

          <p style={{
            color: '#475569',
            fontSize: 12,
            lineHeight: 1.5,
            marginBottom: 0,
          }}>
            {buildInsight(stop)}
          </p>
        </>
      ) : (
        <p style={{ color: '#64748b', fontSize: 13 }}>
          Weather report will appear after preparing the journey.
        </p>
      )}
    </div>
  )
}

export default function JourneySimulator() {
  const [from, setFrom] = useState(null)
  const [to, setTo] = useState(null)

  const [positions, setPositions] = useState([])
  const [stops, setStops] = useState([])
  const [totalDistance, setTotalDistance] = useState(0)
  const [travelled, setTravelled] = useState(0)
  const [activeStopIndex, setActiveStopIndex] = useState(0)

  const [loading, setLoading] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [completed, setCompleted] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('Choose your journey locations')

  const [history, setHistory] = useState([])
  const [arrivalNotice, setArrivalNotice] = useState(null)

  const [playbackRate, setPlaybackRate] = useState('normal')
  const playbackRateRef = useRef('normal')

  const vehiclePosition = useMemo(
    () => interpolatePosition(positions, travelled),
    [positions, travelled]
  )

  const routeSections = useMemo(
    () => splitRoute(positions, travelled),
    [positions, travelled]
  )

  const currentStop = stops[activeStopIndex] || null
  const upcomingStop = stops[activeStopIndex + 1] || null

  const progress = totalDistance
    ? Math.min(100, (travelled / totalDistance) * 100)
    : 0

  const remainingDistance = Math.max(0, totalDistance - travelled)

  const riskCounts = useMemo(() => {
    const counts = {
      LOW: 0,
      MODERATE: 0,
      HIGH: 0,
      CRITICAL: 0,
      UNAVAILABLE: 0,
    }

    stops.forEach(stop => {
      const level = stop.fogRisk?.level
      if (level && counts[level] !== undefined) counts[level] += 1
      else counts.UNAVAILABLE += 1
    })

    return counts
  }, [stops])

  // Fast playback between named locations.
  useEffect(() => {
    if (!playing || !upcomingStop) return

    const timer = setInterval(() => {
      setTravelled(previous => {
        const difference = upcomingStop.distanceKm - previous
        const factor = playbackRateRef.current === 'fast' ? 0.16 : STOP_TRAVEL_FACTOR

        if (difference <= 0.06) {
          return upcomingStop.distanceKm
        }

        return Math.min(
          upcomingStop.distanceKm,
          previous + Math.max(0.025, difference * factor)
        )
      })
    }, TICK_MS)

    return () => clearInterval(timer)
  }, [playing, activeStopIndex, stops])

  // Record arrivals when the vehicle reaches the next named location.
  useEffect(() => {
    if (!playing || !upcomingStop) return
    if (travelled < upcomingStop.distanceKm - 0.001) return

    const arrived = {
      ...upcomingStop,
      arrivedAt: new Date().toLocaleTimeString(),
    }

    setHistory(previous => [...previous, arrived])
    setArrivalNotice(arrived)
    setActiveStopIndex(index => index + 1)

    if (activeStopIndex + 1 >= stops.length - 1) {
      setPlaying(false)
      setCompleted(true)
      setStatus('Destination reached · Journey completed')
    } else {
      setStatus(`Arrived at ${upcomingStop.name} · Continuing journey`)
    }
  }, [travelled, playing, upcomingStop, activeStopIndex, stops.length])

  async function prepareJourney() {
    if (!from || !to) {
      setError('Please select both starting point and destination.')
      return
    }

    if (from.id === to.id) {
      setError('Please choose two different locations.')
      return
    }

    setLoading(true)
    setPlaying(false)
    setCompleted(false)
    setError('')
    setStatus('Finding the driving route...')

    setPositions([])
    setStops([])
    setHistory([])
    setArrivalNotice(null)
    setTravelled(0)
    setTotalDistance(0)
    setActiveStopIndex(0)

    try {
      const url =
        `https://router.project-osrm.org/route/v1/driving/` +
        `${from.longitude},${from.latitude};${to.longitude},${to.latitude}` +
        '?overview=full&geometries=geojson'

      const response = await fetch(url)

      if (!response.ok) throw new Error('Routing service unavailable.')

      const data = await response.json()

      if (data.code !== 'Ok' || !data.routes?.length) {
        throw new Error('No driving route was found.')
      }

      const roadPositions = data.routes[0].geometry.coordinates.map(
        ([longitude, latitude]) => [latitude, longitude]
      )

      const { samples, total } = getRouteSamples(roadPositions)

      if (!total || roadPositions.length < 2) {
        throw new Error('The selected route could not be measured.')
      }

      setPositions(roadPositions)
      setTotalDistance(total)
      setStatus('Finding named localities along your route...')

      // Weather samples remain at 10 km intervals for risk analysis.
      // The simulator later groups consecutive samples with the same locality.
      const namedSamples = await runWorkers(samples, 3, async sample => {
        const name = await reverseGeocode(
          sample.latitude,
          sample.longitude
        )

        return {
          ...sample,
          name: name || `Route checkpoint ${sample.id}`,
          isGeocoded: Boolean(name),
        }
      })

      setStatus('Fetching current and upcoming weather reports...')

      const startStop = {
        id: 'start',
        name: from.name,
        latitude: from.latitude,
        longitude: from.longitude,
        distanceKm: 0,
        kind: 'start',
      }

      const destinationStop = {
        id: 'destination',
        name: to.name,
        latitude: to.latitude,
        longitude: to.longitude,
        distanceKm: total,
        kind: 'destination',
      }

      // Merge consecutive samples that resolve to the same locality.
      // Unnamed samples remain clearly labelled as route checkpoints.
      const localityStops = []

      for (const sample of namedSamples.filter(Boolean)) {
        const previous = localityStops[localityStops.length - 1]

        if (
          previous &&
          sample.isGeocoded &&
          previous.isGeocoded &&
          previous.name.toLowerCase() === sample.name.toLowerCase()
        ) {
          continue
        }

        if (sample.distanceKm >= 3 && sample.distanceKm <= total - 3) {
          localityStops.push({
            ...sample,
            kind: 'locality',
          })
        }
      }

      const rawStops = [
        startStop,
        ...localityStops,
        destinationStop,
      ]

      setStatus('Loading weather and calculating fog risk...')

      const stopsWithWeather = await runWorkers(
        rawStops,
        3,
        async stop => {
          const weather = await fetchWeather(
            stop.latitude,
            stop.longitude
          )

          return { ...stop, weather }
        }
      )

      const usableStops = stopsWithWeather.map((stop, index) => ({
        ...(stop || rawStops[index]),
        weather: stop?.weather || null,
      }))

      const weatherStops = usableStops.filter(stop => stop.weather)
      let risks = []

      if (weatherStops.length) {
        try {
          risks = await calculateFogRiskBatch(
            weatherStops.map(stop => toRiskInput(stop.weather))
          )

          if (risks.length !== weatherStops.length) {
            throw new Error('Risk response count mismatch.')
          }
        } catch (batchError) {
          console.warn('Backend risk batch unavailable; using local engine.', batchError)

          risks = weatherStops.map(stop =>
            calculateFogRisk(toRiskInput(stop.weather))
          )
        }
      }

      let riskIndex = 0

      const readyStops = usableStops.map(stop => ({
        ...stop,
        fogRisk: stop.weather ? risks[riskIndex++] : null,
      }))

      setStops(readyStops)
      setTravelled(0)
      setActiveStopIndex(0)

      const namedCount = readyStops.filter(
        stop => stop.kind === 'locality'
      ).length

      setStatus(
        `Journey ready · ${namedCount} intermediate locations · ${total.toFixed(1)} km`
      )
    } catch (err) {
      console.error(err)
      setError(err.message || 'Could not prepare the journey.')
      setStatus('Journey preparation failed')
      setPositions([])
      setStops([])
      setTotalDistance(0)
    } finally {
      setLoading(false)
    }
  }

  function startSimulation() {
    if (!stops.length || loading || completed) {
      if (completed && stops.length) {
        setTravelled(0)
        setActiveStopIndex(0)
        setHistory([])
        setArrivalNotice(null)
        setCompleted(false)
        setStatus('Journey restarted')
      } else {
        return
      }
    }

    setPlaying(true)
    setStatus('Fast journey simulation in progress')
  }

  function pauseSimulation() {
    setPlaying(false)
    setStatus('Simulation paused')
  }

  function nextLocation() {
    if (!upcomingStop) return

    const arrived = {
      ...upcomingStop,
      arrivedAt: new Date().toLocaleTimeString(),
    }

    setTravelled(upcomingStop.distanceKm)
    setHistory(previous => [...previous, arrived])
    setArrivalNotice(arrived)
    setActiveStopIndex(index => index + 1)

    if (activeStopIndex + 1 >= stops.length - 1) {
      setPlaying(false)
      setCompleted(true)
      setStatus('Destination reached · Journey completed')
    } else {
      setPlaying(false)
      setStatus(`Skipped to ${upcomingStop.name}`)
    }
  }

  function resetSimulation() {
    setPlaying(false)
    setCompleted(false)
    setTravelled(0)
    setActiveStopIndex(0)
    setHistory([])
    setArrivalNotice(null)
    setStatus(stops.length ? 'Journey ready to start' : 'Choose your journey locations')
  }

  function changePlaybackRate(value) {
    playbackRateRef.current = value
    setPlaybackRate(value)
  }

  const riskAhead = stops
    .slice(activeStopIndex + 1)
    .find(stop => ['HIGH', 'CRITICAL'].includes(stop.fogRisk?.level))

  return (
    <section style={{
      padding: 18,
      color: '#0f172a',
      maxWidth: 1600,
      margin: '0 auto',
    }}>
      {/* Heading */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 12,
        flexWrap: 'wrap',
        marginBottom: 17,
      }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 27 }}>
            FogGuard Journey Intelligence
          </h1>
          <p style={{ margin: '5px 0 0', color: '#64748b' }}>
            Fast journey simulation with current and upcoming fog intelligence
          </p>
        </div>

        <div style={{
          background: completed ? '#dcfce7' : playing ? '#ccfbf1' : '#f1f5f9',
          color: completed ? '#166534' : playing ? '#0f766e' : '#475569',
          borderRadius: 30,
          padding: '8px 13px',
          fontSize: 12,
          fontWeight: 850,
        }}>
          {completed ? 'JOURNEY COMPLETED' : playing ? 'SIMULATION PLAYING' : 'SIMULATION READY'}
        </div>
      </div>

      {/* Route planner */}
      <div style={{ ...cardStyle, marginBottom: 15 }}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: 9,
          marginBottom: 13,
        }}>
          <Route color="#0f766e" size={19}/>
          <strong>Plan your journey</strong>
        </div>

        <div style={{
          display: 'flex',
          alignItems: 'end',
          gap: 12,
          flexWrap: 'wrap',
        }}>
          <LocationSearch
            label="STARTING POINT"
            value={from}
            onChange={place => {
              setFrom(place)
              setStops([])
              setPositions([])
            }}
          />

          <LocationSearch
            label="DESTINATION"
            value={to}
            onChange={place => {
              setTo(place)
              setStops([])
              setPositions([])
            }}
          />

          <button
            onClick={prepareJourney}
            disabled={loading}
            style={{ ...primaryButton, opacity: loading ? 0.65 : 1 }}
          >
            <Navigation size={16}/>
            {loading ? 'Preparing...' : 'Prepare journey'}
          </button>
        </div>

        {error && (
          <p style={{ color: '#dc2626', marginBottom: 0 }}>{error}</p>
        )}

        <p style={{
          color: '#64748b',
          fontSize: 12,
          marginBottom: 0,
        }}>
          {status}
        </p>
      </div>

      {/* Journey map and information */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr) minmax(300px, 380px)',
        gap: 15,
        alignItems: 'start',
      }}>
        {/* Map */}
        <div style={{ ...cardStyle, padding: 9, minWidth: 0 }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            padding: '8px 8px 13px',
          }}>
            <div>
              <strong>
                {from?.name || 'Starting point'}
                {' → '}
                {to?.name || 'Destination'}
              </strong>
              <div style={{
                color: '#64748b',
                fontSize: 12,
                marginTop: 3,
              }}>
                {totalDistance ? `${totalDistance.toFixed(1)} km route` : 'Prepare a route to begin'}
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
              {!playing ? (
                <button
                  onClick={startSimulation}
                  disabled={!stops.length || loading}
                  style={primaryButton}
                >
                  <Play size={15}/>
                  {completed ? 'Replay' : 'Play journey'}
                </button>
              ) : (
                <button onClick={pauseSimulation} style={secondaryButton}>
                  <Pause size={15}/>
                  Pause
                </button>
              )}

              <button
                onClick={nextLocation}
                disabled={!upcomingStop || loading}
                style={secondaryButton}
              >
                <SkipForward size={15}/>
                Next location
              </button>

              <button
                onClick={resetSimulation}
                disabled={!stops.length}
                style={secondaryButton}
                title="Reset simulation"
              >
                <RotateCcw size={15}/>
              </button>
            </div>
          </div>

          {stops.length > 0 && (
            <div style={{
              margin: '0 8px 10px',
              padding: 13,
              borderRadius: 12,
              background: '#0f766e',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
            }}>
              <div>
                <div style={{ fontSize: 11, opacity: 0.8, fontWeight: 800 }}>
                  {completed ? 'DESTINATION REACHED' : playing ? 'TRAVELLING TOWARDS' : 'CURRENT LOCATION'}
                </div>
                <div style={{ fontSize: 20, fontWeight: 900 }}>
                  {completed ? to?.name : currentStop?.name}
                </div>
                <div style={{ fontSize: 12, opacity: 0.85 }}>
                  {upcomingStop
                    ? `${upcomingStop.name} is next · ${Math.max(0, upcomingStop.distanceKm - travelled).toFixed(1)} km`
                    : 'Journey complete'}
                </div>
              </div>

              <div style={{
                background: '#ffffff20',
                padding: 9,
                borderRadius: 10,
                minWidth: 70,
                textAlign: 'center',
              }}>
                <div style={{ fontSize: 21, fontWeight: 900 }}>
                  {progress.toFixed(0)}%
                </div>
                <div style={{ fontSize: 10 }}>PROGRESS</div>
              </div>
            </div>
          )}

          <div style={{
            height: 'min(64vh, 620px)',
            minHeight: 390,
            borderRadius: 12,
            overflow: 'hidden',
          }}>
            <MapContainer
              center={DEFAULT_CENTER}
              zoom={8}
              scrollWheelZoom
              zoomControl={false}
              style={{ height: '100%', width: '100%' }}
            >
              <ZoomControl position="bottomright"/>

              <TileLayer
                attribution="&copy; OpenStreetMap contributors"
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />

              <MapController
                positions={positions}
                vehiclePosition={vehiclePosition}
              />

              {routeSections.remaining.length > 1 && (
                <Polyline
                  positions={routeSections.remaining}
                  pathOptions={{
                    color: '#94a3b8',
                    weight: 6,
                    opacity: 0.75,
                    dashArray: '8 8',
                  }}
                />
              )}

              {routeSections.completed.length > 1 && (
                <Polyline
                  positions={routeSections.completed}
                  pathOptions={{
                    color: '#0f766e',
                    weight: 7,
                    opacity: 1,
                  }}
                />
              )}

              {stops.map((stop, index) => (
                <CircleMarker
                  key={stop.id}
                  center={[stop.latitude, stop.longitude]}
                  radius={index === activeStopIndex ? 10 : 7}
                  pathOptions={{
                    color: '#fff',
                    weight: 2,
                    fillColor: riskColors[stop.fogRisk?.level] || '#64748b',
                    fillOpacity: 1,
                  }}
                >
                  <Popup>
                    <strong>{stop.name}</strong>
                    <p>
                      {index < activeStopIndex
                        ? 'Visited'
                        : index === activeStopIndex
                          ? 'Current location'
                          : 'Upcoming location'}
                    </p>
                    <p>Risk: {stop.fogRisk
                      ? `${stop.fogRisk.score}/100 · ${stop.fogRisk.level}`
                      : 'Unavailable'}</p>
                    <p>Temperature: {formatValue(stop.weather?.current?.temperature, ' °C')}</p>
                    <p>Visibility: {formatValue(stop.weather?.visibility, ' m')}</p>
                    <p>{buildInsight(stop)}</p>
                  </Popup>
                </CircleMarker>
              ))}

              {positions.length > 0 && (
                <>
                  <Marker position={positions[0]}>
                    <Popup>{from?.name || 'Start'}</Popup>
                  </Marker>

                  <Marker position={positions[positions.length - 1]}>
                    <Popup>{to?.name || 'Destination'}</Popup>
                  </Marker>

                  <Marker position={vehiclePosition} icon={vehicleIcon}>
                    <Popup>
                      <strong>FogGuard simulated vehicle</strong>
                      <p>{travelled.toFixed(1)} km travelled</p>
                      <p>Current locality: {currentStop?.name}</p>
                    </Popup>
                  </Marker>
                </>
              )}
            </MapContainer>
          </div>

          {/* Progress */}
          <div style={{ padding: '13px 8px 5px' }}>
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: 8,
              fontSize: 12,
              color: '#64748b',
            }}>
              <strong>{travelled.toFixed(1)} km travelled</strong>
              <strong>{remainingDistance.toFixed(1)} km remaining</strong>
            </div>

            <div style={{
              height: 9,
              borderRadius: 20,
              background: '#e2e8f0',
              overflow: 'hidden',
              marginTop: 8,
            }}>
              <div style={{
                width: `${progress}%`,
                height: '100%',
                background: '#0f766e',
                transition: 'width 100ms linear',
              }}/>
            </div>
          </div>
        </div>

        {/* Current and upcoming reports */}
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          minWidth: 0,
        }}>
          <WeatherCard
            title="CURRENT WEATHER REPORT"
            stop={currentStop}
            kind="current"
          />

          <WeatherCard
            title="UPCOMING WEATHER REPORT"
            stop={upcomingStop}
            kind="upcoming"
          />

          {/* Playback speed */}
          <div style={cardStyle}>
            <strong style={{ fontSize: 13 }}>Simulation speed</strong>
            <div style={{
              display: 'flex',
              gap: 8,
              marginTop: 11,
            }}>
              <button
                onClick={() => changePlaybackRate('normal')}
                style={{
                  ...secondaryButton,
                  flex: 1,
                  background: playbackRate === 'normal' ? '#ccfbf1' : '#fff',
                  borderColor: playbackRate === 'normal' ? '#0f766e' : '#cbd5e1',
                }}
              >
                Normal
              </button>
              <button
                onClick={() => changePlaybackRate('fast')}
                style={{
                  ...secondaryButton,
                  flex: 1,
                  background: playbackRate === 'fast' ? '#ccfbf1' : '#fff',
                  borderColor: playbackRate === 'fast' ? '#0f766e' : '#cbd5e1',
                }}
              >
                Fast
              </button>
            </div>
            <p style={{
              color: '#64748b',
              fontSize: 11,
              marginBottom: 0,
            }}>
              Playback is accelerated for demonstration. Weather reports are fetched when the journey is prepared.
            </p>
          </div>

          {/* Risk ahead */}
          <div style={{
            ...cardStyle,
            borderLeft: `4px solid ${riskAhead ? riskColors[riskAhead.fogRisk.level] : '#16a34a'}`,
          }}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}>
              <AlertTriangle size={18} color={riskAhead ? riskColors[riskAhead.fogRisk.level] : '#16a34a'}/>
              <strong>Risk ahead</strong>
            </div>

            {riskAhead ? (
              <>
                <h3 style={{
                  margin: '10px 0 4px',
                  color: riskColors[riskAhead.fogRisk.level],
                }}>
                  {riskAhead.name}
                </h3>
                <strong>
                  {riskAhead.fogRisk.level} · {riskAhead.fogRisk.score}/100
                </strong>
                <p style={{
                  fontSize: 12,
                  color: '#64748b',
                  marginBottom: 0,
                }}>
                  Upcoming assessed location · {Math.max(0, riskAhead.distanceKm - travelled).toFixed(1)} km away.
                </p>
              </>
            ) : (
              <p style={{
                fontSize: 13,
                color: '#64748b',
                marginBottom: 0,
              }}>
                No upcoming HIGH or CRITICAL assessed location found.
              </p>
            )}
          </div>

          {/* Last arrival */}
          <div style={cardStyle}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}>
              <CheckCircle2 color="#16a34a" size={18}/>
              <strong>Latest arrival</strong>
            </div>

            {arrivalNotice ? (
              <>
                <h3 style={{ margin: '10px 0 4px' }}>
                  {arrivalNotice.name}
                </h3>
                <div style={{ color: '#64748b', fontSize: 12 }}>
                  Arrived at {arrivalNotice.arrivedAt}
                </div>
                <strong style={{
                  display: 'block',
                  marginTop: 8,
                  color: riskColors[arrivalNotice.fogRisk?.level] || '#64748b',
                }}>
                  {arrivalNotice.fogRisk
                    ? `${arrivalNotice.fogRisk.score}/100 · ${arrivalNotice.fogRisk.level}`
                    : 'Risk unavailable'}
                </strong>
              </>
            ) : (
              <p style={{ color: '#64748b', fontSize: 13 }}>
                Your first arrival report will appear here.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Timeline */}
      {stops.length > 0 && (
        <div style={{ ...cardStyle, marginTop: 15 }}>
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
          }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 19 }}>Journey timeline</h2>
              <p style={{
                margin: '4px 0 0',
                color: '#64748b',
                fontSize: 12,
              }}>
                Select Next Location to jump to the next report.
              </p>
            </div>
            <strong style={{ color: '#0f766e', fontSize: 13 }}>
              {history.length} / {stops.length - 1} arrivals
            </strong>
          </div>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
            gap: 10,
            marginTop: 15,
          }}>
            {stops.map((stop, index) => {
              const visited = index < activeStopIndex
              const current = index === activeStopIndex
              const color = riskColors[stop.fogRisk?.level] || '#64748b'

              return (
                <div key={stop.id} style={{
                  border: `1px solid ${current ? '#0f766e' : '#e2e8f0'}`,
                  borderRadius: 12,
                  padding: 12,
                  background: current ? '#f0fdfa' : visited ? '#f0fdf4' : '#fff',
                }}>
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 5,
                  }}>
                    <span style={{
                      fontSize: 10,
                      fontWeight: 850,
                      color: visited ? '#16a34a' : current ? '#0f766e' : '#64748b',
                    }}>
                      {visited ? 'COMPLETED' : current ? 'CURRENT' : 'UPCOMING'}
                    </span>
                    {visited
                      ? <CheckCircle2 size={15} color="#16a34a"/>
                      : current
                        ? <Navigation size={15} color="#0f766e"/>
                        : <MapPin size={15} color="#94a3b8"/>}
                  </div>

                  <strong style={{
                    display: 'block',
                    marginTop: 8,
                    fontSize: 14,
                  }}>
                    {stop.name}
                  </strong>

                  <div style={{
                    color: '#64748b',
                    fontSize: 11,
                    marginTop: 4,
                  }}>
                    {stop.distanceKm.toFixed(1)} km from start
                  </div>

                  <div style={{
                    color,
                    fontSize: 11,
                    fontWeight: 850,
                    marginTop: 8,
                  }}>
                    {stop.fogRisk
                      ? `${stop.fogRisk.level} · ${stop.fogRisk.score}/100`
                      : 'Risk unavailable'}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Arrival report */}
      {arrivalNotice && (
        <div style={{
          ...cardStyle,
          marginTop: 15,
          background: '#ecfdf5',
          borderColor: '#86efac',
        }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: 9,
            color: '#166534',
          }}>
            <CheckCircle2 size={21}/>
            <strong>Location arrival report: {arrivalNotice.name}</strong>
          </div>
          <p style={{
            color: '#166534',
            fontSize: 13,
            marginBottom: 0,
          }}>
            {arrivalNotice.fogRisk
              ? `FogGuard assessed ${arrivalNotice.fogRisk.score}/100 · ${arrivalNotice.fogRisk.level}. ${buildInsight(arrivalNotice)}`
              : 'Weather risk information is unavailable for this location.'}
          </p>
        </div>
      )}

      {/* Final report */}
      {completed && (
        <div style={{
          ...cardStyle,
          marginTop: 15,
          border: '2px solid #0f766e',
        }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: 9,
            color: '#0f766e',
          }}>
            <Flag size={23}/>
            <h2 style={{ margin: 0 }}>Journey completed!</h2>
          </div>

          <h2 style={{ fontSize: 23, marginBottom: 5 }}>
            {from?.name} → {to?.name}
          </h2>

          <p style={{ color: '#64748b', marginTop: 0 }}>
            Complete journey history and sampled weather-risk summary.
          </p>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
            gap: 10,
            margin: '15px 0',
          }}>
            {[
              ['Total distance', `${totalDistance.toFixed(1)} km`],
              ['Locations visited', history.length],
              ['HIGH risk locations', riskCounts.HIGH],
              ['CRITICAL risk locations', riskCounts.CRITICAL],
            ].map(([label, value]) => (
              <div key={label} style={{
                background: '#f1f5f9',
                borderRadius: 10,
                padding: 12,
              }}>
                <div style={{ color: '#64748b', fontSize: 11 }}>{label}</div>
                <strong style={{
                  display: 'block',
                  fontSize: 20,
                  marginTop: 5,
                }}>
                  {value}
                </strong>
              </div>
            ))}
          </div>

          <h3>Complete travel history</h3>

          <div style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 9,
          }}>
            {history.map((stop, index) => (
              <div key={`${stop.id}-${index}`} style={{
                border: '1px solid #e2e8f0',
                borderRadius: 11,
                padding: 13,
                background: '#f8fafc',
              }}>
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  flexWrap: 'wrap',
                }}>
                  <div>
                    <strong>{stop.name}</strong>
                    <div style={{
                      color: '#64748b',
                      fontSize: 11,
                      marginTop: 3,
                    }}>
                      {stop.kind === 'destination' ? 'Destination' : 'Intermediate locality'}
                      {' · Arrived '}
                      {stop.arrivedAt}
                    </div>
                  </div>

                  <strong style={{
                    color: riskColors[stop.fogRisk?.level] || '#64748b',
                  }}>
                    {stop.fogRisk
                      ? `${stop.fogRisk.score}/100 · ${stop.fogRisk.level}`
                      : 'Risk unavailable'}
                  </strong>
                </div>

                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(115px, 1fr))',
                  gap: 8,
                  marginTop: 10,
                }}>
                  {[
                    ['Temperature', formatValue(stop.weather?.current?.temperature, ' °C')],
                    ['Humidity', formatValue(stop.weather?.current?.humidity, '%')],
                    ['Visibility', formatValue(stop.weather?.visibility, ' m')],
                    ['Wind', formatValue(stop.weather?.current?.windSpeed, ' km/h')],
                  ].map(([label, value]) => (
                    <div key={label} style={{
                      background: '#fff',
                      borderRadius: 8,
                      padding: 9,
                    }}>
                      <div style={{ color: '#64748b', fontSize: 11 }}>{label}</div>
                      <strong style={{ fontSize: 13 }}>{value}</strong>
                    </div>
                  ))}
                </div>

                <p style={{
                  color: '#475569',
                  fontSize: 12,
                  marginBottom: 0,
                }}>
                  {buildInsight(stop)}
                </p>
              </div>
            ))}
          </div>

          <h3>Overall risk distribution</h3>
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))',
            gap: 9,
          }}>
            {['LOW', 'MODERATE', 'HIGH', 'CRITICAL'].map(level => (
              <div key={level} style={{
                padding: 12,
                borderRadius: 10,
                background: `${riskColors[level]}15`,
                textAlign: 'center',
              }}>
                <div style={{
                  color: riskColors[level],
                  fontSize: 24,
                  fontWeight: 900,
                }}>
                  {riskCounts[level]}
                </div>
                <small style={{
                  color: riskColors[level],
                  fontWeight: 800,
                }}>
                  {level}
                </small>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Data note */}
      <div style={{
        ...cardStyle,
        marginTop: 15,
        background: '#f8fafc',
      }}>
        <strong style={{ fontSize: 13 }}>FogGuard data and safety note</strong>
        <p style={{
          color: '#64748b',
          fontSize: 12,
          marginBottom: 0,
        }}>
          Weather is provider-reported for sampled route coordinates. Locality names are reverse-geocoded and may represent nearby places. The vehicle movement is an accelerated software simulation, not live vehicle tracking. Fog risk is a prototype heuristic, not a validated safety prediction. This demonstration is not intended for use while driving.
        </p>
      </div>
    </section>
  )
}
