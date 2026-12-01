export default function StatusChip({ tone = 'neutral', children }) {
  return <span className={`chip chip-tone chip-tone-${tone}`}>{children}</span>;
}
