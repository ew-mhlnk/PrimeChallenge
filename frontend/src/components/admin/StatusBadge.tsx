import { Badge } from '@/components/ui/badge';
import { STATUS_LABELS, Tournament } from './api';

export default function StatusBadge({ t }: { t: Pick<Tournament, 'status' | 'bracket_mode'> }) {
  if (t.bracket_mode === 'legacy') return <Badge variant="secondary">Google-таблица</Badge>;
  const s = t.status || 'PLANNED';
  const variant = s === 'ACTIVE' ? 'success' : s === 'CLOSED' ? 'warning' : s === 'COMPLETED' ? 'secondary' : 'outline';
  return <Badge variant={variant}>{STATUS_LABELS[s]}</Badge>;
}
