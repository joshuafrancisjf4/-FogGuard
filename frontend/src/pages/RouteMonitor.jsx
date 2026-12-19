
import {
  Route,
  MapPin,
  CloudFog,
  AlertTriangle,
  Eye,
  Thermometer,
  Droplets,
  Wind,
} from 'lucide-react'

import Card from '../components/Card'
import { RISK_META } from '../utils/risk'
import { calculateFogRisk } from '../utils/fogRisk'
import {
  formatTemperature,
  formatVisibility,
} from '../utils/format'

function riskColor(level) {
  return RISK_META[level]?.color ?? RISK_META.NONE.color
}

function getRisk(checkpoint) {
  if (checkpoint.fogRisk) return checkpoint.fogRisk
  if (checkpoint.weather) return calculateFogRisk(checkpoint.weather)
  return null
}

function getAdvisory(checkpoints, assessed) {
  if (checkpoints.length === 0 || assessed.length === 0) {
    return {
      title: 'Waiting for route assessments',
      detail: 'Load a route and wait for checkpoint weather and risk calculations.',
      color: '#64748b',
    }
  }

  const incomplete = checkpoints.some((checkpoint) => {
    const risk = getRisk(checkpoint)
    return (
      !checkpoint.weather ||
      checkpoint.weather.visibility == null ||
      !Number.isFinite(risk?.score)
    )
  })

  if (incomplete) {
    return {
      title: 'Insufficient data to assess travel',
      detail: 'At least one checkpoint is missing weather or visibility information. Check updated conditions before making a travel decision.',
      color: '#64748b',
    }
  }

  const worst = [...assessed].sort(
    (a, b) => b.risk.score - a.risk.score
  )[0]

  const lowestVisibility = Math.min(
    ...assessed.map((item) => item.weather.visibility)
  )

  if (lowestVisibility <= 500 || worst.risk.score >= 75) {
    return {
      title: 'Strongly consider postponing',
      detail: `Highest risk: ${worst.risk.score}/100 near ${worst.placeName || `Checkpoint ${worst.id + 1}`}. Reassess conditions before departure.`,
      color: '#ef4444',
    }
  }

  if (lowestVisibility <= 1000 || worst.risk.score >= 50) {
    return {
      title: 'Consider delaying and reassessing',
      detail: `Highest risk: ${worst.risk.score}/100 near ${worst.placeName || `Checkpoint ${worst.id + 1}`}. Check local conditions and warnings before travelling.`,
      color: '#f97316',
    }
  }

  if (lowestVisibility <= 2000 || worst.risk.score >= 25) {
    return {
      title: 'Travel with caution',
      detail: `Highest risk: ${worst.risk.score}/100 near ${worst.placeName || `Checkpoint ${worst.id + 1}`}. Monitor changing visibility along the route.`,
      color: '#eab308',
    }
  }

  return {
    title: 'Travel may be reasonable with caution',
    detail: `Highest risk: ${worst.risk.score}/100. Continue checking updated weather and local road conditions before departure.`,
    color: '#22c55e',
  }
}

function CheckpointRow({ checkpoint, index }) {
  const risk = getRisk(checkpoint)
  const weather = checkpoint.weather

  return (
    <div style={{
      border: '1px solid rgba(128,128,128,0.2)',
      borderRadius: 12,
      padding: 14,
      display: 'grid',
      gap: 12,
    }}>
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 8,
      }}>
        <div>
          <strong>
            {checkpoint.placeName || `Checkpoint ${index + 1}`}
          </strong>
          <p style={{ margin: '4px 0 0', fontSize: 12, opacity: 0.7 }}>
            {checkpoint.distanceKm} km from route start
          </p>
        </div>

        {risk && Number.isFinite(risk.score) ? (
          <strong style={{ color: riskColor(risk.level) }}>
            {risk.level} · {risk.score}/100
          </strong>
        ) : (
          <span style={{ fontSize: 13 }}>
            {checkpoint.weatherLoading ? 'Loading...' : 'Risk unavailable'}
          </span>
        )}
      </div>

      {weather ? (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(105px, 1fr))',
          gap: 12,
        }}>
          <div>
            <Thermometer size={17} />
            <small style={{ display: 'block' }}>Temperature</small>
            <strong>{formatTemperature(weather.temperature)}</strong>
          </div>

          <div>
            <Droplets size={17} />
            <small style={{ display: 'block' }}>Humidity</small>
            <strong>
              {weather.humidity == null ? 'N/A' : `${weather.humidity}%`}
            </strong>
          </div>

          <div>
            <Eye size={17} />
            <small style={{ display: 'block' }}>Visibility</small>
            <strong>{formatVisibility(weather.visibility)}</strong>
          </div>

          <div>
            <Wind size={17} />
            <small style={{ display: 'block' }}>Wind</small>
            <strong>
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
    </div>
  )
}

export default function RouteMonitor({ route, routeCheckpoints = [] }) {
  const hasRoute = Boolean(route?.from && route?.to)

  const assessed = routeCheckpoints
    .map((checkpoint) => ({
      ...checkpoint,
      risk: getRisk(checkpoint),
    }))
    .filter((checkpoint) =>
      Number.isFinite(checkpoint.risk?.score)
    )

  const sorted = [...assessed].sort(
    (a, b) => b.risk.score - a.risk.score
  )

  const highest = sorted[0] ?? null
  const advisory = getAdvisory(routeCheckpoints, assessed)

  const counts = {
    LOW: 0,
    MODERATE: 0,
    HIGH: 0,
    CRITICAL: 0,
  }

  assessed.forEach((checkpoint) => {
    const level = checkpoint.risk.level?.toUpperCase()
    if (level in counts) counts[level] += 1
  })

  return (
    <>
      <header className="topbar">
        <div>
          <h1 className="page-title">Route Monitor</h1>
          <p className="page-sub">
            Monitor checkpoint weather and fog risk across your journey.
          </p>
        </div>
      </header>

      <Card title="Selected route" icon={Route}>
        {hasRoute ? (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
          }}>
            <div>
              <small>FROM</small>
              <strong style={{ display: 'block' }}>
                {route.from.name}
              </strong>
            </div>

            <Route size={20} />

            <div>
              <small>TO</small>
              <strong style={{ display: 'block' }}>
                {route.to.name}
              </strong>
            </div>
          </div>
        ) : (
          <p>
            No route selected. Open Weather Map and choose your FROM and TO
            locations first.
          </p>
        )}
      </Card>

      {hasRoute && routeCheckpoints.length === 0 && (
        <Card title="Waiting for checkpoint data">
          <p>
            Your route is selected, but checkpoint information has not arrived
            yet. Open Weather Map and wait for the route analysis to finish.
          </p>
        </Card>
      )}

      {hasRoute && routeCheckpoints.length > 0 && (
        <>
          <Card title="Journey travel advisory" icon={AlertTriangle}>
            <div style={{
              borderLeft: `5px solid ${advisory.color}`,
              borderRadius: 8,
              padding: 14,
              background: 'rgba(128,128,128,0.08)',
            }}>
              <strong style={{
                color: advisory.color,
                fontSize: 18,
              }}>
                {advisory.title}
              </strong>

              <p style={{ lineHeight: 1.6 }}>
                {advisory.detail}
              </p>
            </div>

            <p className="risk-note">
              Prototype advisory only. These thresholds are illustrative,
              not official travel rules or a guarantee of road safety.
            </p>
          </Card>

          <Card title="Route statistics" icon={CloudFog}>
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))',
              gap: 14,
            }}>
              <div>
                <strong style={{ fontSize: 25 }}>
                  {routeCheckpoints.length}
                </strong>
                <p>Total checkpoints</p>
              </div>

              <div>
                <strong style={{ fontSize: 25 }}>
                  {assessed.length}
                </strong>
                <p>Assessed</p>
              </div>

              <div>
                <strong style={{
                  fontSize: 25,
                  color: riskColor('HIGH'),
                }}>
                  {counts.HIGH + counts.CRITICAL}
                </strong>
                <p>High / critical</p>
              </div>
            </div>

            <div style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 14,
              marginTop: 12,
            }}>
              {Object.entries(counts).map(([level, count]) => (
                <strong key={level} style={{
                  color: riskColor(level),
                  fontSize: 13,
                }}>
                  {level}: {count}
                </strong>
              ))}
            </div>
          </Card>

          {highest && (
            <Card title="Highest-risk checkpoint" icon={AlertTriangle}>
              <strong style={{
                fontSize: 30,
                color: riskColor(highest.risk.level),
              }}>
                {highest.risk.score}/100
              </strong>

              <p>
                {highest.placeName || `Checkpoint ${highest.id + 1}`}
                {' · '}
                {highest.distanceKm} km from route start
              </p>

              <p>
                {highest.risk.message}
              </p>
            </Card>
          )}

          <Card title="All route checkpoints" icon={MapPin}>
            <div style={{ display: 'grid', gap: 12 }}>
              {routeCheckpoints.map((checkpoint, index) => (
                <CheckpointRow
                  key={checkpoint.id ?? index}
                  checkpoint={checkpoint}
                  index={index}
                />
              ))}
            </div>
          </Card>

          <div className="disclaimer">
            <AlertTriangle size={18} />
            <p>
              Checkpoint weather is provider data sampled at route coordinates,
              not direct roadside measurements. FogGuard uses a prototype
              heuristic and cannot guarantee road safety. Check current local
              conditions and official warnings before travelling. Do not
              interact with the app while driving.
            </p>
          </div>
        </>
      )}
    </>
  )
}
