export default function MetricCard({ label, value, hint, tone }) {
  return (
    <div className={tone ? `card metric metric-${tone}` : 'card metric'}>
      <p className="metric-label">{label}</p>
      <p className="metric-value">{value}</p>
      {hint && <p className="muted metric-hint">{hint}</p>}
    </div>
  );
}
