import {
  Search, Thermometer, Droplets, Eye, Wind, MapPin, Clock,
  Bell, CloudFog, Info, ChevronRight,
} from 'lucide-react'
import Card from '../components/Card'
import StatCard from '../components/StatCard'
import RiskGauge from '../components/RiskGauge'
import { RISK_META, levelFromScore, levelFromVisibility } from '../utils/risk'

// TEMPORARY preview data. Replaced with live Open-Meteo data in Stage 3.
const PREVIEW = {
  location: 'Preview location',
  summary: 'Foggy',
  temperature: 11,
  humidity: 94,
  visibility: 650,
  wind: 6,
  score: 68,
  updated: 'Preview mode',
  hourly: [1800, 1400, 1000, 750, 650, 600, 800, 1200, 1900, 2600, 3400, 4200],
  hours: ['6a', '7a', '8a', '9a', '10a', '11a', '12p', '1p', '2p', '3p', '4p', '5p'],
  factors: [
    { name: 'Visibility', weight: 'Highest', value: 85 },
    { name: 'Humidity', weight: 'High', value: 78 },
    { name: 'Dew point gap', weight: 'Medium', value: 62 },
    { name: 'Wind speed', weight: 'Low', value: 40 },
  ],
}

export default function Dashboard() {
  const d = PREVIEW
  const level = levelFromScore(d.score)
  const meta = RISK_META[level]

  return (
    <>
      <header className="topbar">
        <div>
          <h1 className="page-title">Fog Intelligence Dashboard</h1>
          <p className="page-sub">Know the visibility risk before you travel.</p>
        </div>
        <label className="search">
          <Search size={18} />
          <input type="text" placeholder="Search a city or place..." aria-label="Search location" />
        </label>
      </header>

      <section className="hero">
        <div className="hero-left">
          <div className="chip"><MapPin size={14} /> {d.location}</div>
          <div className="hero-temp">{d.temperature}°<span>C</span></div>
          <div className="hero-summary"><CloudFog size={20} /> {d.summary}</div>
          <div className="hero-meta"><Clock size={14} /> Last updated: {d.updated}</div>
          <div className="hero-risk" style={{ background: meta.soft, color: meta.color }}>
            <span className="pulse" style={{ background: meta.color }} />
            {meta.label} fog risk
          </div>
        </div>
        <div className="hero-right">
          <RiskGauge score={d.score} />
          <p className="hero-note">Score combines visibility, humidity, dew point and wind.</p>
        </div>
      </section>

      <div className="grid grid-stats">
        <StatCard label="Temperature" value={d.temperature} unit="°C" icon={Thermometer} tint="#f97316" hint="Air temperature" />
        <StatCard label="Humidity" value={d.humidity} unit="%" icon={Droplets} tint="#3b82f6" hint="Relative humidity" />
        <StatCard label="Visibility" value={d.visibility} unit="m" icon={Eye} tint="#14b8a6" hint="Provider-reported" />
        <StatCard label="Wind speed" value={d.wind} unit="km/h" icon={Wind} tint="#8b5cf6" hint="At 10 m height" />
      </div>

      <div className="grid grid-main">
        <Card title="Visibility forecast (next 12 hours)" icon={Eye}>
          <div className="bars" role="img" aria-label="Hourly visibility forecast chart">
            {d.hourly.map((v, i) => {
              const c = RISK_META[levelFromVisibility(v)].color
              const h = Math.max(8, Math.min(100, (v / 4500) * 100))
              return (
                <div className="bar-col" key={i} title={`${d.hours[i]}: ${v} m`}>
                  <div className="bar-track">
                    <div className="bar" style={{ height: `${h}%`, background: c }} />
                  </div>
                  <span className="bar-x">{d.hours[i]}</span>
                </div>
              )
            })}
          </div>
          <div className="legend">
            {['LOW', 'MODERATE', 'HIGH', 'CRITICAL'].map((k) => (
              <span key={k}><i style={{ background: RISK_META[k].color }} />{RISK_META[k].label}</span>
            ))}
          </div>
        </Card>

        <Card title="Why this score?" icon={Info} dark>
          <div className="factors">
            {d.factors.map((f) => (
              <div className="factor" key={f.name}>
                <div className="factor-row"><span>{f.name}</span><small>{f.weight} weight</small></div>
                <div className="factor-track"><div className="factor-fill" style={{ width: `${f.value}%` }} /></div>
              </div>
            ))}
          </div>
          <p className="risk-note">Explainable, rule-based scoring. Visibility has the biggest influence.</p>
        </Card>
      </div>

      <div className="grid grid-bottom">
        <Card title="Recent alerts" icon={Bell}>
          <div className="alert-item">
            <span className="alert-dot" style={{ background: RISK_META.HIGH.color }} />
            <div>
              <strong>Dense fog potential</strong>
              <p>Alerts appear here when risk rises. (Preview)</p>
            </div>
            <ChevronRight size={16} />
          </div>
        </Card>
        <div className="disclaimer">
          <Info size={18} />
          <p>
            FogGuard shows weather-provider data and estimated fog potential. It is not a direct
            road measurement and cannot guarantee that a road is safe.
          </p>
        </div>
      </div>
    </>
  )
}