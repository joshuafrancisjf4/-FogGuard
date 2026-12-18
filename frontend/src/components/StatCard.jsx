export default function StatCard({ label, value, unit, icon: Icon, tint = '#14b8a6', hint }) {
  return (
    <div className="card stat">
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        {Icon && (
          <span className="stat-icon" style={{ background: `${tint}1f`, color: tint }}>
            <Icon size={18} />
          </span>
        )}
      </div>
      <div className="stat-value">
        {value ?? '--'}
        {value != null && unit && <span className="stat-unit">{unit}</span>}
      </div>
      {hint && <div className="stat-hint">{hint}</div>}
    </div>
  )
}