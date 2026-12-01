import { formatNumber } from '../../../../shared/utils/format.js';

export default function BarList({ items, formatValue = formatNumber, emptyText = 'No data yet.' }) {
  const max = Math.max(0, ...items.map((item) => item.value));
  if (items.length === 0 || max === 0) return <p className="muted">{emptyText}</p>;

  return (
    <ul className="bar-list">
      {items.map((item) => (
        <li key={item.key ?? item.label}>
          <span className="bar-label">{item.label}</span>
          <span className="bar-track" aria-hidden="true">
            <span className="bar-fill" style={{ width: `${(item.value / max) * 100}%` }} />
          </span>
          <span className="bar-value">{formatValue(item.value)}</span>
        </li>
      ))}
    </ul>
  );
}
