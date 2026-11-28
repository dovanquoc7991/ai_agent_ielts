import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { FilterPanel } from './FilterControls'
import { pickFilterFields, type FilterFields, type PackageFilters } from './filters'
import { useCountPreview } from './hooks'
import type { FilterOptions } from './options'

const RESET: FilterFields = {
  type: undefined,
  validityUnit: undefined,
  validityValue: undefined,
  unlimited: undefined,
  testsMin: undefined,
  testsMax: undefined,
  featured: false,
}

/**
 * Mobile bottom sheet. Edits a DRAFT; nothing is applied until "Show results".
 * Mount it only while open so the draft restarts from the URL each time.
 */
export function FilterSheet({
  filters,
  options,
  onApply,
  onClose,
}: {
  filters: PackageFilters
  options: FilterOptions
  onApply: (fields: FilterFields) => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState<FilterFields>(() => pickFilterFields(filters))
  const full: PackageFilters = { ...filters, ...draft, page: 1 }
  const count = useCountPreview(full, true)

  return (
    <Modal
      open
      onClose={onClose}
      title="Filters"
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={() => setDraft(RESET)}>
            Reset
          </Button>
          <Button onClick={() => onApply(draft)}>
            {count === undefined ? 'Show results' : `Show ${count} ${count === 1 ? 'result' : 'results'}`}
          </Button>
        </>
      }
    >
      <FilterPanel
        variant="sheet"
        filters={full}
        options={options}
        onChange={(partial) => setDraft((d) => ({ ...d, ...partial }))}
      />
    </Modal>
  )
}
