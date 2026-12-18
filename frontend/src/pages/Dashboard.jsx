import { Search, Thermometer, Droplets, Eye, Wind, ShieldAlert, Bell } from 'lucide-react'
import Card from '../components/Card'
import StatCard from '../components/StatCard'

export default function Dashboard() {
  return (
    <>
      <header className="page-header">
        <div>
          <h1 className="page-title">Fog Intelligence Dashboard</h1>
          <p className="page-sub">Select a location to see live visibility and fog risk.</p>
        </div>
        <label className="search">
          <Search size={18} />
          <input type="text" placeholder="Search a city or place..." aria-label="Search location" />
        </label>
      </header>

      <div className="grid grid-stats">
        <StatCard label="Temperature" value={null} unit="°C" icon={Thermometer} />
        <StatCard label="Humidity" value={null} unit="%" icon={Droplets} />
        <StatCard label="Visibility" value={null} unit="m" icon={Eye} />
        <StatCard label="Wind speed" value={null} unit="km/h" icon={Wind} />
      </div>

      <div className="grid grid-main">
        <Card title="Fog risk" icon={ShieldAlert} dark>
          <div>
            <span className="risk-score">--</span>
            <span className="risk-badge">No data yet</span>
          </div>
          <p className="risk-note">
            The risk score and its explanation will appear here once a location is selected.
          </p>
        </Card>

        <Card title="Recent alerts" icon={Bell}>
          <p className="empty">No alerts yet. High-risk warnings will be listed here.</p>
        </Card>
      </div>
    </>
  )
}