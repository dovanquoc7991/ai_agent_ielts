import { useEffect, useRef, type MutableRefObject } from 'react'
import { FormField } from './fields'
import './tiny-editor.css'

export interface TinyEditorInstance {
  getContent: () => string
  setContent: (content: string) => void
  insertContent: (content: string) => void
  on?: (events: string, callback: () => void) => void
  mode: { set: (mode: 'design' | 'readonly') => void }
  remove: () => void
}

interface Props {
  id: string
  label: string
  hint?: string
  error?: string
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  editorRef?: MutableRefObject<TinyEditorInstance | null>
  textareaRef?: MutableRefObject<HTMLTextAreaElement | null>
  validElements?: string
  /** Keeps Word formatting: safe inline styles (alignment, indent, weight), strike, mark, headings 1-6, tables, gap chips. */
  rich?: boolean
}

/** The same safe subset the server sanitizer keeps; colours, fonts and sizes are not part of it. */
const RICH_ELEMENTS =
  '@[style],p,br,strong/b,em/i,u,s/strike,sup,sub,mark,span[class|data-gap],ul,ol,li,h1,h2,h3,h4,h5,h6,blockquote,hr,table,colgroup,col[span],thead,tbody,tr,th[colspan|rowspan],td[colspan|rowspan]'
const RICH_STYLES = { '*': 'text-align,text-indent,margin-left,font-weight,font-style,text-decoration' }
const RICH_TOOLBAR =
  'undo redo | blocks | bold italic underline strikethrough superscript subscript | bullist numlist | alignleft aligncenter alignright alignjustify | outdent indent | table | removeformat'
const GAP_STYLE =
  ' .ei-gap { display: inline-block; padding: 0 6px; border: 1px dashed #2563eb; border-radius: 4px; background: #dbeafe; color: #1e3a8a; font-weight: 600; font-size: 13px; }'

let loader: Promise<void> | null = null

function loadTinyMce(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve()
  if (window.tinymce) return Promise.resolve()
  if (loader) return loader
  loader = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-tinymce]')
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener('error', () => reject(new Error('TinyMCE failed to load')), { once: true })
      return
    }
    const script = document.createElement('script')
    script.src = '/tinymce/tinymce.min.js'
    script.async = true
    script.dataset.tinymce = 'true'
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('TinyMCE failed to load'))
    document.head.appendChild(script)
  })
  return loader
}

declare global {
  interface Window {
    tinymce?: {
      init: (options: Record<string, unknown>) => Promise<TinyEditorInstance[]>
      get: (id: string) => TinyEditorInstance | null
    }
  }
}

/** Self-hosted TinyMCE field. The API sanitizer remains authoritative on save. */
export function TinyEditor({
  id,
  label,
  hint,
  error,
  value,
  onChange,
  disabled = false,
  editorRef,
  textareaRef: externalTextareaRef,
  rich = false,
  validElements = 'p,br,strong/b,em/i,u,sup,sub,ul,ol,li,h3,h4,dl,dt,dd,table,thead,tbody,tr,th[colspan|rowspan],td[colspan|rowspan]',
}: Props) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const instanceRef = editorRef
  const valueRef = useRef(value)
  const onChangeRef = useRef(onChange)
  valueRef.current = value
  onChangeRef.current = onChange

  useEffect(() => {
    let disposed = false
    void loadTinyMce().then(() => {
      if (disposed || !window.tinymce || !textareaRef.current) return
      void window.tinymce.init({
        target: textareaRef.current,
        base_url: '/tinymce',
        suffix: '.min',
        license_key: 'gpl',
        menubar: false,
        height: 360,
        resize: true,
        plugins: 'advlist lists table autoresize',
        toolbar: rich
          ? RICH_TOOLBAR
          : 'undo redo | blocks | bold italic underline | bullist numlist | alignleft aligncenter alignright | table | removeformat',
        block_formats: rich
          ? 'Paragraph=p; Heading 1=h1; Heading 2=h2; Heading 3=h3; Heading 4=h4; Heading 5=h5; Heading 6=h6'
          : 'Paragraph=p; Heading 3=h3; Heading 4=h4',
        valid_elements: rich ? RICH_ELEMENTS : validElements,
        ...(rich ? { valid_styles: RICH_STYLES, invalid_elements: 'img,script,style,iframe' } : {}),
        forced_root_block: 'p',
        paste_as_text: false,
        content_style: 'body { font-family: Inter, Arial, sans-serif; font-size: 15px; line-height: 1.55; padding: 12px; } table { border-collapse: collapse; width: 100%; } th, td { border: 1px solid #b8bfd6; padding: 6px 8px; }' + GAP_STYLE,
        setup: (editor: TinyEditorInstance) => {
          editor.on?.('change input undo redo keyup', () => onChangeRef.current(editor.getContent()))
        },
        init_instance_callback: (editor: TinyEditorInstance) => {
          editor.setContent(valueRef.current || '')
          editor.mode.set(disabled ? 'readonly' : 'design')
          if (instanceRef) instanceRef.current = editor
        },
      })
    })

    return () => {
      disposed = true
      const editor = window.tinymce?.get(id)
      if (instanceRef && instanceRef.current === editor) instanceRef.current = null
      editor?.remove()
    }
  }, [id, disabled, editorRef, rich, validElements])

  useEffect(() => {
    const editor = window.tinymce?.get(id)
    if (editor && editor.getContent() !== value) editor.setContent(value || '')
  }, [id, value])

  return (
    <FormField label={label} hint={hint} error={error} id={id}>
      {(aria) => (
        <div className="tiny-editor">
          <textarea
            ref={(node) => {
              textareaRef.current = node
              if (externalTextareaRef) externalTextareaRef.current = node
            }}
            value={value}
            readOnly
            {...aria}
            aria-label={label}
          />
        </div>
      )}
    </FormField>
  )
}
