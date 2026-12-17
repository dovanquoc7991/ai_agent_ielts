import { useState } from 'react'
import { Copy, MoreVertical, Pencil, Trash2 } from 'lucide-react'
import { Link } from 'react-router'
import { cloneVocabDeck, deleteVocabDeck, type VocabDeck, type VocabDeckParams } from '../../api'
import { useToast } from '../../components/ui'
import { Button } from '../../components/ui/Button'
import { Menu, MenuItem } from '../../components/ui/Menu'
import { ConfirmDialog } from '../../components/ui/Modal'
import { useT } from '../../i18n/i18nContext'
import { DeckFormModal } from '../vocabulary/DeckFormModal'
import { useVocabMutation } from '../vocabulary/hooks'
import { PracticeDeckCover } from './PracticeDeckCover'
import { SortMenu } from './SortMenu'

export type DeckSort = NonNullable<VocabDeckParams['sort']>

/** Sort drop-down of the learner's decks, shared by the tab and the full list. */
export function DeckSortMenu({ value, onChange }: { value: DeckSort; onChange: (sort: DeckSort) => void }) {
  const { t } = useT()
  const options = (['newest', 'alpha', 'words'] as const).map((key) => ({ key, label: t(`vocabReview.decks.sort.${key}`) }))
  return <SortMenu label={t('vocabReview.decks.sortLabel', { sort: t(`vocabReview.decks.sort.${value}`) })} options={options} value={value} onChange={onChange} />
}

/** One of the learner's decks with its menu: a cover tile in a grid, or a horizontal row. */
export function DeckItem({ deck, layout }: { deck: VocabDeck; layout: 'grid' | 'row' }) {
  const { t } = useT()
  const toast = useToast()
  const [deleting, setDeleting] = useState(false)
  const [editing, setEditing] = useState(false)
  const clone = useVocabMutation(() => cloneVocabDeck(deck.id, t('vocabReview.deck.copyTitle', { title: deck.title }).slice(0, 120)))
  const remove = useVocabMutation(() => deleteVocabDeck(deck.id))
  const meta = [t('vocabulary.decks.wordCount', { count: deck.word_count }), deck.level].filter(Boolean).join(' · ')
  const row = layout === 'row'
  const mine = deck.kind === 'PERSONAL'
  const onClone = () =>
    clone.mutate(undefined, {
      onSuccess: () => toast.success(t('vocabReview.deck.cloned')),
      onError: () => toast.error(t('vocabReview.deck.failed')),
    })
  return (
    <li className={row ? 'vr-deck-row' : 'vr-deck-item'}>
      <Link to={`/dashboard/practice/vocabulary/decks/${encodeURIComponent(deck.id)}`} className={row ? 'vr-deck-row__link' : deck.cover_url ? 'vr-deck' : 'vr-deck vr-deck--plain'}>
        <PracticeDeckCover url={deck.cover_url} />
        <span className={row ? 'vr-deck-row__text' : 'vr-deck__text'}>
          <span className={row ? 'vr-deck-row__title' : 'vr-deck__title'}>{deck.title}</span>
          <span className={row ? 'vr-deck-row__meta' : 'vr-deck__meta'}>{meta}</span>
        </span>
      </Link>
      <Menu
        placement="bottom-end"
        trigger={
          <Button variant="ghost" size="sm" iconOnly className="vr-deck__menu" aria-label={t('vocabReview.deck.menu', { title: deck.title })}>
            <MoreVertical size={18} aria-hidden="true" />
          </Button>
        }
      >
        <MenuItem icon={<Copy size={16} />} onSelect={onClone}>
          {t('vocabReview.deck.clone')}
        </MenuItem>
        {mine && (
          <MenuItem icon={<Pencil size={16} />} onSelect={() => setEditing(true)}>
            {t('vocabulary.deck.rename')}
          </MenuItem>
        )}
        {mine && (
          <MenuItem icon={<Trash2 size={16} />} destructive onSelect={() => setDeleting(true)}>
            {t('vocabulary.deck.delete')}
          </MenuItem>
        )}
      </Menu>
      {mine && <DeckFormModal deck={deck} restoreFocus={false} open={editing} onClose={() => setEditing(false)} />}
      {mine && (
        <ConfirmDialog
          open={deleting}
          title={t('vocabulary.deck.deleteTitle')}
          description={t('vocabulary.deck.deleteText', { title: deck.title })}
          confirmLabel={t('vocabulary.deck.delete')}
          destructive
          restoreFocus={false}
          loading={remove.isPending}
          onCancel={() => setDeleting(false)}
          onConfirm={() =>
            remove.mutate(undefined, {
              onSuccess: () => {
                setDeleting(false)
                toast.success(t('vocabulary.deck.deleted'))
              },
              onError: () => {
                setDeleting(false)
                toast.error(t('vocabReview.deck.failed'))
              },
            })
          }
        />
      )}
    </li>
  )
}
