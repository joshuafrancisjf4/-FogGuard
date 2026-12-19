
import {
  Bell,
  AlertTriangle,
  Eye,
  CloudFog,
  MapPin,
  ShieldAlert,
} from 'lucide-react'

import Card from '../components/Card'
import { calculateFogRisk } from '../utils/fogRisk'

function getRisk(checkpoint) {
  return (
    checkpoint.fogRisk ||
    checkpoint.risk ||
    (checkpoint.weather ? calculateFogRisk(checkpoint.weather) : null)
  )
}

function buildAlerts(checkpoints) {
  const alerts = []

  checkpoints.forEach((checkpoint, index) => {
    const weather = checkpoint.weather
    const risk = getRisk(checkpoint)
    const name = checkpoint.placeName || `Checkpoint ${index + 1}`
    const distance = checkpoint.distanceKm

    const location = `${name}${
      distance != null ? ` · ${distance} km from start` : ''
    }`

    if (!weather || weather.visibility == null || !Number.isFinite(risk?.score)) {
      alerts.push({
        id: `missing-${checkpoint.id ?? index}`,
        severity: 'WARNING',
        title: 'Weather data incomplete',
        location,
        message:
          'FogGuard cannot fully assess this checkpoint. Visibility or risk information is unavailable.',
        icon: Eye,
        color: '#64748b',
        priority: 1,
      })
      return
    }

    const visibility = weather.visibility
    const score = risk.score

    if (visibility <= 500 || score >= 75) {
      alerts.push({
        id: `critical-${checkpoint.id ?? index}`,
        severity: 'CRITICAL',
        title: 'Critical fog risk',
        location,
        message: `Risk score: ${score}/100. Reported visibility: ${Math.round(visibility)} metres. Strongly consider postponing and reassessing conditions.`,
        icon: ShieldAlert,
        color: '#ef4444',
        priority: 4,
      })
    } else if (visibility <= 1000 || score >= 50) {
      alerts.push({
        id: `high-${checkpoint.id ?? index}`,
        severity: 'HIGH',
        title: 'High fog risk',
        location,
        message: `Risk score: ${score}/100. Reported visibility: ${Math.round(visibility)} metres. Consider delaying and checking conditions again.`,
        icon: AlertTriangle,
        color: '#f97316',
        priority: 3,
      })
    } else if (visibility <= 2000 || score >= 25) {
      alerts.push({
        id: `moderate-${checkpoint.id ?? index}`,
        severity: 'MODERATE',
        title: 'Reduced visibility caution',
        location,
        message: `Risk score: ${score}/100. Reported visibility: ${Math.round(visibility)} metres. Monitor changing conditions along the route.`,
        icon: CloudFog,
        color: '#eab308',
        priority: 2,
      })
    }
  })

  return alerts.sort((a, b) => b.priority - a.priority)
}

export default function AlertCentre({ route, routeCheckpoints = [] }) {
  const hasRoute = Boolean(route?.from && route?.to)
  const alerts = buildAlerts(routeCheckpoints)

  const criticalCount = alerts.filter(
    (alert) => alert.severity === 'CRITICAL'
  ).length

  const highCount = alerts.filter(
    (alert) => alert.severity === 'HIGH'
  ).length

  const warningCount = alerts.filter(
    (alert) => alert.severity === 'WARNING'
  ).length

  return (
    <>
      <header className="topbar">
        <div>
          <h1 className="page-title">Alert Centre</h1>
          <p className="page-sub">
            Weather-based warnings and risk notifications for your selected route.
          </p>
        </div>
      </header>

      {!hasRoute ? (
        <Card title="No route selected" icon={Bell}>
          <p>
            Select a FROM and TO location in Weather Map to generate
            checkpoint alerts.
          </p>
        </Card>
      ) : (
        <>
          <Card title="Monitoring route" icon={MapPin}>
            <strong>
              {route.from.name} → {route.to.name}
            </strong>
            <p>
              Monitoring {routeCheckpoints.length} route checkpoints.
            </p>
          </Card>

          <Card title="Alert summary" icon={Bell}>
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))',
              gap: 14,
            }}>
              <div>
                <strong style={{ fontSize: 26, color: '#ef4444' }}>
                  {criticalCount}
                </strong>
                <p>Critical</p>
              </div>

              <div>
                <strong style={{ fontSize: 26, color: '#f97316' }}>
                  {highCount}
                </strong>
                <p>High</p>
              </div>

              <div>
                <strong style={{ fontSize: 26, color: '#eab308' }}>
                  {alerts.filter((a) => a.severity === 'MODERATE').length}
                </strong>
                <p>Moderate</p>
              </div>

              <div>
                <strong style={{ fontSize: 26, color: '#64748b' }}>
                  {warningCount}
                </strong>
                <p>Data warnings</p>
              </div>
            </div>
          </Card>

          <Card title="Route alerts" icon={AlertTriangle}>
            {routeCheckpoints.length === 0 ? (
              <p>
                Waiting for checkpoint weather data. Open Weather Map and
                allow the route analysis to finish.
              </p>
            ) : alerts.length === 0 ? (
              <div style={{
                textAlign: 'center',
                padding: 24,
              }}>
                <CloudFog size={34} />
                <h3>No risk alerts detected</h3>
                <p>
                  No checkpoint currently meets FogGuard's prototype alert
                  thresholds. This does not guarantee safe road conditions.
                </p>
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 12 }}>
                {alerts.map((alert) => {
                  const Icon = alert.icon

                  return (
                    <div
                      key={alert.id}
                      style={{
                        border: `1px solid ${alert.color}66`,
                        borderLeft: `5px solid ${alert.color}`,
                        borderRadius: 12,
                        padding: 14,
                        display: 'grid',
                        gap: 8,
                      }}
                    >
                      <div style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 8,
                      }}>
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                        }}>
                          <Icon size={19} color={alert.color} />
                          <strong>{alert.title}</strong>
                        </div>

                        <span style={{
                          color: alert.color,
                          fontSize: 12,
                          fontWeight: 700,
                        }}>
                          {alert.severity}
                        </span>
                      </div>

                      <strong style={{ fontSize: 13 }}>
                        {alert.location}
                      </strong>

                      <p style={{
                        margin: 0,
                        lineHeight: 1.5,
                        fontSize: 13,
                      }}>
                        {alert.message}
                      </p>
                    </div>
                  )
                })}
              </div>
            )}
          </Card>

          <div className="disclaimer">
            <AlertTriangle size={18} />
            <p>
              These are automatically generated prototype advisories based
              on weather-provider data and FogGuard's heuristic risk engine.
              They are not official government alerts, emergency notifications,
              or a guarantee of road safety. Check official local warnings
              before travelling.
            </p>
          </div>
        </>
      )}
    </>
  )
}
