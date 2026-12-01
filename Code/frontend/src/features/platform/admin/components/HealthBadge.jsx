import { HEALTH_LABELS, HEALTH_TONES } from '../constants.js';
import StatusChip from './StatusChip.jsx';

export default function HealthBadge({ status }) {
  if (!status) return <StatusChip>Unknown</StatusChip>;
  return (
    <StatusChip tone={HEALTH_TONES[status] ?? 'neutral'}>{HEALTH_LABELS[status] ?? status}</StatusChip>
  );
}
