import { useId, useRef } from 'react'
import { Button } from '../../components/ui/Button'
import { TinyEditor, type TinyEditorInstance } from '../../components/ui/TinyEditor'
import { useT } from '../../i18n/i18nContext'
import type { MessageKey } from '../../i18n/types'
import { TemplatePreview } from './SafeHtml'
import { SNIPPETS, insertAt, nextMarker, type SnippetKey } from './templateTools'

interface Props {
  id: string
  value: string
  onChange: (value: string) => void
  /** Number of questions in the group (the largest usable `[[n]]`). */
  questionCount: number
  error?: string
}

const SNIPPET_KEYS = [
  { key: 'list', label: 'bank.editor.insertList' },
  { key: 'heading', label: 'bank.editor.insertHeading' },
  { key: 'definition', label: 'bank.editor.insertDefinition' },
  { key: 'table', label: 'bank.editor.insertTable' },
] as const satisfies readonly { key: SnippetKey; label: MessageKey }[]

/**
 * The "text with gaps" field of a completion group: the textarea, a row of buttons that insert markup snippets
 * and the next unused gap marker at the cursor, and a read-only live preview rendered through the same whitelist
 * the student sees (markers as dashed numbered boxes).
 */
export function TemplateField({ id, value, onChange, questionCount, error }: Props) {
  const { t } = useT()
  const editor = useRef<TinyEditorInstance | null>(null)
  const field = useRef<HTMLTextAreaElement | null>(null)
  const previewId = useId()
  const next = nextMarker(value, questionCount)

  const insert = (text: string) => {
    if (editor.current) {
      editor.current.insertContent(text)
      onChange(editor.current.getContent())
      return
    }
    const start = field.current?.selectionStart ?? value.length
    const end = field.current?.selectionEnd ?? start
    const done = insertAt(value, start, end, text)
    onChange(done.value)
    queueMicrotask(() => {
      field.current?.focus()
      field.current?.setSelectionRange(done.caret, done.caret)
    })
  }

  return (
    <div className="stack">
      <TinyEditor
        id={id}
        label={t('bank.editor.template')}
        hint={t('bank.editor.templateHint')}
        value={value}
        error={error}
        onChange={onChange}
        editorRef={editor}
        textareaRef={field}
      />
      <div className="ex-tools" role="group" aria-label={t('bank.editor.insertLabel')}>
        <span className="ex-tools__label" aria-hidden="true">
          {t('bank.editor.insertLabel')}
        </span>
        {SNIPPET_KEYS.map(({ key, label }) => (
          <Button key={key} variant="secondary" size="sm" onClick={() => insert(SNIPPETS[key])}>
            {t(label)}
          </Button>
        ))}
        <Button variant="secondary" size="sm" disabled={next === null} onClick={() => next !== null && insert(`[[${next}]]`)}>
          {next === null ? t('bank.editor.insertGapNone') : t('bank.editor.insertGap', { n: next })}
        </Button>
      </div>
      {value.trim() !== '' && (
        <section className="ex-tplpreview" aria-labelledby={previewId}>
          <h3 id={previewId}>{t('bank.editor.templatePreview')}</h3>
          <div lang="en">
            <TemplatePreview template={value} />
          </div>
        </section>
      )}
    </div>
  )
}
