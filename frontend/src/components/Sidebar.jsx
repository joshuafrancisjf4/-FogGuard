
import {
  LayoutDashboard,
  Map as MapIcon,
  Route,
  Bot,
  Bell,
  CloudFog,
  Activity,
  CarFront,
} from 'lucide-react'

const items = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'map', label: 'Weather Map', icon: MapIcon },
  { id: 'simulator', label: 'Journey Simulator', icon: CarFront },
  { id: 'routes', label: 'Route Monitor', icon: Route },
  { id: 'assistant', label: 'AI Fog Insights', icon: Bot },
  { id: 'alerts', label: 'Alert Centre', icon: Bell },
]

export default function Sidebar({ page, onNavigate }) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-icon">
          <CloudFog size={22} />
        </div>

        <div>
          <div className="brand-name">FogGuard</div>
          <div className="brand-tag">Fog intelligence</div>
        </div>
      </div>

      <nav className="nav" aria-label="Main navigation">
        <div className="nav-title">MENU</div>

        {items.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            className={`nav-item ${page === id ? 'active' : ''}`}
            onClick={() => onNavigate(id)}
            aria-current={page === id ? 'page' : undefined}
          >
            <Icon size={18} />
            {label}
          </button>
        ))}
      </nav>

      <div className="side-card">
        <div className="side-card-head">
          <Activity size={15} /> Data source
        </div>

        <div className="side-card-body">
          Open-Meteo forecast data
        </div>

        <div className="side-card-foot">
          <span className="dot" />
          Live weather connected
        </div>
      </div>

      <div className="sidebar-footer">
        Winter Hacks 2026 • Built on AWS
      </div>
    </aside>
  )
}
