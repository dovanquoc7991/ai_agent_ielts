import { Pencil } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { cx } from '../../components/ui/cx'
import { useT } from '../../i18n/i18nContext'
import { GoalsDialog } from './GoalsDialog'
import { useStudyGoals } from './useStudyGoals'

/** Small icon button for a goal card's header that opens the "Set your goals" dialog. */
export function EditGoalsButton({ className }: { className?: string }) {
  const { t } = useT()
  const { editing, openEditor, closeEditor } = useStudyGoals()
  return (
    <>
      <Button variant="ghost" size="sm" iconOnly aria-label={t('goals.edit')} title={t('goals.edit')} className={cx('goals-edit', className)} onClick={openEditor}>
        <Pencil size={16} aria-hidden="true" />
      </Button>
      {editing && <GoalsDialog onClose={closeEditor} />}
    </>
  )
}
