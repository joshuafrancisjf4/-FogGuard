
import { useEffect, useState } from 'react'
import {
  Search, Thermometer, Droplets, Eye, Wind, MapPin, Clock,
  Bell, CloudFog, Info, ChevronRight,
} from 'lucide-react'

import Card from '../components/Card'
import StatCard from '../components/StatCard'
import RiskGauge from '../components/RiskGauge'

import { RISK_META, levelFromVisibility } from '../utils/risk'
import { calculateFogRisk } from '../utils/fogRisk'
import { calculateFogRiskRemote } from '../services/fogRiskApi'
import { searchLocations } from '../services/weatherApi'
import { useWeather } from '../hooks/useWeather'
import {
  formatTemperature,
  formatVisibility,
  formatWindSpeed,
  formatHumidity,
  formatTime,
} from '../utils/format'
import { describeWeather } from '../utils/weatherCodes'

export default function Dashboard() {
  const [location, setLocation] = useState(null)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState('')

  const [backendFogRisk, setBackendFogRisk] = useState(null)

  const weather = useWeather(location)
  const d = weather.data

  // Load Pollachi as the default location.
  useEffect(() => {
    const controller = new AbortController()

    async function loadDefaultLocation() {
      try {
        const places = await searchLocations('Pollachi', controller.signal)

        if (places.length > 0) {
          setLocation(places[0])
          setQuery(places[0].name)
        } else {
          setSearchError('Could not find the default location.')
        }
      } catch (error) {
        if (error.name !== 'AbortError') {
          setSearchError('Could not load the default location.')
        }
      }
    }

    loadDefaultLocation()

    return () => controller.abort()
  }, [])

  // Search locations as the user types.
  useEffect(() => {
    const q = query.trim()

    if (q.length < 2 || (location && q === location.name)) {
      setResults([])
      setSearching(false)
      return
    }

    const controller = new AbortController()

    const timer = setTimeout(async () => {
      setSearching(true)
      setSearchError('')

      try {
        const places = await searchLocations(q, controller.signal)
        setResults(places)
      } catch (error) {
        if (error.name !== 'AbortError') {
          setSearchError('Location search failed. Please try again.')
        }
      } finally {
        if (!controller.signal.aborted) {
          setSearching(false)
        }
      }
    }, 350)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, location])

  function chooseLocation(place) {
    setLocation(place)
    setQuery(place.name)
    setResults([])
    setSearchError('')
  }

  const currentVisibility = d?.visibility ?? null

  const temperature = d?.current?.temperature ?? null
  const humidity = d?.current?.humidity ?? null
  const dewPoint = d?.current?.dewPoint ?? null
  const windSpeed = d?.current?.windSpeed ?? null
  const weatherCode = d?.current?.weatherCode ?? null

  // Existing local risk engine remains as a fallback.
  const localFogRisk = d
    ? calculateFogRisk({
        visibility: currentVisibility,
        humidity,
        dewPoint,
        temperature,
        windSpeed,
        weatherCode,
      })
    : null

  // Ask the backend to calculate the dashboard risk.
  useEffect(() => {
    setBackendFogRisk(null)

    if (!d) return

    const controller = new AbortController()

    async function loadBackendRisk() {
      try {
        const result = await calculateFogRiskRemote(
          {
            temperature,
            humidity,
            dewPoint,
            windSpeed,
            visibility: currentVisibility,
            weatherCode,
          },
          controller.signal
        )

        if (!controller.signal.aborted) {
          setBackendFogRisk(result)
        }
      } catch (error) {
        if (error.name !== 'AbortError') {
          console.warn(
            'Backend risk unavailable. Using local risk calculation.',
            error
          )
        }
      }
    }

    loadBackendRisk()

    return () => controller.abort()
  }, [
    d,
    temperature,
    humidity,
    dewPoint,
    windSpeed,
    currentVisibility,
    weatherCode,
  ])

  // Backend result takes priority; local result is the fallback.
  const fogRisk = backendFogRisk ?? localFogRisk

  const riskSource = backendFogRisk ? 'Backend API' : 'Local fallback'
  const meta = RISK_META[fogRisk?.level ?? 'NONE']

  const locationLabel = location
    ? [location.name, location.region, location.country]
        .filter(Boolean)
        .join(', ')
    : 'Finding location...'

  return (
    <>
      <header className="topbar">
        <div>
          <h1 className="page-title">Fog Intelligence Dashboard</h1>
          <p className="page-sub">
            Know the visibility risk before you travel.
          </p>
        </div>

        <div className="search" style={{ position: 'relative' }}>
          <Search size={18} />
          <input
            type="text"
            placeholder="Search a city or place..."
            aria-label="Search location"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />

          {searching && (
            <span style={{ fontSize: 12 }}>Searching...</span>
          )}

          {results.length > 0 && (
            <div
              style={{
                position: 'absolute',
                top: 'calc(100% + 8px)',
                left: 0,
                right: 0,
                zIndex: 20,
                background: '#ffffff',
                color: '#17243A',
                borderRadius: 10,
                boxShadow: '0 8px 24px rgba(0,0,0,0.15)',
                overflow: 'hidden',
              }}
            >
              {results.map((place) => (
                <button
                  key={place.id}
                  type="button"
                  onClick={() => chooseLocation(place)}
                  style={{
                    display: 'block',
                    width: '100%',
                    padding: '12px 14px',
                    border: 0,
                    borderBottom: '1px solid #e5e7eb',
                    background: '#ffffff',
                    color: '#17243A',
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <strong>{place.name}</strong>
                  <small style={{ display: 'block', opacity: 0.7 }}>
                    {[place.region, place.country].filter(Boolean).join(', ')}
                  </small>
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      {searchError && (
        <p role="alert" style={{ color: '#ef4444' }}>
          {searchError}
        </p>
      )}

      {weather.status === 'loading' && (
        <Card title="Loading weather">
          <p>
            <CloudFog size={18} /> Fetching live weather for {locationLabel}...
          </p>
        </Card>
      )}

      {weather.status === 'error' && (
        <Card title="Weather unavailable">
          <p>{weather.error}</p>
          <button type="button" onClick={weather.retry}>
            Try again
          </button>
        </Card>
      )}

      {weather.status === 'success' && d && (
        <>
          <section className="hero">
            <div className="hero-left">
              <div className="chip">
                <MapPin size={14} /> {locationLabel}
              </div>

              <div className="hero-temp">
                {formatTemperature(temperature)}
              </div>

              <div className="hero-summary">
                <CloudFog size={20} />
                {describeWeather(weatherCode)}
              </div>

              <div className="hero-meta">
                <Clock size={14} />
                Last updated: {formatTime(d.current.time)}
              </div>

              <div
                className="hero-risk"
                style={{ background: meta.soft, color: meta.color }}
              >
                <span
                  className="pulse"
                  style={{ background: meta.color }}
                />
                {meta.label} fog risk
              </div>
            </div>

            <div className="hero-right">
              <RiskGauge score={fogRisk?.score ?? null} />

              <p className="hero-note">
                {fogRisk?.message}
                {' '}Prototype heuristic score, not a validated prediction.
              </p>

              <p className="hero-note" style={{ fontSize: 11 }}>
                Assessment source: {riskSource}
              </p>
            </div>
          </section>

          <div className="grid grid-stats">
            <StatCard
              label="Temperature"
              value={temperature ?? '--'}
              unit="°C"
              icon={Thermometer}
              tint="#f97316"
              hint="Air temperature"
            />

            <StatCard
              label="Humidity"
              value={humidity ?? '--'}
              unit="%"
              icon={Droplets}
              tint="#3b82f6"
              hint="Relative humidity"
            />

            <StatCard
              label="Visibility"
              value={
                currentVisibility == null
                  ? 'N/A'
                  : Math.round(currentVisibility)
              }
              unit={currentVisibility == null ? '' : 'm'}
              icon={Eye}
              tint="#14b8a6"
              hint="Provider-reported forecast"
            />

            <StatCard
              label="Wind speed"
              value={windSpeed ?? '--'}
              unit="km/h"
              icon={Wind}
              tint="#8b5cf6"
              hint="At 10 m height"
            />
          </div>

          <div className="grid grid-main">
            <Card title="Visibility forecast (next 12 hours)" icon={Eye}>
              <div
                className="bars"
                role="img"
                aria-label="Hourly visibility forecast chart"
              >
                {d.hourly.map((hour) => {
                  const visibility = hour.visibility
                  const level = levelFromVisibility(visibility)
                  const color = RISK_META[level].color

                  const height =
                    visibility == null
                      ? 0
                      : Math.max(
                          8,
                          Math.min(100, (visibility / 4500) * 100)
                        )

                  const time = formatTime(hour.time)

                  return (
                    <div
                      className="bar-col"
                      key={hour.time}
                      title={`${time}: ${formatVisibility(visibility)}`}
                    >
                      <div className="bar-track">
                        <div
                          className="bar"
                          style={{
                            height: `${height}%`,
                            background: color,
                          }}
                        />
                      </div>
                      <span className="bar-x">{time}</span>
                    </div>
                  )
                })}
              </div>

              <div className="legend">
                {['LOW', 'MODERATE', 'HIGH', 'CRITICAL'].map((key) => (
                  <span key={key}>
                    <i style={{ background: RISK_META[key].color }} />
                    {RISK_META[key].label}
                  </span>
                ))}
              </div>
            </Card>

            <Card title="Current weather conditions" icon={Info} dark>
              <div className="factors">
                <div className="factor">
                  <div className="factor-row">
                    <span>Humidity</span>
                    <small>{formatHumidity(humidity)}</small>
                  </div>
                </div>

                <div className="factor">
                  <div className="factor-row">
                    <span>Dew point</span>
                    <small>{formatTemperature(dewPoint)}</small>
                  </div>
                </div>

                <div className="factor">
                  <div className="factor-row">
                    <span>Wind speed</span>
                    <small>{formatWindSpeed(windSpeed)}</small>
                  </div>
                </div>

                <div className="factor">
                  <div className="factor-row">
                    <span>Visibility</span>
                    <small>{formatVisibility(currentVisibility)}</small>
                  </div>
                </div>
              </div>

              <p className="risk-note">
                Live weather conditions from Open-Meteo. These readings
                are not direct road measurements.
              </p>
            </Card>
          </div>

          <div className="grid grid-bottom">
            <Card title="Weather status" icon={Bell}>
              <div className="alert-item">
                <span
                  className="alert-dot"
                  style={{ background: meta.color }}
                />
                <div>
                  <strong>{meta.label} fog risk</strong>
                  <p>
                    {currentVisibility == null
                      ? 'Provider visibility data is unavailable.'
                      : `Current forecast visibility: ${formatVisibility(currentVisibility)}.`}
                  </p>
                </div>
                <ChevronRight size={16} />
              </div>
            </Card>

            <div className="disclaimer">
              <Info size={18} />
              <p>
                FogGuard shows weather-provider data and estimated fog
                potential. It is not a direct road measurement and cannot
                guarantee that a road is safe.
              </p>
            </div>
          </div>
        </>
      )}
    </>
  )
}
