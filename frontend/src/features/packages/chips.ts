import type { PackageFilters } from './filters'

export type ChipKey = 'type' | 'validity' | 'tests' | 'featured'

export function removalPatch(key: ChipKey): Partial<PackageFilters> {
  switch (key) {
    case 'type':
      return { type: undefined }
    case 'validity':
      return { validityUnit: undefined, validityValue: undefined }
    case 'tests':
      return { unlimited: undefined, testsMin: undefined, testsMax: undefined }
    case 'featured':
      return { featured: false }
  }
}
