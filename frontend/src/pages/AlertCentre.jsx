
import { useCallback, useEffect, useState } from 'react'
import {
  Bell,
  AlertTriangle,
  Eye,
  CloudFog,
  MapPin,
  ShieldAlert,
  Check,
  RefreshCw,
} from 'lucide-react'

import Card from '../components/Card'
import { calculateFogRisk } from '../utils/fogRisk'
import {
  syncRouteAlerts,
  getAlerts,
  markAlertRead,
} from '../services/fogRiskApi'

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
        message: 'FogGuard cannot fully assess this checkpoint because visibility or risk information is unavailable.',
        icon: Eye,
        color: '#64748b',
        priority: 1,
        score: null,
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
        score,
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
        score,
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
        score,
      })
    }
  })

  return alerts.sort((a, b) => b.priority - a.priority)
}

function formatDate(value) {
  if (!value) return 'Time unavailable'

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return 'Time unavailable'

  return date.toLocaleString()
}

function severityColor(severity) {
  return {
    CRITICAL: '#ef4444',
    HIGH: '#f97316',
    MODERATE: '#eab308',
    WARNING: '#64748b',
  }[severity] || '#64748b'
}

export default function AlertCentre({ route, routeCheckpoints = [] }) {
  const hasRoute = Boolean(route?.from && route?.to)
  const origin = route?.from?.name || ''
  const destination = route?.to?.name || ''

  const alerts = buildAlerts(routeCheckpoints)

  const [savedAlerts, setSavedAlerts] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')

  const criticalCount = alerts.filter(
    (alert) => alert.severity === 'CRITICAL'
  ).length

  const highCount = alerts.filter(
    (alert) => alert.severity === 'HIGH'
  ).length

  const moderateCount = alerts.filter(
    (alert) => alert.severity === 'MODERATE'
  ).length

  const warningCount = alerts.filter(
    (alert) => alert.severity === 'WARNING'
  ).length

  const loadSavedAlerts = useCallback(async () => {
    const data = await getAlerts(50, false)

    setSavedAlerts(data.alerts || [])
    setUnreadCount(data.unread_count ?? 0)
  }, [])

  useEffect(() => {
    let cancelled = false

    async function updateAlerts() {
      setLoading(true)
      setError('')

      try {
        if (hasRoute && alerts.length > 0) {
          const payload = alerts.map((alert) => ({
            severity: alert.severity,
            title: alert.title,
            message: alert.message,
            checkpoint: alert.location,
            risk_score: alert.score,
            alert_type: 'route_checkpoint',
            travel_advisory: alert.message,
            metadata: {
              source: 'FogGuard route monitoring',
            },
          }))

          await syncRouteAlerts(origin, destination, payload)
        }

        const data = await getAlerts(50, false)

        if (!cancelled) {
          setSavedAlerts(data.alerts || [])
          setUnreadCount(data.unread_count ?? 0)
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message || 'Could not load saved notifications.')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    updateAlerts()

    return () => {
      cancelled = true
    }
  }, [hasRoute, origin, destination, routeCheckpoints])

  async function handleRefresh() {
    setRefreshing(true)
    setError('')

    try {
      await loadSavedAlerts()
    } catch (err) {
      setError(err.message || 'Could not refresh notifications.')
    } finally {
      setRefreshing(false)
    }
  }

  async function handleMarkRead(alertId) {
    try {
      await markAlertRead(alertId)
      await loadSavedAlerts()
    } catch (err) {
      setError(err.message || 'Could not update notification.')
    }
  }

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

      {hasRoute ? (
        <>
          <Card title="Monitoring route" icon={MapPin}>
            <strong>{origin} → {destination}</strong>
            <p>Monitoring {routeCheckpoints.length} route checkpoints.</p>
          </Card>

          <Card title="Alert summary" icon={Bell}>
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))',
              gap: 14,
            }}>
              {[
                ['Critical', criticalCount, '#ef4444'],
                ['High', highCount, '#f97316'],
                ['Moderate', moderateCount, '#eab308'],
                ['Data warnings', warningCount, '#64748b'],
              ].map(([label, count, color]) => (
                <div key={label}>
                  <strong style={{ fontSize: 26, color }}>{count}</strong>
                  <p>{label}</p>
                </div>
              ))}
            </div>
          </Card>

          <Card title="Route alerts" icon={AlertTriangle}>
            {routeCheckpoints.length === 0 ? (
              <p>Waiting for checkpoint weather data. Open Weather Map and allow route analysis to finish.</p>
            ) : alerts.length === 0 ? (
              <p>No checkpoint currently meets FogGuard's prototype alert thresholds. This does not guarantee safe road conditions.</p>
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
                        <strong style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Icon size={19} color={alert.color} />
                          {alert.title}
                        </strong>
                        <strong style={{ color: alert.color, fontSize: 12 }}>
                          {alert.severity}
                        </strong>
                      </div>
                      <strong style={{ fontSize: 13 }}>{alert.location}</strong>
                      <p style={{ margin: 0, lineHeight: 1.5, fontSize: 13 }}>
                        {alert.message}
                      </p>
                    </div>
                  )
                })}
              </div>
            )}
          </Card>
        </>
      ) : (
        <Card title="No route selected" icon={MapPin}>
          <p>Select a FROM and TO location in Weather Map to generate checkpoint alerts.</p>
        </Card>
      )}

      <Card title="Saved notification history" icon={Bell}>
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          marginBottom: 16,
        }}>
          <div>
            <strong>{unreadCount} unread notifications</strong>
            <p style={{ margin: '5px 0 0', fontSize: 13 }}>
              Notifications stored in the FogGuard database.
            </p>
          </div>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing || loading}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              padding: '9px 13px',
              borderRadius: 9,
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={15} />
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>

        {error && (
          <p style={{ color: '#ef4444', fontSize: 13 }}>{error}</p>
        )}

        {loading ? (
          <p>Loading saved notifications...</p>
        ) : savedAlerts.length === 0 ? (
          <p>No saved notifications yet. Route alerts will appear here when generated.</p>
        ) : (
          <div style={{ display: 'grid', gap: 12 }}>
            {savedAlerts.map((alert) => {
              const color = severityColor(alert.severity)
              const isRead = Boolean(alert.is_read)

              return (
                <div
                  key={alert.id}
                  style={{
                    border: `1px solid ${color}55`,
                    borderLeft: `5px solid ${color}`,
                    borderRadius: 12,
                    padding: 14,
                    display: 'grid',
                    gap: 9,
                    opacity: isRead ? 0.75 : 1,
                  }}
                >
                  <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 8,
                  }}>
                    <strong>{alert.title}</strong>
                    <strong style={{ color, fontSize: 12 }}>
                      {alert.severity}
                    </strong>
                  </div>

                  <strong style={{ fontSize: 13 }}>
                    {alert.checkpoint}
                  </strong>

                  <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>
                    {alert.message}
                  </p>

                  <small style={{ opacity: 0.7 }}>
                    {alert.origin} → {alert.destination}
                    {' · '}
                    {formatDate(alert.created_at)}
                  </small>

                  <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                    flexWrap: 'wrap',
                  }}>
                    <span style={{ fontSize: 12 }}>
                      {isRead ? 'Read' : 'Unread'}
                    </span>

                    {!isRead && (
                      <button
                        type="button"
                        onClick={() => handleMarkRead(alert.id)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '7px 11px',
                          borderRadius: 8,
                          cursor: 'pointer',
                        }}
                      >
                        <Check size={14} />
                        Mark as read
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Card>

      <div className="disclaimer">
        <AlertTriangle size={18} />
        <p>
          These are prototype advisories based on weather-provider data and
          FogGuard's heuristic risk engine. They are not official government
          alerts, emergency notifications, or a guarantee of road safety.
          Check official local warnings before travelling.
        </p>
      </div>
    </>
  )
}
