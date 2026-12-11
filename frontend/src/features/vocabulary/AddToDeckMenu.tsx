import { useState } from 'react'
import { FolderPlus } from 'lucide-react'
import { addDeckWord, removeDeckWord, type VocabDeck } from '../../api'
import { Button } from '../../components/ui/Button'
import { Menu, MenuItem, MenuSeparator } from '../../components/ui/Menu'
import { useToast } from '../../components/ui'
import { useT } from '../../i18n/i18nContext'
import { DeckFormModal } from './DeckFormModal'
import { useVocabDecks, useVocabMutation } from './hooks'

/** The menu closes on select, which unmounts the items: the write and its toasts live in the parent. */
function DeckItems({ wordRef, onToggle }: { wordRef: string; onToggle: (deck: VocabDeck) => void }) {
  const { t } = useT()
  const decks = useVocabDecks({ scope: 'mine', sort: 'newest', word: wordRef, per_page: 50 })
  if (decks.isPending) return <MenuItem disabled>{t('vocabulary.decks.add.loading')}</MenuItem>
  if (decks.isError) return <MenuItem disabled>{t('vocabulary.decks.add.loadFailed')}</MenuItem>
  return (
    <>
      {decks.data.data.map((d) => (
        <MenuItem key={d.id} checked={Boolean(d.has_word)} onSelect={() => onToggle(d)}>
          {d.title}
        </MenuItem>
      ))}
      {decks.data.data.length > 0 && <MenuSeparator />}
    </>
  )
}

/** "Add to deck" menu of one word: tick the personal decks that hold it, or start a new deck with it. */
export function AddToDeckMenu({ wordRef, term, iconOnly }: { wordRef: string; term: string; iconOnly?: boolean }) {
  const { t } = useT()
  const toast = useToast()
  const [creating, setCreating] = useState(false)
  const toggle = useVocabMutation((d: VocabDeck) => (d.has_word ? removeDeckWord(d.id, wordRef) : addDeckWord(d.id, wordRef)))
  const onToggle = (d: VocabDeck) =>
    toggle.mutate(d, {
      onSuccess: () => toast.success(t(d.has_word ? 'vocabulary.decks.add.removed' : 'vocabulary.decks.add.added', { word: term, deck: d.title })),
      onError: () => toast.error(t('vocabulary.decks.add.failed')),
    })
  return (
    <>
      <Menu
        trigger={
          iconOnly ? (
            <Button variant="ghost" size="sm" iconOnly disabled={!wordRef} aria-label={`${t('vocabulary.decks.add.button')}: ${term}`}>
              <FolderPlus size={20} aria-hidden="true" />
            </Button>
          ) : (
            <Button variant="secondary" size="sm" disabled={!wordRef} leftIcon={<FolderPlus size={16} aria-hidden="true" />}>
              {t('vocabulary.decks.add.button')}
              {' '}<span className="visually-hidden">{term}</span>
            </Button>
          )
        }
      >
        <DeckItems wordRef={wordRef} onToggle={onToggle} />
        <MenuItem onSelect={() => setCreating(true)}>{t('vocabulary.decks.add.new')}</MenuItem>
      </Menu>
      <DeckFormModal open={creating} onClose={() => setCreating(false)} withWord={{ ref: wordRef, term }} />
    </>
  )
}
