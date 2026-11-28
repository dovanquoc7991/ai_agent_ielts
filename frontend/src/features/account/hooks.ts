import { useQuery } from '@tanstack/react-query'
import {
  getAccountOrders,
  getAccountPackages,
  getAccountPayments,
  getOverview,
  queryKeys,
  type OrderStatusFilter,
} from '../../api'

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
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    // Live remaining tests: always re-read when the page is opened (e.g. after a payment).
    refetchOnMount: 'always',
  })
}

export const ORDER_STATUSES: OrderStatusFilter[] = ['PENDING', 'CONFIRMED', 'CANCELLED', 'REFUNDED']

export function parseOrderStatus(raw: string): OrderStatusFilter | undefined {
  const up = raw.toUpperCase()
  return ORDER_STATUSES.find((s) => s === up)
}

export function useAccountOrders(page: number, status?: OrderStatusFilter) {
  return useQuery({
    queryKey: queryKeys.account.orders(page, status ?? ''),
    queryFn: ({ signal }) => getAccountOrders({ page, per_page: PER_PAGE, status }, signal),
    staleTime: STALE,
    refetchOnWindowFocus: true,
    placeholderData: (prev) => prev,
  })
}

/** Orders waiting for payment (My packages hint). Failure is silent: the hint just stays hidden. */
export function usePendingOrders() {
  return useQuery({
    queryKey: ['account', 'orders', 'pending-hint'] as const,
    queryFn: ({ signal }) => getAccountOrders({ status: 'PENDING', per_page: 5 }, signal),
    staleTime: 30_000,
    refetchOnWindowFocus: true,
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
