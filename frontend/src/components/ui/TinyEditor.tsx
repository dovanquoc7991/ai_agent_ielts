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
}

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
        toolbar:
          'undo redo | blocks | bold italic underline | bullist numlist | alignleft aligncenter alignright | table | removeformat',
        block_formats: 'Paragraph=p; Heading 3=h3; Heading 4=h4',
        valid_elements: validElements,
        forced_root_block: 'p',
        paste_as_text: false,
        content_style: 'body { font-family: Inter, Arial, sans-serif; font-size: 15px; line-height: 1.55; padding: 12px; } table { border-collapse: collapse; width: 100%; } th, td { border: 1px solid #b8bfd6; padding: 6px 8px; }',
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
  }, [id, disabled, editorRef])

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
