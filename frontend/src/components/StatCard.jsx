export default function StatCard({ label, value, unit, icon: Icon }) {
  return (
    <div className="card">
      <div className="stat-label">
        {Icon && <Icon size={16} />}
        {label}
      </div>
      <div className="stat-value">
        {value ?? '--'}
        {value != null && unit && <span className="stat-unit">{unit}</span>}
      </div>
    </div>
  )
}