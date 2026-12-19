
import { useEffect, useState } from 'react'
import {
  Brain, Search, MapPin, CloudFog, Eye, Droplets,
  Wind, Thermometer, AlertTriangle, Lightbulb,
  Clock, RefreshCw, Route, ArrowRight, CarFront,
} from 'lucide-react'

import Card from '../components/Card'
import { RISK_META } from '../utils/risk'
import { calculateFogRisk } from '../utils/fogRisk'
import { calculateFogRiskRemote } from '../services/fogRiskApi'
import { searchLocations } from '../services/weatherApi'
import { useWeather } from '../hooks/useWeather'
import {
  formatTemperature,
  formatVisibility,
  formatTime,
} from '../utils/format'
import { describeWeather } from '../utils/weatherCodes'

function getRiskColor(level) {
  return RISK_META[level]?.color ?? RISK_META.NONE.color
}

function getCheckpointRisk(checkpoint) {
  if (checkpoint.fogRisk) return checkpoint.fogRisk
  if (checkpoint.weather) return calculateFogRisk(checkpoint.weather)
  return null
}

// Produces explanations from the actual scoring factors.
// It does not invent or estimate individual factor contributions.
function explainRiskFactors(risk) {
  if (!risk?.factors?.length) {
    return ['Detailed factor breakdown is not available for this assessment.']
  }

  return risk.factors.map((factor) => {
    if (factor.points == null) {
      return `${factor.name}: unavailable. This factor was excluded from the calculation.`
    }

    return `${factor.name}: ${factor.points}/${factor.weight} points contributed (${factor.percentage ?? 0}% of this factor's maximum).`
  })
}

// Overall journey advisory.
// The highest-risk checkpoint is used instead of averaging the route.
function getJourneyAdvisory(checkpoints, assessedCheckpoints) {
  if (checkpoints.length === 0 || assessedCheckpoints.length === 0) {
    return {
      type: 'incomplete',
      title: 'Waiting for weather assessments',
      message: 'There are not enough completed checkpoint assessments to provide a journey advisory.',
      action: 'Wait for route weather and risk calculations to finish.',
    }
  }

  const incomplete = checkpoints.some((checkpoint) => {
    const risk = getCheckpointRisk(checkpoint)

    return (
      !checkpoint.weather ||
      !risk ||
      !Number.isFinite(risk.score)
    )
  })

  const missingVisibility = assessedCheckpoints.some(
    (checkpoint) => checkpoint.weather?.visibility == null
  )

  // Do not give a reassuring recommendation when the route data is incomplete.
  if (incomplete || missingVisibility) {
    return {
      type: 'insufficient',
      title: 'Insufficient data to assess travel',
      message: missingVisibility
        ? 'Visibility information is missing at one or more route checkpoints. The risk engine may estimate fog potential using other weather factors, but that is not enough to make a reliable visibility-based journey assessment.'
        : 'Weather or risk information is missing at one or more route checkpoints. The full route cannot yet be assessed.',
      action: 'Wait for missing readings or check an additional, up-to-date weather source before making a travel decision.',
    }
  }

  const highest = [...assessedCheckpoints].sort(
    (a, b) => b.analysisRisk.score - a.analysisRisk.score
  )[0]

  const lowestVisibility = Math.min(
    ...assessedCheckpoints.map(
      (checkpoint) => checkpoint.weather.visibility
    )
  )

  const score = highest.analysisRisk.score

  // Poor visibility can increase the advisory regardless of the route score.
  if (lowestVisibility <= 500 || score >= 75) {
    return {
      type: 'critical',
      title: 'Strongly consider postponing',
      message: `The route has a significant concern near ${highest.placeName || `Checkpoint ${highest.id + 1}`}. The highest calculated risk is ${score}/100${lowestVisibility <= 500 ? `, and forecast visibility falls to ${formatVisibility(lowestVisibility)}` : ''}.`,
      action: 'Consider postponing and reassessing conditions before departure. Check local warnings and updated visibility information.',
      checkpoint: highest,
    }
  }

  if (lowestVisibility <= 1000 || score >= 50) {
    return {
      type: 'high',
      title: 'Consider delaying and reassessing',
      message: `The highest-risk section is near ${highest.placeName || `Checkpoint ${highest.id + 1}`} with a score of ${score}/100. The lowest forecast visibility along the route is ${formatVisibility(lowestVisibility)}.`,
      action: 'Recheck conditions before departure. Consider delaying if visibility is poor or local warnings are active.',
      checkpoint: highest,
    }
  }

  if (lowestVisibility <= 2000 || score >= 25) {
    return {
      type: 'moderate',
      title: 'Travel with caution',
      message: `The highest-risk section is near ${highest.placeName || `Checkpoint ${highest.id + 1}`} with a score of ${score}/100. Forecast visibility reaches ${formatVisibility(lowestVisibility)} at its lowest point.`,
      action: 'Check updated local conditions, allow extra travel time, and be prepared to change your plans if visibility deteriorates.',
      checkpoint: highest,
    }
  }

  return {
    type: 'low',
    title: 'Travel may be reasonable with caution',
    message: `The highest calculated route risk is ${score}/100 near ${highest.placeName || `Checkpoint ${highest.id + 1}`}, and the lowest forecast visibility is ${formatVisibility(lowestVisibility)}.`,
    action: 'Continue checking current weather and local road conditions before departure. This assessment is not a safety clearance.',
    checkpoint: highest,
  }
}

function getAdvisoryColor(type) {
  if (type === 'critical') return '#ef4444'
  if (type === 'high') return '#f97316'
  if (type === 'moderate') return '#eab308'
  if (type === 'low') return '#22c55e'
  return '#64748b'
}

function buildInsights(weather, risk) {
  const insights = []
  const recommendations = []

  const visibility = weather.visibility
  const humidity = weather.humidity
  const dewPoint = weather.dewPoint
  const temperature = weather.temperature
  const windSpeed = weather.windSpeed
  const weatherCode = weather.weatherCode

  if (visibility == null) {
    insights.push({
      title: 'Visibility data unavailable',
      detail:
        'The provider has not supplied visibility for this reading. Fog potential is estimated from other available weather factors.',
    })
  } else if (visibility <= 500) {
    insights.push({
      title: 'Very poor forecast visibility',
      detail: `The provider reports visibility of ${formatVisibility(visibility)}. This is a major contributor to the fog-risk score.`,
    })
    recommendations.push(
      'Consider delaying travel or checking for a safer alternative when visibility is this limited.'
    )
  } else if (visibility <= 2000) {
    insights.push({
      title: 'Reduced forecast visibility',
      detail: `Forecast visibility is ${formatVisibility(visibility)}. Reduced visibility can make it harder to identify hazards at a distance.`,
    })
    recommendations.push(
      'Check the latest local conditions before starting your journey.'
    )
  } else {
    insights.push({
      title: 'Visibility is relatively clear',
      detail: `The provider reports visibility of ${formatVisibility(visibility)}. This currently contributes less to the fog-risk score.`,
    })
  }

  if (humidity != null && humidity >= 80) {
    insights.push({
      title: 'High atmospheric moisture',
      detail: `Relative humidity is ${Math.round(humidity)}%. Moist air can support fog formation, especially when temperatures approach the dew point.`,
    })
    recommendations.push(
      'Pay attention to changing visibility during humid early-morning or nighttime conditions.'
    )
  } else if (humidity != null) {
    insights.push({
      title: 'Humidity is not especially high',
      detail: `Relative humidity is ${Math.round(humidity)}%. This currently provides less support for fog formation than very humid conditions.`,
    })
  }

  if (temperature != null && dewPoint != null) {
    const gap = temperature - dewPoint

    if (gap <= 2) {
      insights.push({
        title: 'Temperature is close to the dew point',
        detail: `The temperature is only ${gap.toFixed(1)}°C above the dew point. This can support condensation and fog formation.`,
      })
    } else {
      insights.push({
        title: 'Temperature is above the dew point',
        detail: `The temperature is ${gap.toFixed(1)}°C above the dew point. The larger gap currently suggests less immediate support for condensation.`,
      })
    }
  }

  if (windSpeed != null && windSpeed < 10) {
    insights.push({
      title: 'Light wind conditions',
      detail: `Wind speed is ${windSpeed} km/h. Light winds can allow near-surface moisture and fog to persist.`,
    })
  } else if (windSpeed != null) {
    insights.push({
      title: 'Wind is helping mix the air',
      detail: `Wind speed is ${windSpeed} km/h. Stronger air movement can reduce the persistence of some local fog conditions.`,
    })
  }

  if (weatherCode === 45 || weatherCode === 48) {
    insights.push({
      title: 'Fog conditions reported by provider',
      detail: `The weather provider describes the current condition as ${describeWeather(weatherCode)}.`,
    })
  }

  if (recommendations.length === 0) {
    recommendations.push(
      'Continue checking updated weather and visibility information before travelling.'
    )
  }

  recommendations.push(
    'Never rely on this score alone to decide whether to travel.'
  )

  return { insights, recommendations, score: risk?.score }
}

function CheckpointWeather({ checkpoint, upcoming = false }) {
  const weather = checkpoint.weather
  const risk = getCheckpointRisk(checkpoint)
  const factorExplanations = explainRiskFactors(risk)

  return (
    <div
      style={{
        padding: 14,
        border: '1px solid rgba(128,128,128,0.2)',
        borderRadius: 12,
        display: 'grid',
        gap: 10,
      }}
    >
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 8,
      }}>
        <div>
          <strong>
            {checkpoint.placeName ||
              `Checkpoint ${checkpoint.id + 1}`}
          </strong>
          <p style={{ margin: '4px 0 0', opacity: 0.7, fontSize: 12 }}>
            {checkpoint.distanceKm} km from route start
            {upcoming ? ' · Upcoming checkpoint' : ''}
          </p>
        </div>

        {risk && Number.isFinite(risk.score) ? (
          <strong style={{ color: getRiskColor(risk.level) }}>
            {risk.level} · {risk.score}/100
          </strong>
        ) : (
          <span>
            {checkpoint.weatherLoading ? 'Loading...' : 'Risk unavailable'}
          </span>
        )}
      </div>

      {weather ? (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))',
          gap: 10,
        }}>
          <div>
            <small>Temperature</small>
            <strong style={{ display: 'block' }}>
              {formatTemperature(weather.temperature)}
            </strong>
          </div>
          <div>
            <small>Humidity</small>
            <strong style={{ display: 'block' }}>
              {weather.humidity == null ? 'N/A' : `${weather.humidity}%`}
            </strong>
          </div>
          <div>
            <small>Visibility</small>
            <strong style={{ display: 'block' }}>
              {formatVisibility(weather.visibility)}
            </strong>
          </div>
          <div>
            <small>Wind</small>
            <strong style={{ display: 'block' }}>
              {weather.windSpeed == null ? 'N/A' : `${weather.windSpeed} km/h`}
            </strong>
          </div>
        </div>
      ) : (
        <p style={{ margin: 0, opacity: 0.7 }}>
          {checkpoint.weatherLoading
            ? 'Weather information is loading.'
            : checkpoint.weatherError || 'Weather information unavailable.'}
        </p>
      )}

      {risk?.message && (
        <p style={{ margin: 0, fontSize: 13 }}>
          {risk.message}
        </p>
      )}

      {risk && (
        <details style={{
          borderTop: '1px solid rgba(128,128,128,0.2)',
          paddingTop: 10,
        }}>
          <summary style={{
            cursor: 'pointer',
            fontWeight: 700,
          }}>
            Why this risk?
          </summary>

          <div style={{
            display: 'grid',
            gap: 9,
            marginTop: 12,
          }}>
            {factorExplanations.map((explanation, index) => (
              <p key={index} style={{
                margin: 0,
                fontSize: 13,
                lineHeight: 1.5,
              }}>
                {explanation}
              </p>
            ))}

            <p style={{
              margin: 0,
              fontSize: 12,
              opacity: 0.7,
            }}>
              The overall score is normalised using the weights of the
              available factors. Missing factors are excluded.
            </p>
          </div>
        </details>
      )}
    </div>
  )
}

export default function AIFogInsights({
  route,
  onRouteChange,
  routeCheckpoints = [],
}) {
  const [mode, setMode] = useState('location')

  const [location, setLocation] = useState(null)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [backendRisk, setBackendRisk] = useState(null)

  const weather = useWeather(location)
  const data = weather.data

  // Default single-location analysis.
  useEffect(() => {
    const controller = new AbortController()

    async function loadDefaultLocation() {
      try {
        const places = await searchLocations(
          'Pollachi',
          controller.signal
        )

        if (!controller.signal.aborted && places.length > 0) {
          setLocation(places[0])
          setQuery(places[0].name)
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

  // Search for a single location.
  useEffect(() => {
    const value = query.trim()

    if (value.length < 2 || (location && value === location.name)) {
      setResults([])
      return
    }

    const controller = new AbortController()

    const timer = setTimeout(async () => {
      setSearching(true)
      setSearchError('')

      try {
        const places = await searchLocations(value, controller.signal)

        if (!controller.signal.aborted) {
          setResults(places)
        }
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

  const current = data?.current

  const temperature = current?.temperature ?? null
  const humidity = current?.humidity ?? null
  const dewPoint = current?.dewPoint ?? null
  const windSpeed = current?.windSpeed ?? null
  const visibility = data?.visibility ?? null
  const weatherCode = current?.weatherCode ?? null

  const localRisk = data
    ? calculateFogRisk({
        temperature,
        humidity,
        dewPoint,
        windSpeed,
        visibility,
        weatherCode,
      })
    : null

  // Backend calculation for single-location analysis.
  useEffect(() => {
    setBackendRisk(null)

    if (!data) return

    const controller = new AbortController()

    async function loadRisk() {
      try {
        const result = await calculateFogRiskRemote(
          {
            temperature,
            humidity,
            dewPoint,
            windSpeed,
            visibility,
            weatherCode,
          },
          controller.signal
        )

        if (!controller.signal.aborted) {
          setBackendRisk(result)
        }
      } catch (error) {
        if (error.name !== 'AbortError') {
          console.warn('Using local fog-risk calculation.', error)
        }
      }
    }

    loadRisk()
    return () => controller.abort()
  }, [
    data,
    temperature,
    humidity,
    dewPoint,
    windSpeed,
    visibility,
    weatherCode,
  ])

  const risk = backendRisk ?? localRisk
  const meta = RISK_META[risk?.level ?? 'NONE']

  const insightResult = data && risk
    ? buildInsights(
        {
          temperature,
          humidity,
          dewPoint,
          windSpeed,
          visibility,
          weatherCode,
        },
        risk
      )
    : null

  const upcomingHours = (data?.hourly ?? []).slice(0, 6)

  // Route analysis uses the shared checkpoint data from Weather Map.
  const assessedCheckpoints = routeCheckpoints
    .map((checkpoint) => ({
      ...checkpoint,
      analysisRisk: getCheckpointRisk(checkpoint),
    }))
    .filter((checkpoint) =>
      Number.isFinite(checkpoint.analysisRisk?.score)
    )

  const sortedCheckpoints = [...assessedCheckpoints].sort(
    (a, b) =>
      b.analysisRisk.score - a.analysisRisk.score
  )

  const highestRiskCheckpoint = sortedCheckpoints[0] ?? null

  const nextCheckpoint = [...routeCheckpoints]
    .filter((checkpoint) => checkpoint.weather)
    .sort((a, b) => a.distanceKm - b.distanceKm)[0] ?? null

  const routeCounts = {
    LOW: 0,
    MODERATE: 0,
    HIGH: 0,
    CRITICAL: 0,
  }

  assessedCheckpoints.forEach((checkpoint) => {
    const level = checkpoint.analysisRisk.level?.toUpperCase()
    if (level in routeCounts) routeCounts[level] += 1
  })

  const hasRoute = Boolean(route?.from && route?.to)

  const journeyAdvisory = getJourneyAdvisory(
    routeCheckpoints,
    assessedCheckpoints
  )

  return (
    <>
      <header className="topbar">
        <div>
          <h1 className="page-title">AI Fog Insights</h1>
          <p className="page-sub">
            Understand fog risk at a location or along your journey.
          </p>
        </div>
      </header>

      <Card title="Choose analysis type" icon={Brain}>
        <div style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 10,
        }}>
          <button
            type="button"
            onClick={() => setMode('location')}
            style={{
              padding: '12px 18px',
              borderRadius: 10,
              border: mode === 'location'
                ? '2px solid #2563eb'
                : '1px solid rgba(128,128,128,0.3)',
              background: mode === 'location'
                ? 'rgba(37,99,235,0.12)'
                : 'transparent',
              color: 'inherit',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <MapPin size={17} />
            Single Location
          </button>

          <button
            type="button"
            onClick={() => setMode('route')}
            style={{
              padding: '12px 18px',
              borderRadius: 10,
              border: mode === 'route'
                ? '2px solid #2563eb'
                : '1px solid rgba(128,128,128,0.3)',
              background: mode === 'route'
                ? 'rgba(37,99,235,0.12)'
                : 'transparent',
              color: 'inherit',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <Route size={17} />
            Route Fog Analysis
          </button>
        </div>
      </Card>

      {mode === 'location' && (
        <>
          <Card title="Analyse a location" icon={Search}>
            <div style={{ position: 'relative' }}>
              <div className="search" style={{ width: '100%' }}>
                <Search size={18} />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search a city or place..."
                  aria-label="Search a location for fog insights"
                />
                {searching && (
                  <span style={{ fontSize: 12 }}>Searching...</span>
                )}
              </div>

              {results.length > 0 && (
                <div style={{
                  position: 'absolute',
                  top: 'calc(100% + 6px)',
                  left: 0,
                  right: 0,
                  zIndex: 30,
                  background: '#fff',
                  color: '#17243A',
                  borderRadius: 10,
                  boxShadow: '0 8px 24px rgba(0,0,0,0.15)',
                  overflow: 'hidden',
                }}>
                  {results.map((place) => (
                    <button
                      key={place.id}
                      type="button"
                      onClick={() => chooseLocation(place)}
                      style={{
                        display: 'block',
                        width: '100%',
                        padding: 12,
                        textAlign: 'left',
                        background: '#fff',
                        color: '#17243A',
                        border: 0,
                        borderBottom: '1px solid #e5e7eb',
                        cursor: 'pointer',
                      }}
                    >
                      <strong>{place.name}</strong>
                      <small style={{ display: 'block', opacity: 0.7 }}>
                        {[place.region, place.country]
                          .filter(Boolean)
                          .join(', ')}
                      </small>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {searchError && (
              <p role="alert" style={{ color: '#ef4444' }}>
                {searchError}
              </p>
            )}

            {location && (
              <p style={{ marginTop: 12 }}>
                <MapPin size={15} /> Analysing {location.name}
                {location.country ? `, ${location.country}` : ''}
              </p>
            )}
          </Card>

          {weather.status === 'loading' && (
            <Card title="Preparing your insights">
              <p>Fetching the latest available weather information...</p>
            </Card>
          )}

          {weather.status === 'error' && (
            <Card title="Weather unavailable">
              <p>{weather.error}</p>
              <button type="button" onClick={weather.retry}>
                <RefreshCw size={15} /> Try again
              </button>
            </Card>
          )}

          {weather.status === 'success' && data && risk && (
            <>
              <Card title="Current fog-risk assessment" icon={Brain}>
                <div style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 24,
                  alignItems: 'center',
                }}>
                  <div>
                    <div style={{
                      fontSize: 34,
                      fontWeight: 800,
                      color: getRiskColor(risk.level),
                    }}>
                      {risk.score}/100
                    </div>
                    <strong style={{ color: getRiskColor(risk.level) }}>
                      {risk.level} RISK
                    </strong>
                  </div>

                  <div style={{ flex: 1, minWidth: 200 }}>
                    <p>{risk.message}</p>
                    <small>
                      Assessment: {backendRisk ? 'Backend API' : 'Local fallback'}
                      {' · '}
                      {risk.basis === 'estimated'
                        ? 'Estimated fog potential'
                        : 'Provider visibility available'}
                    </small>
                  </div>
                </div>
              </Card>

              <Card title="What is influencing the risk?" icon={Lightbulb}>
                <div style={{ display: 'grid', gap: 16 }}>
                  {insightResult.insights.map((item, index) => (
                    <div key={index} className="alert-item">
                      <span
                        className="alert-dot"
                        style={{ background: meta.color }}
                      />
                      <div>
                        <strong>{item.title}</strong>
                        <p>{item.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>

              <Card title="Weather readings used" icon={CloudFog}>
                <div className="grid grid-stats">
                  <div>
                    <Thermometer size={19} />
                    <p>Temperature</p>
                    <strong>{formatTemperature(temperature)}</strong>
                  </div>
                  <div>
                    <Droplets size={19} />
                    <p>Humidity</p>
                    <strong>{humidity == null ? 'N/A' : `${humidity}%`}</strong>
                  </div>
                  <div>
                    <Eye size={19} />
                    <p>Visibility</p>
                    <strong>{formatVisibility(visibility)}</strong>
                  </div>
                  <div>
                    <Wind size={19} />
                    <p>Wind</p>
                    <strong>{windSpeed == null ? 'N/A' : `${windSpeed} km/h`}</strong>
                  </div>
                </div>
              </Card>

              <Card title="Upcoming weather outlook" icon={Clock}>
                {upcomingHours.length === 0 ? (
                  <p>No hourly forecast is available right now.</p>
                ) : (
                  <div style={{ display: 'grid', gap: 12 }}>
                    {upcomingHours.map((hour) => {
                      const forecastRisk = calculateFogRisk({
                        temperature: hour.temperature,
                        humidity: hour.humidity,
                        dewPoint: hour.dewPoint,
                        windSpeed: hour.windSpeed,
                        visibility: hour.visibility,
                        weatherCode: hour.weatherCode,
                      })

                      return (
                        <div
                          key={hour.time}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: 10,
                            padding: '10px 0',
                            borderBottom: '1px solid rgba(128,128,128,0.2)',
                          }}
                        >
                          <strong>{formatTime(hour.time)}</strong>
                          <span>{formatTemperature(hour.temperature)}</span>
                          <span>{formatVisibility(hour.visibility)}</span>
                          <strong style={{ color: getRiskColor(forecastRisk.level) }}>
                            {forecastRisk.level}
                          </strong>
                        </div>
                      )
                    })}
                  </div>
                )}
                <p className="risk-note">
                  Hourly outlook uses the local FogGuard prototype risk engine.
                  These are forecast estimates, not roadside measurements.
                </p>
              </Card>

              <Card title="Suggested precautions" icon={AlertTriangle}>
                <ul style={{ paddingLeft: 20, lineHeight: 1.8 }}>
                  {insightResult.recommendations.map((item, index) => (
                    <li key={index}>{item}</li>
                  ))}
                </ul>
              </Card>

              <div className="disclaimer">
                <AlertTriangle size={18} />
                <p>
                  These are rule-based weather insights generated from provider
                  data and FogGuard's prototype risk engine. They are not a
                  validated prediction, direct road observation, or guarantee
                  of road safety. Do not interact with the app while driving.
                </p>
              </div>
            </>
          )}
        </>
      )}

      {mode === 'route' && (
        <>
          <Card title="Selected journey" icon={CarFront}>
            {hasRoute ? (
              <div style={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 12,
              }}>
                <div>
                  <small>FROM</small>
                  <strong style={{ display: 'block' }}>{route.from.name}</strong>
                </div>
                <ArrowRight size={20} />
                <div>
                  <small>TO</small>
                  <strong style={{ display: 'block' }}>{route.to.name}</strong>
                </div>
              </div>
            ) : (
              <p>
                No journey selected yet. Open Weather Map, choose your FROM
                and TO locations, and load the route first.
              </p>
            )}
          </Card>

          {!hasRoute && (
            <Card title="Route required">
              <p>
                Select a starting location and destination in Weather Map
                before running route fog analysis.
              </p>
            </Card>
          )}

          {hasRoute && routeCheckpoints.length === 0 && (
            <Card title="Waiting for route data">
              <p>
                Your journey is selected, but checkpoint data has not arrived
                yet. Open Weather Map and wait until checkpoint weather
                analysis finishes, then return here.
              </p>
            </Card>
          )}

          {hasRoute && routeCheckpoints.length > 0 && (
            <>
              <Card title="Journey travel advisory" icon={CarFront}>
                <div style={{
                  borderLeft: `5px solid ${getAdvisoryColor(journeyAdvisory.type)}`,
                  padding: '12px 16px',
                  borderRadius: 8,
                  background: 'rgba(128,128,128,0.08)',
                }}>
                  <strong style={{
                    display: 'block',
                    fontSize: 19,
                    color: getAdvisoryColor(journeyAdvisory.type),
                  }}>
                    {journeyAdvisory.title}
                  </strong>

                  <p style={{ lineHeight: 1.6 }}>
                    {journeyAdvisory.message}
                  </p>

                  <p style={{ marginBottom: 0 }}>
                    <strong>Recommendation: </strong>
                    {journeyAdvisory.action}
                  </p>
                </div>

                <p className="risk-note">
                  This is a FogGuard prototype advisory based on the highest
                  checkpoint risk and available forecast visibility. Its
                  thresholds are illustrative, not official travel rules or
                  a guarantee of road conditions.
                </p>
              </Card>

              <Card title="Route analysis overview" icon={Brain}>
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
                  gap: 14,
                }}>
                  <div>
                    <strong style={{ fontSize: 25 }}>
                      {routeCheckpoints.length}
                    </strong>
                    <p>Route checkpoints</p>
                  </div>
                  <div>
                    <strong style={{ fontSize: 25 }}>
                      {assessedCheckpoints.length}
                    </strong>
                    <p>Risk assessments</p>
                  </div>
                  <div>
                    <strong style={{ fontSize: 25, color: getRiskColor('HIGH') }}>
                      {routeCounts.HIGH + routeCounts.CRITICAL}
                    </strong>
                    <p>High / critical</p>
                  </div>
                </div>

                <div style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 12,
                  marginTop: 16,
                }}>
                  {Object.entries(routeCounts).map(([level, count]) => (
                    <span key={level} style={{
                      color: getRiskColor(level),
                      fontWeight: 700,
                      fontSize: 13,
                    }}>
                      {level}: {count}
                    </span>
                  ))}
                </div>
              </Card>

              {highestRiskCheckpoint && (
                <Card title="Highest-risk route section" icon={AlertTriangle}>
                  <div style={{
                    fontSize: 28,
                    fontWeight: 800,
                    color: getRiskColor(highestRiskCheckpoint.analysisRisk.level),
                  }}>
                    {highestRiskCheckpoint.analysisRisk.score}/100
                  </div>

                  <strong>
                    {highestRiskCheckpoint.placeName ||
                      `Checkpoint ${highestRiskCheckpoint.id + 1}`}
                  </strong>

                  <p>
                    {highestRiskCheckpoint.distanceKm} km from the starting
                    point · {highestRiskCheckpoint.analysisRisk.level} risk
                  </p>

                  <p>
                    {highestRiskCheckpoint.analysisRisk.message ||
                      'This checkpoint has the highest calculated risk among the available route assessments.'}
                  </p>

                  <CheckpointWeather checkpoint={highestRiskCheckpoint} />
                </Card>
              )}

              {nextCheckpoint && (
                <Card title="Current available checkpoint weather" icon={CloudFog}>
                  <CheckpointWeather checkpoint={nextCheckpoint} />
                  <p className="risk-note">
                    This is the first available checkpoint in the route data,
                    not a live vehicle position.
                  </p>
                </Card>
              )}

              <Card title="Upcoming route checkpoint" icon={Clock}>
                {assessedCheckpoints.length > 1 ? (
                  <CheckpointWeather
                    checkpoint={
                      [...assessedCheckpoints].sort(
                        (a, b) => a.distanceKm - b.distanceKm
                      )[1]
                    }
                    upcoming
                  />
                ) : (
                  <p>
                    More checkpoint weather readings are needed to show an
                    upcoming section.
                  </p>
                )}
              </Card>

              <Card title="Checkpoint-by-checkpoint analysis" icon={Route}>
                <p className="risk-note">
                  Expand "Why this risk?" on any checkpoint to see the actual
                  points contributed by visibility, moisture, wind and weather.
                </p>

                <div style={{ display: 'grid', gap: 12 }}>
                  {routeCheckpoints.map((checkpoint) => (
                    <CheckpointWeather
                      key={checkpoint.id}
                      checkpoint={checkpoint}
                    />
                  ))}
                </div>
              </Card>

              <Card title="Route precautions" icon={Lightbulb}>
                <ul style={{ paddingLeft: 20, lineHeight: 1.8 }}>
                  {journeyAdvisory.type === 'critical' ||
                    journeyAdvisory.type === 'high' ? (
                    <li>
                      Give particular attention to the highest-risk route
                      section. Consider delaying and reassessing actual
                      conditions before departure.
                    </li>
                  ) : (
                    <li>
                      Check updated weather and visibility conditions along
                      the route before beginning your journey.
                    </li>
                  )}

                  <li>
                    If actual visibility is poor, reduce speed, increase
                    following distance and use appropriate vehicle lights.
                  </li>
                  <li>
                    Follow local traffic instructions and official weather
                    or road warnings.
                  </li>
                  <li>
                    Never rely on a route risk score alone to decide whether
                    to travel.
                  </li>
                </ul>
              </Card>

              <div className="disclaimer">
                <AlertTriangle size={18} />
                <p>
                  Route checkpoint readings are weather-provider estimates
                  at sampled coordinates, not direct roadside observations.
                  The route risk engine is a prototype heuristic and is not
                  a validated prediction or guarantee of road safety.
                  Travel advisory thresholds are illustrative project
                  thresholds, not official standards. Do not interact with
                  the app while driving.
                </p>
              </div>
            </>
          )}
        </>
      )}
    </>
  )
}
