import { useT } from '../../i18n/i18nContext'
import { SortMenu } from './SortMenu'

export type WordSort = 'recent' | 'alpha'

/** Sort drop-down of the learner's words, shared by the tab and the full list. */
export function WordSortMenu({ value, onChange }: { value: WordSort; onChange: (sort: WordSort) => void }) {
  const { t } = useT()
  const options = [
    { key: 'recent' as const, label: t('vocabReview.words.recent') },
    { key: 'alpha' as const, label: t('vocabReview.words.alpha') },
  ]
  return <SortMenu label={t('vocabReview.words.sortLabel', { sort: t(`vocabReview.words.${value}`) })} options={options} value={value} onChange={onChange} />
}
