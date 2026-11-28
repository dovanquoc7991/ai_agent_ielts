import { api } from './client'
import type { ApiPackage, PackageDetailResponse, PackageListParams, Paginated } from './types'

export function getPackages(params: PackageListParams = {}, signal?: AbortSignal) {
  return api.get<Paginated<ApiPackage>>('/api/v1/packages', { query: { ...params }, signal })
}

export function getPackage(slug: string, signal?: AbortSignal) {
  return api.get<PackageDetailResponse>(`/api/v1/packages/${encodeURIComponent(slug)}`, { signal })
}
