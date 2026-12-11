import { useId, useRef, useState } from 'react'
import { Download, Upload } from 'lucide-react'
import {
  ADMIN_VOCAB_EXPORT_PATH,
  buildUrl,
  IMPORT_COLUMNS,
  IMPORT_MAX_BYTES,
  importAdminVocabCsv,
  isApiError,
  type ImportReport,
  type ImportRow,
} from '../../../api'
import { Alert } from '../../../components/ui/Alert'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { DataTable, type DataColumn } from '../../../components/ui/DataTable'
import { EmptyState } from '../../../components/ui/EmptyState'
import { useT } from '../../../i18n/i18nContext'
import { useAdminMutation } from '../useAdminMutation'
import { AdminPageHeader, AdminSeo } from '../ui'
import { checkImportFile, FILE_REASON_KEY, ROW_STATUS_KEY } from './importReport'
import { VocabAdminNav } from './VocabAdminShared'
import '../../../pages/pages.css'

const ROW_TONE = { ok: 'success', error: 'error', skipped: 'neutral', duplicate: 'warning' } as const

function ReportView({ report }: { report: ImportReport }) {
  const { t } = useT()
  const summary: [string, number][] = [
    [t('admin.vocabulary.import.summary.rows'), report.rows_total],
    [t('admin.vocabulary.import.summary.rowErrors'), report.rows_with_errors],
    [t('admin.vocabulary.import.summary.words'), report.words_total],
    [t('admin.vocabulary.import.summary.valid'), report.words_valid],
    [t('admin.vocabulary.import.summary.duplicates'), report.words_duplicate],
    [t('admin.vocabulary.import.summary.skipped'), report.words_skipped],
    ...(report.dry_run ? [] : ([[t('admin.vocabulary.import.summary.created'), report.words_created]] as [string, number][])),
  ]
  const columns: DataColumn<ImportRow>[] = [
    { key: 'line', header: t('admin.vocabulary.import.columns.line'), priority: 1, align: 'end' },
    { key: 'headword', header: t('admin.vocabulary.import.columns.headword'), priority: 1, isPrimary: true },
    { key: 'pos', header: t('admin.vocabulary.import.columns.pos'), priority: 2 },
    {
      key: 'status',
      header: t('admin.vocabulary.import.columns.status'),
      priority: 1,
      render: (r) => (
        <Badge tone={ROW_TONE[r.status]} size="md">
          {t(ROW_STATUS_KEY[r.status])}
        </Badge>
      ),
    },
    {
      key: 'errors',
      header: t('admin.vocabulary.import.columns.errors'),
      priority: 1,
      render: (r) =>
        r.errors.length > 0 ? (
          <ul className="vocab-report__list">
            {r.errors.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        ) : null,
    },
  ]
  return (
    <section className="vocab-report" aria-labelledby="vocab-report-h">
      <h2 id="vocab-report-h">{t(report.dry_run ? 'admin.vocabulary.import.reportCheck' : 'admin.vocabulary.import.reportImport')}</h2>
      <Alert tone={report.rows_with_errors > 0 ? 'warning' : 'success'} role="status">
        {report.dry_run
          ? t(report.rows_with_errors > 0 ? 'admin.vocabulary.import.checkedWithErrors' : 'admin.vocabulary.import.checkedClean', { count: report.words_valid })
          : t('admin.vocabulary.import.imported', { count: report.words_created })}
      </Alert>
      <dl className="vocab-report__summary">
        {summary.map(([label, n]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{n}</dd>
          </div>
        ))}
      </dl>
      <DataTable
        caption={t('admin.vocabulary.import.rowsCaption')}
        columns={columns}
        rows={report.rows}
        rowKey={(r) => `${r.line}`}
        mobileMode="scroll"
        emptyState={<EmptyState art="import" title={t('admin.vocabulary.import.noRows')} />}
      />
    </section>
  )
}

export default function AdminImportPage() {
  const { t } = useT()
  const fileId = useId()
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [report, setReport] = useState<ImportReport | null>(null)
  /** The dry run of the current file passed; Import becomes available. */
  const [checked, setChecked] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  const run = useAdminMutation((dryRun: boolean) => importAdminVocabCsv(file as File, dryRun), {
    onSuccess: (data) => {
      setReport(data)
      setChecked(data.dry_run)
    },
    success: (data) => (data.dry_run ? t('admin.vocabulary.import.checkDone') : t('admin.vocabulary.import.importDone')),
    onError: (error) => {
      setChecked(false)
      if (isApiError(error) && error.status === 422) {
        const reason = error.reason ? FILE_REASON_KEY[error.reason] : undefined
        setFailure(reason ? t(reason) : (error.errors?.file?.[0] ?? t('admin.vocabulary.import.failed')))
      } else setFailure(t('admin.vocabulary.import.failed'))
    },
  })

  const choose = (f: File | null) => {
    setReport(null)
    setChecked(false)
    setFailure(null)
    run.reset()
    if (!f) {
      setFile(null)
      setProblem(null)
      return
    }
    const p = checkImportFile(f)
    setProblem(p ? t(`admin.vocabulary.import.fileProblems.${p}` as const) : null)
    setFile(p ? null : f)
  }
  const start = (dryRun: boolean) => {
    setFailure(null)
    run.mutate(dryRun)
  }
  const sizeMb = IMPORT_MAX_BYTES / (1024 * 1024)

  return (
    <div className="stack">
      <AdminSeo title={t('admin.vocabulary.import.title')} />
      <AdminPageHeader title={t('admin.vocabulary.import.title')} description={t('admin.vocabulary.import.description')} />
      <VocabAdminNav />
      <Card padding="lg">
        <div className="stack">
          <div className="field">
            <label className="field__label" htmlFor={fileId}>
              {t('admin.vocabulary.import.file')}
            </label>
            <input
              ref={input}
              id={fileId}
              className="field__input"
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              aria-describedby={`${fileId}-hint`}
              aria-invalid={problem ? true : undefined}
              onChange={(e) => choose(e.target.files?.[0] ?? null)}
            />
            <p id={`${fileId}-hint`} className="field__hint">
              {t('admin.vocabulary.import.fileHint', { size: sizeMb, rows: 2000 })}
            </p>
            {problem && (
              <p className="field__error" role="alert">
                {problem}
              </p>
            )}
          </div>
          {failure && <Alert tone="error">{failure}</Alert>}
          <div className="adm-actions">
            <Button variant="secondary" leftIcon={<Upload size={18} aria-hidden="true" />} disabled={!file || run.throttle.locked} loading={run.isPending && run.variables === true} onClick={() => start(true)}>
              {t('admin.vocabulary.import.dryRun')}
            </Button>
            <Button disabled={!file || !checked || run.throttle.locked} loading={run.isPending && run.variables === false} onClick={() => start(false)}>
              {t('admin.vocabulary.import.run')}
            </Button>
            <Button variant="ghost" href={buildUrl(ADMIN_VOCAB_EXPORT_PATH)} leftIcon={<Download size={18} aria-hidden="true" />}>
              {t('admin.vocabulary.export')}
            </Button>
          </div>
          {file && !checked && !report && <p className="adm-note">{t('admin.vocabulary.import.checkFirst')}</p>}
          {checked && report && report.rows_with_errors > 0 && <p className="adm-note">{t('admin.vocabulary.import.partialNote')}</p>}
        </div>
      </Card>
      {report && <ReportView report={report} />}
      <Card padding="lg">
        <section className="stack" aria-labelledby="vocab-columns-h">
          <h2 id="vocab-columns-h">{t('admin.vocabulary.import.columnsTitle')}</h2>
          <p className="adm-note">{t('admin.vocabulary.import.columnsText')}</p>
          <ul className="vocab-columns" aria-label={t('admin.vocabulary.import.columnsTitle')}>
            {IMPORT_COLUMNS.map((c) => (
              <li key={c}>
                <code>{c}</code>
              </li>
            ))}
          </ul>
          <p className="adm-note">{t('admin.vocabulary.import.columnsRules')}</p>
        </section>
      </Card>
    </div>
  )
}
