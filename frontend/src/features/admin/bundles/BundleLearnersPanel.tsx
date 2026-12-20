import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { grantAdminBundle, listAdminBundleGrants, revokeAdminBundleGrant, type AdminBundle, type BundleGrant, type GrantStatus } from '../../../api'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { DataTable, type DataColumn } from '../../../components/ui/DataTable'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ConfirmDialog } from '../../../components/ui/Modal'
import { TextField } from '../../../components/ui/fields'
import { useT } from '../../../i18n/i18nContext'
import type { MessageKey } from '../../../i18n/types'
import { bundleErrorText } from '../../bundles/format'
import { adminKeys } from '../keys'
import { fieldErrors, useAdminMutation } from '../useAdminMutation'
import { FormAlert, formatDateTime } from '../ui'

const TONE = { ACTIVE: 'success', EXPIRED: 'neutral', REVOKED: 'warning' } as const
const STATE_KEY = {
  ACTIVE: 'bundles.admin.learners.state.active',
  EXPIRED: 'bundles.admin.learners.state.expired',
  REVOKED: 'bundles.admin.learners.state.revoked',
} as const satisfies Record<GrantStatus, MessageKey>

/** Admin grants: give the bundle to a learner by email (optional custom expiry) and revoke grants. */
export function BundleLearnersPanel({ bundle }: { bundle: AdminBundle }) {
  const { t } = useT()
  const [email, setEmail] = useState('')
  const [expires, setExpires] = useState('')
  const [emailError, setEmailError] = useState<string | undefined>()
  const [formError, setFormError] = useState<string | null>(null)
  const [revoking, setRevoking] = useState<BundleGrant | null>(null)
  const query = useQuery({
    queryKey: adminKeys.detail('bundle-grants', bundle.id),
    queryFn: ({ signal }) => listAdminBundleGrants(bundle.id, signal),
  })
  const rows = query.data ?? []

  const grant = useAdminMutation((body: { email: string; expires_at: string | null }) => grantAdminBundle(bundle.id, body), {
    success: t('bundles.admin.learners.granted'),
    onSuccess: () => {
      setEmail('')
      setExpires('')
    },
    onError: (e) => {
      const fe = fieldErrors(e)
      setEmailError(fe.email)
      setFormError(fe.email ? null : (Object.values(fe)[0] ?? bundleErrorText(t, e)))
    },
  })
  const revoke = useAdminMutation((id: number) => revokeAdminBundleGrant(id), {
    success: t('bundles.admin.learners.revoked'),
    onSuccess: () => setRevoking(null),
    onError: (e) => {
      setRevoking(null)
      setFormError(bundleErrorText(t, e))
    },
  })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setFormError(null)
    if (email.trim() === '') {
      setEmailError(t('bundles.admin.learners.emailRequired'))
      return
    }
    setEmailError(undefined)
    grant.mutate({ email: email.trim(), expires_at: expires ? new Date(expires).toISOString() : null })
  }

  const columns: DataColumn<BundleGrant>[] = [
    {
      key: 'learner',
      header: t('bundles.admin.learners.col.learner'),
      priority: 1,
      isPrimary: true,
      render: (g) => (
        <>
          {g.user.name}
          <br />
          <span className="adm-note">{g.user.email}</span>
        </>
      ),
    },
    { key: 'source', header: t('bundles.admin.learners.col.source'), priority: 2, render: (g) => t(`bundles.admin.learners.source.${g.source}`) },
    { key: 'starts', header: t('bundles.admin.learners.col.starts'), priority: 3, render: (g) => formatDateTime(g.starts_at) },
    { key: 'expires', header: t('bundles.admin.learners.col.expires'), priority: 2, render: (g) => formatDateTime(g.expires_at) },
    {
      key: 'status',
      header: t('bundles.admin.learners.col.status'),
      priority: 1,
      render: (g) => {
        return <Badge tone={TONE[g.status]}>{t(STATE_KEY[g.status])}</Badge>
      },
    },
    {
      key: 'actions',
      header: t('common.actions'),
      priority: 1,
      align: 'end',
      render: (g) =>
        g.status === 'ACTIVE' ? (
          <Button variant="secondary" size="sm" aria-label={t('bundles.admin.learners.revoke', { name: g.user.name })} onClick={() => { setFormError(null); setRevoking(g) }}>
            {t('bundles.admin.learners.revokeShort')}
          </Button>
        ) : null,
    },
  ]

  return (
    <Card padding="lg" as="section" aria-labelledby="bundle-learners">
      <div className="stack">
        <h2 id="bundle-learners">{t('bundles.admin.learners.title')}</h2>
        <p className="adm-note">{t('bundles.admin.learners.description')}</p>
        <form className="stack" onSubmit={submit} noValidate>
          <div className="adm-grid2">
            <TextField label={t('bundles.admin.learners.email')} type="email" autoComplete="off" value={email} error={emailError} onChange={(e) => setEmail(e.target.value)} />
            <TextField label={t('bundles.admin.learners.expires')} type="datetime-local" hint={t('bundles.admin.learners.expiresHint')} value={expires} onChange={(e) => setExpires(e.target.value)} />
          </div>
          <FormAlert message={formError} />
          <div className="adm-actions">
            <Button type="submit" loading={grant.isPending} disabled={grant.isPending || grant.throttle.locked}>
              {t('bundles.admin.learners.grant')}
            </Button>
          </div>
        </form>
        <DataTable
          caption={t('bundles.admin.learners.title')}
          columns={columns}
          rows={rows}
          rowKey={(g) => g.id}
          loading={query.isPending}
          error={query.isError}
          onRetry={() => void query.refetch()}
          emptyState={<EmptyState title={t('bundles.admin.learners.empty')} />}
        />
      </div>
      <ConfirmDialog
        open={revoking !== null}
        title={t('bundles.admin.learners.revokeTitle')}
        description={t('bundles.admin.learners.revokeText')}
        confirmLabel={t('bundles.admin.learners.revokeShort')}
        destructive
        loading={revoke.isPending}
        onConfirm={() => revoking && revoke.mutate(revoking.id)}
        onCancel={() => setRevoking(null)}
      />
    </Card>
  )
}
