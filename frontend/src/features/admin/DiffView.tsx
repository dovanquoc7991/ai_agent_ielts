import type { AdminAuditLog } from '../../api'
import { diffEntries } from './diff'

/** Before/after of one audit row. Text labels carry the meaning, colour is only a hint. */
export function DiffView({ log }: { log: Pick<AdminAuditLog, 'before' | 'after'> }) {
  const entries = diffEntries(log.before, log.after)
  if (entries.length === 0) return <p className="adm-note">No field changes recorded.</p>
  return (
    <dl className="adm-diff">
      {entries.map((e) => (
        <div key={e.key} className="adm-diff__row">
          <dt className="adm-code">{e.key}</dt>
          <dd>
            {e.before !== null && (
              <div>
                <span className="visually-hidden">Before: </span>
                <span className="adm-diff__old" data-testid="diff-before">
                  {e.before}
                </span>
              </div>
            )}
            {e.after !== null && (
              <div>
                <span className="visually-hidden">After: </span>
                <span className="adm-diff__new" data-testid="diff-after">
                  {e.after}
                </span>
              </div>
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}
