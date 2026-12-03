import { useQuery } from '@tanstack/react-query'
import { listAdminMedia, type AdminMedia, type MediaKind } from '../../api'
import { adminKeys } from '../admin/keys'

/** READY media of the given kinds (most recent 50, the server maximum), for the pickers in the editors. */
export function useMediaOptions(kinds: MediaKind[]) {
  const query = useQuery({
    queryKey: adminKeys.list('media', { picker: kinds.join(',') }),
    queryFn: ({ signal }) => listAdminMedia({ status: 'READY', per_page: 50 }, signal),
    staleTime: 15_000,
  })
  const items: AdminMedia[] = (query.data?.data ?? []).filter((m) => kinds.includes(m.kind))
  return { items, isPending: query.isPending, isError: query.isError }
}
