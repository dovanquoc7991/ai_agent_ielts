import { Button } from '../../components/ui/Button'
import { useT } from '../../i18n/i18nContext'
import './vocabulary.css'

/** Previous / Next with the current page; hidden when there is one page. */
export function Pager({ page, pageCount, onChange }: { page: number; pageCount: number; onChange: (page: number) => void }) {
  const { t } = useT()
  if (pageCount <= 1) return null
  return (
    <nav aria-label={t('common.pagination')} className="vocab-pager">
      <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        {t('common.previous')}
      </Button>
      <span aria-live="polite">{t('common.pageOf', { page, count: pageCount })}</span>
      <Button variant="secondary" size="sm" disabled={page >= pageCount} onClick={() => onChange(page + 1)}>
        {t('common.next')}
      </Button>
    </nav>
  )
}
