import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router'
import { getAdminUser, isApiError, setUserRole, setUserStatus, type AdminUser, type UserRole } from '../../api'
import { Avatar } from '../../components/ui/Avatar'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog, Modal } from '../../components/ui/Modal'
import { ErrorState } from '../../components/ui/ErrorState'
import { PasswordField } from '../../components/ui/fields'
import { Skeleton } from '../../components/ui/Skeleton'
import { useAuth } from '../../features/auth/authContext'
import { UserStatusChip } from '../../features/admin/columns'
import { adminKeys } from '../../features/admin/keys'
import { reasonText } from '../../features/admin/reasons'
import { fieldErrors, useAdminMutation } from '../../features/admin/useAdminMutation'
import { AdminPageHeader, AdminSeo, FormAlert, ReasonDialog, formatDateTime } from '../../features/admin/ui'
import '../pages.css'

function RoleDialog({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const target: UserRole = user.role === 'ADMIN' ? 'CUSTOMER' : 'ADMIN'
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [fieldError, setFieldError] = useState<string | undefined>()
  const mutation = useAdminMutation(
    () => setUserRole(user.id, { role: target, current_password: password }),
    {
      success: target === 'ADMIN' ? 'User is now an admin.' : 'User is now a customer.',
      onSuccess: onClose,
      onError: (err) => {
        setFieldError(fieldErrors(err).current_password)
        setError(isApiError(err) && err.status !== 422 ? (reasonText(err) ?? null) : null)
      },
    },
  )
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      role="alertdialog"
      dismissible={!mutation.isPending}
      title={target === 'ADMIN' ? 'Make this user an admin?' : 'Remove admin access?'}
      description={
        target === 'ADMIN'
          ? 'Admins can manage users, learning content and site settings. Enter your password to confirm.'
          : 'This account becomes a regular customer. Enter your password to confirm.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button
            variant={target === 'ADMIN' ? 'primary' : 'danger'}
            loading={mutation.isPending}
            disabled={password === '' || mutation.throttle.locked}
            onClick={() => mutation.mutate()}
          >
            {target === 'ADMIN' ? 'Make admin' : 'Remove admin'}
          </Button>
        </>
      }
    >
      <FormAlert message={error} />
      <PasswordField
        label="Your current password"
        required
        autoComplete="current-password"
        value={password}
        error={fieldError}
        onChange={(e) => {
          setPassword(e.target.value)
          setFieldError(undefined)
        }}
      />
      {mutation.throttle.locked && <p className="adm-note">Too many attempts. Try again in {mutation.throttle.secondsLeft}s.</p>}
    </Modal>
  )
}

export default function AdminUserDetailPage() {
  const { id = '' } = useParams()
  const { user: me } = useAuth()
  const [dialog, setDialog] = useState<'suspend' | 'activate' | 'role' | null>(null)
  const [reasonError, setReasonError] = useState<string | undefined>()
  const [conflict, setConflict] = useState<string | null>(null)
  const query = useQuery({
    queryKey: adminKeys.detail('users', id),
    queryFn: ({ signal }) => getAdminUser(id, signal),
  })
  const u = query.data

  const status = useAdminMutation((v: { status: 'ACTIVE' | 'SUSPENDED'; reason?: string }) => setUserStatus(Number(id), v), {
    success: (_d, v) => (v.status === 'SUSPENDED' ? 'Account suspended.' : 'Account activated.'),
    onSuccess: () => setDialog(null),
    onError: (err) => {
      setReasonError(fieldErrors(err).reason)
      if (isApiError(err) && err.status === 409) {
        setConflict(reasonText(err) ?? null)
        setDialog(null)
      }
    },
  })

  if (query.isError) {
    const nf = isApiError(query.error) && query.error.status === 404
    return (
      <>
        <AdminSeo title="User" />
        <ErrorState variant={nf ? '404' : 'inline'} title={nf ? 'User not found' : undefined} onRetry={nf ? undefined : () => void query.refetch()} homeHref="/admin/users" />
      </>
    )
  }
  if (!u) {
    return (
      <div className="stack" aria-busy="true">
        <AdminSeo title="User" />
        <Skeleton variant="title" width="40%" />
        <Skeleton variant="card" height={200} />
      </div>
    )
  }
  const isSelf = me?.id === u.id

  return (
    <div className="stack">
      <AdminSeo title={u.name} />
      <AdminPageHeader title={u.name} breadcrumb={[{ label: 'Users', to: '/admin/users' }, { label: u.name }]} />
      <FormAlert message={conflict} />
      <Card padding="lg">
        <div className="adm-row">
          <Avatar name={u.name} size={48} />
          <div className="adm-row__main">
            <strong>{u.name}</strong>
            <div className="muted-line">{u.email}</div>
            <div className="adm-actions">
              <Badge tone={u.role === 'ADMIN' ? 'accent' : 'neutral'}>{u.role === 'ADMIN' ? 'Admin' : 'Customer'}</Badge>
              <UserStatusChip status={u.status} />
            </div>
          </div>
          <div className="adm-actions">
            {u.status === 'ACTIVE' ? (
              <Button variant="danger" disabled={isSelf} aria-disabled={isSelf} onClick={() => { setConflict(null); setReasonError(undefined); setDialog('suspend') }}>
                Suspend account
              </Button>
            ) : (
              <Button variant="secondary" onClick={() => { setConflict(null); setDialog('activate') }}>
                Activate account
              </Button>
            )}
            <Button variant="secondary" disabled={isSelf} onClick={() => { setConflict(null); setDialog('role') }}>
              {u.role === 'ADMIN' ? 'Remove admin role' : 'Make admin'}
            </Button>
          </div>
        </div>
        {isSelf && <p className="adm-note">You cannot suspend your own account or change your own role.</p>}
      </Card>

      <Card padding="lg">
        <dl className="adm-dl">
          <dt>Name</dt>
          <dd>{u.name}</dd>
          <dt>Email</dt>
          <dd>{u.email}</dd>
          <dt>Phone</dt>
          <dd>{u.phone || 'Not provided'}</dd>
          <dt>Email verified</dt>
          <dd>{u.email_verified ? 'Yes' : 'No'}</dd>
          <dt>Joined</dt>
          <dd>{formatDateTime(u.created_at)}</dd>
          <dt>Last login</dt>
          <dd>{formatDateTime(u.last_login_at) || 'Never'}</dd>
        </dl>
      </Card>

      <ReasonDialog
        open={dialog === 'suspend'}
        title="Suspend this account?"
        description={`${u.name} will be logged out and cannot log in. Their packages and orders are kept.`}
        confirmLabel="Suspend account"
        destructive
        reasonLabel="Reason"
        reasonRequired
        minLength={3}
        loading={status.isPending}
        error={reasonError}
        disabled={status.throttle.locked}
        onCancel={() => setDialog(null)}
        onConfirm={(reason) => {
          setReasonError(undefined)
          status.mutate({ status: 'SUSPENDED', reason })
        }}
      />
      <ConfirmDialog
        open={dialog === 'activate'}
        title="Activate this account?"
        description={`${u.name} will be able to log in again.`}
        confirmLabel="Activate account"
        loading={status.isPending}
        onCancel={() => setDialog(null)}
        onConfirm={() => status.mutate({ status: 'ACTIVE' })}
      />
      {dialog === 'role' && <RoleDialog user={u} onClose={() => setDialog(null)} />}
    </div>
  )
}
