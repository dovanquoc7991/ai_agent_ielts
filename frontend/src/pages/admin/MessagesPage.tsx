import { useEffect, useMemo, useRef } from 'react'
import { listAdminMessages, setMessageStatus, type AdminMessage, type MessageStatus } from '../../api'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { DataTable, type DataColumn } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { TabPanel, Tabs } from '../../components/ui/Tabs'
import { useListParams } from '../../features/account/FilterBar'
import { useAdminMutation } from '../../features/admin/useAdminMutation'
import { AdminPageHeader, AdminSeo, PlainText, ResultCount, formatDateTime, useAdminList } from '../../features/admin/ui'
import '../pages.css'
import '../../features/account/account.css'

const TABS = [
  { id: 'all', label: 'All' },
  { id: 'NEW', label: 'Unread' },
  { id: 'READ', label: 'Read' },
  { id: 'REPLIED', label: 'Replied' },
  { id: 'SPAM', label: 'Spam' },
]

const STATUS_LABEL: Record<MessageStatus, { label: string; tone: 'info' | 'neutral' | 'success' | 'warning' }> = {
  NEW: { label: 'Unread', tone: 'info' },
  READ: { label: 'Read', tone: 'neutral' },
  REPLIED: { label: 'Replied', tone: 'success' },
  SPAM: { label: 'Spam', tone: 'warning' },
}

/** Encodes header-injection characters (? & # ...) but keeps '@' readable for mail clients. */
const mailtoHref = (email: string) => `mailto:${encodeURIComponent(email).replace(/%40/gi, '@')}`

export default function AdminMessagesPage() {
  const { page, get, set, setPage } = useListParams()
  const tab = TABS.some((t) => t.id === get('tab')) ? get('tab') : 'all'
  const params = { page, status: tab === 'all' ? undefined : tab }
  const query = useAdminList('messages', params, listAdminMessages)
  const rows = useMemo(() => query.data?.data ?? [], [query.data])
  const meta = query.data?.meta
  const selectedId = Number(get('id')) || null
  const selected = rows.find((m) => m.id === selectedId) ?? null

  const update = useAdminMutation((v: { id: number; status: MessageStatus; msg?: string }) => setMessageStatus(v.id, v.status).then(() => v), {
    success: (v) => v.msg ?? '',
  })
  const { mutate } = update

  // Opening a new message marks it as read, once per message (so "Mark as unread" sticks).
  const autoRead = useRef(new Set<number>())
  const selectedKey = selected?.id
  const selectedStatus = selected?.status
  useEffect(() => {
    if (selectedKey !== undefined && selectedStatus === 'NEW' && !autoRead.current.has(selectedKey)) {
      autoRead.current.add(selectedKey)
      mutate({ id: selectedKey, status: 'READ' })
    }
  }, [selectedKey, selectedStatus, mutate])

  const columns: DataColumn<AdminMessage>[] = [
    {
      key: 'name',
      header: 'From',
      priority: 1,
      isPrimary: true,
      render: (m) => (
        <button type="button" className={`btn btn--link ${m.status === 'NEW' ? 'adm-unread' : ''}`} onClick={() => set({ id: String(m.id) }, true)}>
          {m.status === 'NEW' && <span className="adm-dot" aria-hidden="true" />}
          {m.name}
          <span className="muted-line">{m.email}</span>
        </button>
      ),
    },
    { key: 'subject', header: 'Subject', priority: 2, render: (m) => m.subject || '(no subject)' },
    { key: 'created_at', header: 'Received', priority: 1, render: (m) => formatDateTime(m.created_at) },
    {
      key: 'status',
      header: 'Status',
      priority: 1,
      render: (m) => (
        <Badge tone={STATUS_LABEL[m.status].tone} size="md">
          {STATUS_LABEL[m.status].label}
        </Badge>
      ),
    },
  ]

  const act = (m: AdminMessage, status: MessageStatus, label: string, msg: string) => (
    <Button variant="secondary" size="sm" disabled={m.status === status || update.throttle.locked} onClick={() => mutate({ id: m.id, status, msg })}>
      {label}
    </Button>
  )

  return (
    <div className="stack">
      <AdminSeo title="Messages" />
      <AdminPageHeader title="Messages" />
      <Tabs tabs={TABS} value={tab} ariaLabel="Message status" idPrefix="msg" onChange={(id) => set({ tab: id === 'all' ? null : id, id: null })} />
      <TabPanel idPrefix="msg" id={tab}>
        <ResultCount total={meta?.total} loading={query.isPending} />
        <div className="adm-cols adm-cols--detail">
          <DataTable
            caption="Contact messages"
            columns={columns}
            rows={rows}
            rowKey={(m) => m.id}
            loading={query.isPending}
            error={query.isError}
            onRetry={() => void query.refetch()}
            pagination={(meta?.last_page ?? 1) > 1 ? { page, pageCount: meta?.last_page ?? 1, onChange: setPage } : undefined}
            emptyState={<EmptyState art="messages" title="No messages" description="Messages from the contact form will appear here." />}
          />
          {selected && (
            <Card as="section" padding="lg" aria-label="Message">
              <div className="adm-msg">
                <h2>{selected.subject || '(no subject)'}</h2>
                <p className="adm-note">
                  From {selected.name} &lt;<a href={mailtoHref(selected.email)}>{selected.email}</a>&gt; on{' '}
                  {formatDateTime(selected.created_at)}
                </p>
                {/* Plain text only: React escapes it and white-space keeps the line breaks. */}
                <PlainText>{selected.message}</PlainText>
                <div className="adm-actions">
                  {act(selected, 'REPLIED', 'Mark as replied', 'Marked as replied.')}
                  {act(selected, 'SPAM', 'Mark as spam', 'Marked as spam.')}
                  {act(selected, 'NEW', 'Mark as unread', 'Marked as unread.')}
                  <Button size="sm" href={mailtoHref(selected.email)}>
                    Reply by email
                  </Button>
                </div>
              </div>
            </Card>
          )}
        </div>
      </TabPanel>
    </div>
  )
}
