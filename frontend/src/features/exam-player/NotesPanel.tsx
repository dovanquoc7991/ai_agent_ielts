import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { cx } from '../../components/ui/cx'
import { useT } from '../../i18n/i18nContext'
import type { Annotation } from './logic/annotations'
import type { PartView } from './logic/content'
import { useAnnotationsContext, type Annotations } from './useAnnotations'

function NoteCard({ ann, partKey, position, note, readOnly }: { ann: Annotations; partKey: string; position: number; note: Annotation; readOnly: boolean }) {
  const { t } = useT()
  const [confirming, setConfirming] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)
  const card = useRef<HTMLLIElement>(null)
  const active = ann.active === note.id
  const { focusNote, clearFocus } = ann

  // Two lines by default; grows with the text (the field is not user-resizable).
  useLayoutEffect(() => {
    const el = field.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [note.text])

  useEffect(() => {
    if (focusNote !== note.id) return
    field.current?.focus()
    clearFocus()
  }, [focusNote, note.id, clearFocus])
  useEffect(() => {
    if (active) card.current?.scrollIntoView?.({ block: 'nearest' })
  }, [active])

  const short = note.quote.length > 60 ? `${note.quote.slice(0, 60)}…` : note.quote
  return (
    <li ref={card} className={cx('xp-note', active && 'xp-note--active')} onFocusCapture={() => ann.setActive(note.id)} onClick={() => ann.setActive(note.id)}>
      <p className="xp-note__head">
        <strong>{t('exam.annotations.partN', { n: position })}</strong> <em lang="en">{note.quote}</em>
      </p>
      <label className="visually-hidden" htmlFor={`xp-note-${note.id}`}>
        {t('exam.annotations.noteFor', { text: short })}
      </label>
      <textarea
        ref={field}
        id={`xp-note-${note.id}`}
        className="xp-note__field"
        rows={2}
        maxLength={2000}
        readOnly={readOnly}
        placeholder={t('exam.annotations.placeholder')}
        value={note.text}
        onChange={(e) => ann.setNoteText(partKey, note.id, e.target.value)}
      />
      {!readOnly &&
        (confirming ? (
          <div
            role="group"
            aria-labelledby={`xp-note-ask-${note.id}`}
            className="xp-note__confirm"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation()
                setConfirming(false)
              }
            }}
          >
            <p id={`xp-note-ask-${note.id}`}>{t('exam.annotations.confirmText', { n: position })}</p>
            <div className="xp-note__actions">
              <button type="button" className="xp-note__btn" autoFocus onClick={() => setConfirming(false)}>
                {t('exam.annotations.cancel')}
              </button>
              <button type="button" className="xp-note__btn xp-note__btn--danger" onClick={() => ann.removeNote(partKey, note.id)}>
                {t('exam.annotations.confirmDelete')}
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="xp-note__link" onClick={() => setConfirming(true)}>
            {t('exam.annotations.delete')}
          </button>
        ))}
    </li>
  )
}

/** The Notes side panel: every note of the attempt, grouped by part, in passage order; the focused one is blue. */
export function NotesPanel({ parts, readOnly }: { parts: PartView[]; readOnly: boolean }) {
  const { t } = useT()
  const ann = useAnnotationsContext()
  const close = ann?.setPanelOpen
  if (!ann || !ann.panelOpen) return null
  // Per part: notes of the passage, then notes of the question column (their own area key).
  const groups = parts
    .flatMap((p) => [p.key, `${p.key}:questions`].map((key) => ({ key, part: p, notes: (ann.parts[key] ?? []).filter((a) => a.kind === 'note').sort((a, b) => a.start - b.start) })))
    .filter((g) => g.notes.length > 0)
  return (
    <aside
      id="xp-notes"
      className="xp-notes"
      aria-labelledby="xp-notes-title"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          close?.(false)
          document.getElementById('xp-notes-toggle')?.focus()
        }
      }}
    >
      <h2 id="xp-notes-title" className="visually-hidden">
        {t('exam.annotations.title')}
      </h2>
      <div className={cx('xp-notes__body', groups.length === 0 && 'xp-notes__body--empty')}>
        {groups.length === 0 ? (
          <div className="xp-notes__empty">
            <p className="xp-notes__emptytitle">{t('exam.annotations.empty')}</p>
            <p className="xp-notes__emptyhint">{t('exam.annotations.emptyHint')}</p>
          </div>
        ) : (
          groups.map((g) => (
            <ol key={g.key} className="xp-notes__list" aria-label={t('exam.annotations.partN', { n: g.part.position })}>
              {g.notes.map((n) => (
                <NoteCard key={n.id} ann={ann} partKey={g.key} position={g.part.position} note={n} readOnly={readOnly} />
              ))}
            </ol>
          ))
        )}
      </div>
      <p className="visually-hidden">{t('exam.annotations.shortcuts')}</p>
    </aside>
  )
}
