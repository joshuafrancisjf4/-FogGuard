export const RISK_META = {
  LOW: { color: '#22c55e', soft: 'rgba(34,197,94,0.15)', label: 'Low' },
  MODERATE: { color: '#f59e0b', soft: 'rgba(245,158,11,0.15)', label: 'Moderate' },
  HIGH: { color: '#f97316', soft: 'rgba(249,115,22,0.15)', label: 'High' },
  CRITICAL: { color: '#ef4444', soft: 'rgba(239,68,68,0.15)', label: 'Critical' },
  NONE: { color: '#64748b', soft: 'rgba(100,116,139,0.15)', label: 'No data' },
}

// Temporary helper for the UI preview. The real engine comes in Stage 4.
export function levelFromScore(score) {
  if (score == null) return 'NONE'
  if (score < 25) return 'LOW'
  if (score < 50) return 'MODERATE'
  if (score < 75) return 'HIGH'
  return 'CRITICAL'
}

// Visibility thresholds from the project brief (metres)
export function levelFromVisibility(m) {
  if (m == null) return 'NONE'
  if (m > 2000) return 'LOW'
  if (m > 1000) return 'MODERATE'
  if (m > 500) return 'HIGH'
  return 'CRITICAL'
}