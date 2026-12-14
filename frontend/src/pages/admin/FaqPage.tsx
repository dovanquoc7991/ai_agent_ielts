import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Pencil, Trash2 } from 'lucide-react'
import {
  createAdminFaq,
  deleteAdminFaq,
  listAdminFaqs,
  reorderAdminFaqs,
  updateAdminFaq,
  type AdminFaq,
  type AdminFaqScope,
} from '../../api'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorState } from '../../components/ui/ErrorState'
import { RadioGroup, Select, Switch, TextField, Textarea } from '../../components/ui/fields'
import { ConfirmDialog, Modal } from '../../components/ui/Modal'
import { Skeleton } from '../../components/ui/Skeleton'
import { adminKeys } from '../../features/admin/keys'
import { moveItem } from '../../features/admin/reorder'
import { fieldErrors, useAdminMutation } from '../../features/admin/useAdminMutation'
import { AdminPageHeader, AdminSeo } from '../../features/admin/ui'
import '../pages.css'

const SCOPES = [
  { value: 'home', label: 'Home page' },
  { value: 'packages', label: 'Packages page' },
]

function FaqModal({ faq, onClose }: { faq: AdminFaq | null; onClose: () => void }) {
  const [question, setQuestion] = useState(faq?.question ?? '')
  const [answer, setAnswer] = useState(faq?.answer ?? '')
  const [scope, setScope] = useState<AdminFaqScope>(faq?.scope ?? 'home')
  const [active, setActive] = useState(faq?.is_active ?? true)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitted, setSubmitted] = useState(false)

  const local: Record<string, string> = {}
  if (question.trim().length < 3) local.question = 'Enter a question of at least 3 characters.'
  if (answer.trim().length < 3) local.answer = 'Enter an answer of at least 3 characters.'

  const save = useAdminMutation(
    () => {
      const body = { question: question.trim(), answer: answer.trim(), scope, is_active: active }
      return faq ? updateAdminFaq(faq.id, body) : createAdminFaq(body)
    },
    {
      public: true,
      success: faq ? 'Question saved.' : 'Question added.',
      onSuccess: onClose,
      onError: (err) => setErrors(fieldErrors(err)),
    },
  )
  const shown = { ...(submitted ? local : {}), ...errors }

  return (
    <Modal
      open
      onClose={onClose}
      title={faq ? 'Edit question' : 'Add question'}
      dismissible={!save.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button
            loading={save.isPending}
            disabled={save.throttle.locked}
            onClick={() => {
              setSubmitted(true)
              setErrors({})
              if (Object.keys(local).length === 0) save.mutate()
            }}
          >
            {faq ? 'Save changes' : 'Add question'}
          </Button>
        </>
      }
    >
      <TextField label="Question" required maxLength={255} value={question} error={shown.question} onChange={(e) => setQuestion(e.target.value)} />
      <Textarea label="Answer" required maxLength={5000} rows={5} hint="Plain text." value={answer} error={shown.answer} onChange={(e) => setAnswer(e.target.value)} />
      <RadioGroup legend="Shown on" name="faq-scope" options={SCOPES} value={scope} error={shown.scope} onChange={(v) => setScope(v as AdminFaqScope)} />
      <Switch label="Active" checked={active} onChange={setActive} />
    </Modal>
  )
}

const byPosition = (a: AdminFaq, b: AdminFaq) => a.scope.localeCompare(b.scope) || a.sort_order - b.sort_order || a.id - b.id

export default function AdminFaqPage() {
  const qc = useQueryClient()
  const [scopeFilter, setScopeFilter] = useState('')
  const params = useMemo(() => (scopeFilter ? { scope: scopeFilter } : {}), [scopeFilter])
  const key = adminKeys.list('faqs', params)
  const query = useQuery({ queryKey: key, queryFn: ({ signal }) => listAdminFaqs(params, signal), staleTime: 15_000 })
  const faqs = useMemo(
    () => [...(query.data?.data ?? [])].sort(byPosition),
    [query.data],
  )
  const [editing, setEditing] = useState<AdminFaq | 'new' | null>(null)
  const [deleting, setDeleting] = useState<AdminFaq | null>(null)
  const [announce, setAnnounce] = useState('')

  const toggle = useAdminMutation((f: AdminFaq) => updateAdminFaq(f.id, { is_active: !f.is_active }).then(() => f), {
    public: true,
    success: (f) => (f.is_active ? 'Question hidden.' : 'Question is active.'),
  })
  const remove = useAdminMutation((f: AdminFaq) => deleteAdminFaq(f.id), {
    public: true,
    success: 'Question deleted.',
    onSuccess: () => setDeleting(null),
  })
  const reorder = useAdminMutation((v: { ids: number[]; scope: AdminFaqScope }) => reorderAdminFaqs(v.ids, v.scope), {
    public: true,
    onError: () => void qc.invalidateQueries({ queryKey: adminKeys.all }),
  })

  const move = async (faq: AdminFaq, dir: -1 | 1) => {
    // An in-flight refetch would overwrite the optimistic order below.
    await qc.cancelQueries({ queryKey: key })
    // Read the cache after cancelling so quick repeated moves build on the latest optimistic order.
    const current = qc.getQueryData<typeof query.data>(key)?.data ?? []
    const group = [...current].sort(byPosition).filter((f) => f.scope === faq.scope)
    const from = group.findIndex((f) => f.id === faq.id)
    const to = from + dir
    if (from < 0 || to < 0 || to >= group.length) return
    const next = moveItem(group, from, to)
    // Optimistic: show the new order immediately; the mutation reverts through a refetch on failure.
    qc.setQueryData<typeof query.data>(key, (old) =>
      old
        ? {
            ...old,
            data: old.data.map((f) => {
              const idx = next.findIndex((n) => n.id === f.id)
              return idx >= 0 ? { ...f, sort_order: idx + 1 } : f
            }),
          }
        : old,
    )
    setAnnounce(`Question moved to position ${to + 1} of ${group.length}`)
    reorder.mutate({ ids: next.map((f) => f.id), scope: faq.scope })
  }

  return (
    <div className="stack">
      <AdminSeo title="FAQ" />
      <AdminPageHeader title="FAQ" actions={<Button onClick={() => setEditing('new')}>Add question</Button>} />
      <Select
        label="Page"
        fieldClassName="filters__field"
        options={[{ value: '', label: 'All' }, ...SCOPES]}
        value={scopeFilter}
        onChange={(e) => setScopeFilter(e.target.value)}
      />
      {query.isError ? (
        <ErrorState variant="inline" onRetry={() => void query.refetch()} retrying={query.isFetching} />
      ) : query.isPending ? (
        <Skeleton variant="card" height={160} />
      ) : faqs.length === 0 ? (
        <EmptyState
          art="faq"
          title="No questions yet"
          description="Add the questions customers ask most."
          action={<Button onClick={() => setEditing('new')}>Add question</Button>}
        />
      ) : (
        <ol className="adm-rows" aria-label="Questions">
          {faqs.map((f) => {
            const group = faqs.filter((x) => x.scope === f.scope)
            const idx = group.findIndex((x) => x.id === f.id)
            return (
              <Card as="li" key={f.id} padding="md">
                <div className="adm-row">
                  <div className="adm-row__main">
                    <strong>{f.question}</strong>
                    <div>
                      <Badge>{f.scope === 'home' ? 'Home' : 'Packages'}</Badge>
                    </div>
                  </div>
                  <Switch label={`Active: ${f.question}`} checked={f.is_active} onChange={() => toggle.mutate(f)} />
                  <Button variant="ghost" size="sm" iconOnly aria-label={`Move up: ${f.question}`} disabled={idx === 0} onClick={() => void move(f, -1)}>
                    <ArrowUp size={18} aria-hidden="true" />
                  </Button>
                  <Button variant="ghost" size="sm" iconOnly aria-label={`Move down: ${f.question}`} disabled={idx === group.length - 1} onClick={() => void move(f, 1)}>
                    <ArrowDown size={18} aria-hidden="true" />
                  </Button>
                  <Button variant="ghost" size="sm" iconOnly aria-label={`Edit: ${f.question}`} onClick={() => setEditing(f)}>
                    <Pencil size={18} aria-hidden="true" />
                  </Button>
                  <Button variant="ghost" size="sm" iconOnly aria-label={`Delete: ${f.question}`} onClick={() => setDeleting(f)}>
                    <Trash2 size={18} aria-hidden="true" />
                  </Button>
                </div>
              </Card>
            )
          })}
        </ol>
      )}
      <span className="visually-hidden" role="status" aria-live="polite">
        {announce}
      </span>
      {editing && <FaqModal faq={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={deleting !== null}
        title="Delete this question?"
        description="It will be removed from the site."
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting, { onError: () => setDeleting(null) })}
      />
    </div>
  )
}
