import { RISK_META, levelFromScore } from '../utils/risk'

export default function RiskGauge({ score }) {
  const level = levelFromScore(score)
  const { color } = RISK_META[level]
  const arc = Math.PI * 80 // half-circle length for radius 80
  const filled = score == null ? 0 : (Math.min(score, 100) / 100) * arc

  return (
    <div className="gauge" role="img" aria-label={`Fog risk score ${score ?? 'unavailable'} out of 100`}>
      <svg viewBox="0 0 200 120">
        <path d="M 20 100 A 80 80 0 0 1 180 100" fill="none"
          stroke="rgba(255,255,255,0.12)" strokeWidth="14" strokeLinecap="round" />
        <path d="M 20 100 A 80 80 0 0 1 180 100" fill="none"
          stroke={color} strokeWidth="14" strokeLinecap="round"
          strokeDasharray={`${filled} ${arc}`}
          style={{ transition: 'stroke-dasharray 0.8s ease', filter: `drop-shadow(0 0 6px ${color})` }} />
      </svg>
      <div className="gauge-center">
        <div className="gauge-score">{score ?? '--'}</div>
        <div className="gauge-label" style={{ color }}>{RISK_META[level].label} risk</div>
      </div>
    </div>
  )
}