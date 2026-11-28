import { useQuery } from '@tanstack/react-query'
import { getAccountOrders, getAccountPackages, getAccountPayments, getOverview, queryKeys } from '../../api'

const STALE = 60_000
const PER_PAGE = 15

export function useOverview() {
  return useQuery({
    queryKey: queryKeys.account.overview,
    queryFn: ({ signal }) => getOverview(signal).then((r) => r.data),
    staleTime: STALE,
    refetchOnWindowFocus: true,
  })
}

export function useAccountPackages(status: 'active' | 'expired') {
  return useQuery({
    queryKey: queryKeys.account.packages(status),
    queryFn: ({ signal }) => getAccountPackages(status, signal).then((r) => r.data),
    staleTime: STALE,
    refetchOnWindowFocus: true,
  })
}

export function useAccountOrders(page: number) {
  return useQuery({
    queryKey: queryKeys.account.orders(page),
    queryFn: ({ signal }) => getAccountOrders({ page, per_page: PER_PAGE }, signal),
    staleTime: STALE,
    refetchOnWindowFocus: true,
    placeholderData: (prev) => prev,
  })
}

export function useAccountPayments(page: number) {
  return useQuery({
    queryKey: queryKeys.account.payments(page),
    queryFn: ({ signal }) => getAccountPayments({ page, per_page: PER_PAGE }, signal),
    staleTime: STALE,
    refetchOnWindowFocus: true,
    placeholderData: (prev) => prev,
  })
}
