import { Ban, Check } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'

export function UserStatusChip({ status }: { status: string }) {
  const active = status === 'ACTIVE'
  return (
    <Badge tone={active ? 'success' : 'error'} size="md" icon={active ? <Check size={14} /> : <Ban size={14} />}>
      {active ? 'Active' : 'Suspended'}
    </Badge>
  )
}
