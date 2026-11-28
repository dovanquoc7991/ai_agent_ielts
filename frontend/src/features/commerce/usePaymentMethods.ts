import { useQuery } from '@tanstack/react-query'
import { getPaymentMethods, queryKeys, type PaymentMethod } from '../../api'

/**
 * Defense in depth (docs/design/commerce.md section 10): a production build drops any `is_test`
 * method unless VITE_ALLOW_TEST_PAYMENTS is "true". The server never lists it in production anyway.
 */
export function testPaymentsAllowed(): boolean {
  return !import.meta.env.PROD || import.meta.env.VITE_ALLOW_TEST_PAYMENTS === 'true'
}

export function filterMethods(list: PaymentMethod[]): PaymentMethod[] {
  return testPaymentsAllowed() ? list : list.filter((m) => !m.is_test)
}

/** Methods only ever come from the API (never hard-coded). */
export function usePaymentMethods() {
  return useQuery({
    queryKey: queryKeys.paymentMethods,
    queryFn: ({ signal }) => getPaymentMethods(signal).then((r) => filterMethods(r.data)),
    staleTime: 60_000,
  })
}
