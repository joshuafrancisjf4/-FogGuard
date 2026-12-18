import {
  LayoutDashboard,
  Map as MapIcon,
  Route,
  Bot,
  Bell,
  CloudFog,
} from 'lucide-react'

const items = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'map', label: 'Weather Map', icon: MapIcon },
  { id: 'routes', label: 'Route Monitor', icon: Route },
  { id: 'assistant', label: 'AI Assistant', icon: Bot },
  { id: 'alerts', label: 'Alert Centre', icon: Bell },
]

export default function Sidebar({ page, onNavigate }) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-icon"><CloudFog size={22} /></div>
        <div>
          <div className="brand-name">FogGuard</div>
          <div className="brand-tag">See the risk before the road disappears</div>
        </div>
      </div>

      <nav className="nav" aria-label="Main navigation">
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

      <div className="sidebar-footer">Winter Hacks 2026 • Built on AWS</div>
    </aside>
  )
}