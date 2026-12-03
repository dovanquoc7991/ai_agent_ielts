import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { useT } from '../../i18n/i18nContext'
import { usePathLabel } from './bankErrors'

export interface ValidationView {
  valid: boolean
  issues: Record<string, string[]>
}

/** Publish checks (dry run or a failed publish): every path with its messages and a link to the field. */
export function ValidatePanel({ result, onJump }: { result: ValidationView; onJump: (path: string) => void }) {
  const { t } = useT()
  const pathLabel = usePathLabel()
  const entries = Object.entries(result.issues)
  if (result.valid && entries.length === 0) {
    return (
      <Alert tone="success" title={t('exams.validate.okTitle')}>
        {t('exams.validate.okText')}
      </Alert>
    )
  }
  const total = entries.reduce((n, [, m]) => n + m.length, 0)
  return (
    <Alert tone="error" title={t('exams.validate.failTitle', { n: total })} role="alert">
      <ul className="ex-issues">
        {entries.map(([path, messages]) => (
          <li key={path} className="ex-issue">
            <div>
              <strong>{pathLabel(path)}</strong>
              <ul>
                {messages.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
            <Button variant="secondary" size="sm" aria-label={t('exams.validate.goToNamed', { where: pathLabel(path) })} onClick={() => onJump(path)}>
              {t('exams.validate.goTo')}
            </Button>
          </li>
        ))}
      </ul>
    </Alert>
  )
}
