/**
 * DEV-ONLY component gallery. Mount lazily and only when import.meta.env.DEV:
 *   const UiGallery = lazy(() => import('./components/ui/dev/UiGallery'))
 * Requires app-level ThemeProvider, ToastProvider and a Router above it.
 * All sample copy below is local to this file and never ships to production.
 */
import { useRef, useState } from 'react'
import { Plus, Trash2, User } from 'lucide-react'
import { ThemeToggle } from '../../../theme'
import { Alert } from '../Alert'
import { Badge, ScoreChip, StatusChip, type StatusKind } from '../Badge'
import { Button, type ButtonVariant } from '../Button'
import { Card } from '../Card'
import { DataTable, type SortState } from '../DataTable'
import { EmptyState } from '../EmptyState'
import { ErrorState } from '../ErrorState'
import { Checkbox, PasswordField, RadioGroup, SearchField, Select, Switch, TextField, Textarea } from '../fields'
import { Menu, MenuItem, MenuSeparator } from '../Menu'
import { ConfirmDialog, Modal } from '../Modal'
import type { ApiPackage } from '../../../api'
import { PackageCard } from '../PackageCard'
import { Skeleton, SkeletonRegion } from '../Skeleton'
import { useToast } from '../toastContext'
import './gallery.css'

const feat = (labels: string[]) => labels.map((label) => ({ label, feature_key: null, is_highlight: false }))
const base: ApiPackage = {
  id: 1,
  slug: 'sample-a',
  name: 'Sample package A',
  short_description: 'Sample description used only inside the dev gallery.',
  type: 'TEST_QUANTITY',
  price: { amount: 4900, currency: 'USD' },
  original_price: null,
  discount_percent: null,
  tests_total: 10,
  unlimited_tests: false,
  validity: null,
  expires_with_duration: false,
  is_featured: false,
  max_quantity_per_order: null,
  features: feat(['Sample feature one', 'Sample feature two', 'Sample feature three']),
}
const SAMPLES: Array<{ key: string; pkg: ApiPackage; inCart?: boolean; loading?: boolean }> = [
  { key: 'quantity', pkg: base },
  { key: 'monthly', pkg: { ...base, id: 2, type: 'MONTHLY', tests_total: null, validity: { value: 1, unit: 'MONTH' } } },
  {
    key: 'yearly discounted featured',
    pkg: {
      ...base,
      id: 3,
      type: 'YEARLY',
      validity: { value: 1, unit: 'YEAR' },
      price: { amount: 39900, currency: 'USD' },
      original_price: { amount: 49900, currency: 'USD' },
      discount_percent: 20,
      is_featured: true,
      features: feat(['One', 'Two', 'Three', 'Four', 'Five', 'Six']),
    },
  },
  { key: 'hybrid in cart', pkg: { ...base, id: 4, type: 'HYBRID', validity: { value: 3, unit: 'MONTH' } }, inCart: true },
  { key: 'unlimited', pkg: { ...base, id: 5, unlimited_tests: true, tests_total: null } },
  { key: 'loading', pkg: base, loading: true },
]

interface Row {
  id: string
  ref: string
  status: string
  amount: string
  date: string
}
const ROWS: Row[] = Array.from({ length: 8 }, (_, i) => ({
  id: `row-${i}`,
  ref: `REF-${1000 + i}`,
  status: ['pending', 'paid', 'failed', 'cancelled', 'refunded', 'paid', 'pending', 'paid'][i],
  amount: `${(i + 1) * 10}.00`,
  date: `2026-01-0${i + 1}`,
}))

const SECTIONS = [
  'tokens', 'button', 'fields', 'card', 'modal', 'menu', 'toast', 'skeleton', 'states', 'badge', 'table',
] as const

const SWATCHES = ['bg', 'bg-subtle', 'surface', 'border', 'text', 'text-muted', 'primary', 'accent', 'success', 'warning', 'error', 'info']

function Specimen({ title, children }: { title: string; children: React.ReactNode }) {
  const [dark, setDark] = useState(false)
  return (
    <div className="gal__specimen" data-theme={dark ? 'dark' : undefined}>
      <div className="gal__specimen-head">
        <h3>{title}</h3>
        <Checkbox label="Force dark" checked={dark} onChange={(e) => setDark(e.target.checked)} />
      </div>
      <div className="gal__specimen-body">{children}</div>
    </div>
  )
}

export default function UiGallery() {
  const toast = useToast()
  const [reduced, setReduced] = useState(false)
  const [modal, setModal] = useState<null | 'sm' | 'md' | 'lg' | 'confirm' | 'long'>(null)
  const [submitting, setSubmitting] = useState(false)
  const [sw, setSw] = useState(false)
  const [pw, setPw] = useState('')
  const [loadingDemo, setLoadingDemo] = useState(true)
  const [tbl, setTbl] = useState<'ok' | 'loading' | 'empty' | 'error'>('ok')
  const [sort, setSort] = useState<SortState>(null)
  const [page, setPage] = useState(1)
  const trigger = useRef<HTMLButtonElement>(null)
  const variants: ButtonVariant[] = ['primary', 'accent', 'secondary', 'ghost', 'danger', 'link']

  return (
    <div className={reduced ? 'gal force-reduced-motion' : 'gal'}>
      <meta name="robots" content="noindex" />
      <header className="gal__toolbar">
        <strong>UI gallery (dev only)</strong>
        <ThemeToggle />
        <Checkbox label="Reduced motion preview" checked={reduced} onChange={(e) => setReduced(e.target.checked)} />
        <nav aria-label="Components" className="gal__toc">
          {SECTIONS.map((s) => (
            <a key={s} href={`#${s}`}>
              {s}
            </a>
          ))}
        </nav>
      </header>
      <main id="main" className="gal__main">
        <h1>Component gallery</h1>

        <section id="tokens" aria-labelledby="tokens-h">
          <h2 id="tokens-h">Tokens</h2>
          <Specimen title="Colors">
            <div className="gal__swatches">
              {SWATCHES.map((s) => (
                <div key={s} className="gal__swatch">
                  <span className="gal__chip" style={{ background: `var(--${s})` }} />
                  <code>--{s}</code>
                </div>
              ))}
            </div>
          </Specimen>
        </section>

        <section id="button" aria-labelledby="button-h">
          <h2 id="button-h">Button</h2>
          <Specimen title="Variants and sizes">
            <div className="gal__grid">
              {variants.map((v) => (
                <div key={v} className="gal__row">
                  <Button variant={v} size="sm">{v} sm</Button>
                  <Button variant={v}>{v}</Button>
                  <Button variant={v} size="lg">{v} lg</Button>
                  <Button variant={v} disabled>disabled</Button>
                  <Button variant={v} loading>loading</Button>
                </div>
              ))}
              <div className="gal__row">
                <Button iconOnly aria-label="Add item" variant="secondary"><Plus size={20} aria-hidden="true" /></Button>
                <Button leftIcon={<Plus size={16} />}>With icon</Button>
                <Button to="/" variant="secondary">Router link</Button>
                <Button href="https://example.com" variant="ghost">External link</Button>
              </div>
              <Button fullWidth>Full width</Button>
            </div>
          </Specimen>
        </section>

        <section id="fields" aria-labelledby="fields-h">
          <h2 id="fields-h">Fields</h2>
          <Specimen title="Controls">
            <div className="gal__form">
              <TextField label="Default" hint="Helper text" />
              <TextField label="Filled" defaultValue="Some value" valid />
              <TextField label="Error" error="Enter a valid email address." defaultValue="nope" type="email" required />
              <TextField label="Disabled" disabled defaultValue="Disabled" />
              <TextField label="Read only" readOnly defaultValue="Read only" />
              <PasswordField label="Password" value={pw} onChange={(e) => setPw(e.target.value)} />
              <SearchField label="Search" onDebouncedChange={() => {}} />
              <Textarea label="Message" maxLength={200} />
              <Select label="Select" options={[{ value: 'a', label: 'Option A' }, { value: 'b', label: 'Option B' }]} />
              <Checkbox label="Checkbox" description="With description" />
              <Checkbox label="Indeterminate" indeterminate />
              <RadioGroup legend="Radio group" name="gal-radio" defaultValue="a" options={[{ value: 'a', label: 'Choice A' }, { value: 'b', label: 'Choice B' }]} />
              <Switch label="Switch" checked={sw} onChange={setSw} />
            </div>
          </Specimen>
        </section>

        <section id="card" aria-labelledby="card-h">
          <h2 id="card-h">Card, PackageCard</h2>
          <Specimen title="Cards">
            <div className="gal__cards">
              <Card>Default</Card>
              <Card variant="interactive">Interactive</Card>
              <Card variant="featured">Featured</Card>
              <div className="gal__backdrop"><Card variant="glass">Glass</Card></div>
            </div>
          </Specimen>
          <Specimen title="PackageCard">
            <div className="gal__cards gal__cards--pkg">
              {SAMPLES.map((s) => (
                <PackageCard
                  key={s.key}
                  pkg={s.pkg}
                  purchaseEnabled
                  inCart={s.inCart}
                  loading={s.loading}
                  onAddToCart={() => toast.success('Added to cart.')}
                  onBuyNow={() => toast.info('Buy now clicked.')}
                />
              ))}
            </div>
          </Specimen>
        </section>

        <section id="modal" aria-labelledby="modal-h">
          <h2 id="modal-h">Modal</h2>
          <Specimen title="Dialogs">
            <div className="gal__row">
              {(['sm', 'md', 'lg'] as const).map((s) => (
                <Button key={s} variant="secondary" onClick={() => setModal(s)}>Open {s}</Button>
              ))}
              <Button variant="secondary" onClick={() => setModal('long')}>Long content</Button>
              <Button variant="danger" leftIcon={<Trash2 size={16} />} onClick={() => setModal('confirm')}>Destructive confirm</Button>
            </div>
            <Modal
              open={modal === 'sm' || modal === 'md' || modal === 'lg' || modal === 'long'}
              onClose={() => setModal(null)}
              title="Sample dialog"
              description="Dev gallery sample dialog."
              size={modal === 'lg' || modal === 'long' ? 'lg' : modal === 'sm' ? 'sm' : 'md'}
              footer={<Button onClick={() => setModal(null)}>Close</Button>}
            >
              {modal === 'long'
                ? Array.from({ length: 30 }, (_, i) => <p key={i}>Paragraph {i + 1} of scrolling content.</p>)
                : <TextField label="Field inside dialog" />}
            </Modal>
            <ConfirmDialog
              open={modal === 'confirm'}
              title="Sample destructive confirm"
              description="This is a sample description."
              confirmLabel="Confirm"
              destructive
              loading={submitting}
              onCancel={() => setModal(null)}
              onConfirm={() => {
                setSubmitting(true)
                window.setTimeout(() => { setSubmitting(false); setModal(null) }, 1200)
              }}
            />
          </Specimen>
        </section>

        <section id="menu" aria-labelledby="menu-h">
          <h2 id="menu-h">Menu</h2>
          <Specimen title="Menus">
            <div className="gal__row">
              <Menu trigger={<Button variant="secondary" ref={trigger}>Basic menu</Button>}>
                <MenuItem icon={<User size={16} />} onSelect={() => toast.info('Profile')}>Profile</MenuItem>
                <MenuItem disabled>Disabled</MenuItem>
                <MenuSeparator />
                <MenuItem destructive icon={<Trash2 size={16} />} onSelect={() => toast.warning('Deleted')}>Delete</MenuItem>
              </Menu>
              <Menu trigger={<Button variant="secondary">Radio items</Button>} placement="bottom-end">
                <MenuItem checked onSelect={() => {}}>Newest</MenuItem>
                <MenuItem checked={false} onSelect={() => {}}>Popular</MenuItem>
              </Menu>
              <Menu trigger={<Button variant="secondary">Empty</Button>} />
              <Menu trigger={<Button variant="secondary">Loading</Button>} loading />
            </div>
          </Specimen>
        </section>

        <section id="toast" aria-labelledby="toast-h">
          <h2 id="toast-h">Toast</h2>
          <Specimen title="Tones">
            <div className="gal__row">
              <Button variant="secondary" onClick={() => toast.success('Changes saved.')}>Success</Button>
              <Button variant="secondary" onClick={() => toast.error('Something went wrong. Please try again.')}>Error</Button>
              <Button variant="secondary" onClick={() => toast.info('Information message.')}>Info</Button>
              <Button variant="secondary" onClick={() => toast.warning('Warning message.')}>Warning</Button>
              <Button variant="secondary" onClick={() => toast.info('With action', { action: { label: 'Undo', onClick: () => {} } })}>Action</Button>
              <Button variant="secondary" onClick={() => { for (let i = 1; i <= 5; i++) toast.info(`Burst ${i}`) }}>Burst of 5</Button>
            </div>
          </Specimen>
        </section>

        <section id="skeleton" aria-labelledby="skeleton-h">
          <h2 id="skeleton-h">Skeleton</h2>
          <Specimen title="Shapes">
            <div className="gal__grid">
              <Skeleton variant="title" />
              <Skeleton variant="text" lines={3} />
              <Skeleton variant="avatar" />
              <Skeleton variant="stat" />
              <Skeleton variant="table-row" />
              <Button variant="secondary" onClick={() => setLoadingDemo((l) => !l)}>Toggle loading</Button>
              <SkeletonRegion loading={loadingDemo} skeleton={<Skeleton variant="text" lines={2} />}>
                <p>Loaded content.</p>
              </SkeletonRegion>
            </div>
          </Specimen>
        </section>

        <section id="states" aria-labelledby="states-h">
          <h2 id="states-h">EmptyState, ErrorState, Alert</h2>
          <Specimen title="States">
            <div className="gal__grid">
              <EmptyState headingLevel={3} title="Your cart is empty" description="Add a package to get started." action={<Button to="/">Explore packages</Button>} />
              <ErrorState variant="inline" onRetry={() => {}} />
              <ErrorState variant="offline" onRetry={() => {}} />
              <ErrorState variant="404" />
              <ErrorState variant="403" />
              <Alert tone="info" title="Info">Sample info alert.</Alert>
              <Alert tone="success">Sample success alert.</Alert>
              <Alert tone="warning">Sample warning alert.</Alert>
              <Alert tone="error" onDismiss={() => {}}>Sample error alert.</Alert>
            </div>
          </Specimen>
        </section>

        <section id="badge" aria-labelledby="badge-h">
          <h2 id="badge-h">Badge, StatusChip, ScoreChip</h2>
          <Specimen title="Chips">
            <div className="gal__row">
              {(['neutral', 'accent', 'success', 'warning', 'error', 'info'] as const).map((t) => (
                <Badge key={t} tone={t}>{t}</Badge>
              ))}
            </div>
            {(
              [
                ['payment', ['pending', 'paid', 'failed', 'cancelled', 'refunded']],
                ['order', ['pending', 'processing', 'completed', 'cancelled', 'refunded']],
                ['entitlement', ['active', 'expiring', 'expired', 'exhausted']],
                ['package', ['draft', 'active', 'inactive', 'archived', 'something_else']],
              ] as Array<[StatusKind, string[]]>
            ).map(([kind, list]) => (
              <div key={kind} className="gal__row">
                {list.map((s) => <StatusChip key={s} kind={kind} status={s} />)}
              </div>
            ))}
            <div className="gal__row">
              <ScoreChip value={10} />
              <ScoreChip value="unlimited" />
            </div>
          </Specimen>
        </section>

        <section id="table" aria-labelledby="table-h">
          <h2 id="table-h">DataTable</h2>
          <Specimen title="Responsive table">
            <div className="gal__row">
              {(['ok', 'loading', 'empty', 'error'] as const).map((s) => (
                <Button key={s} size="sm" variant={tbl === s ? 'primary' : 'secondary'} onClick={() => setTbl(s)}>{s}</Button>
              ))}
            </div>
            <DataTable<Row>
              caption="Sample payments"
              rows={tbl === 'ok' ? ROWS : []}
              rowKey={(r) => r.id}
              loading={tbl === 'loading'}
              error={tbl === 'error'}
              onRetry={() => setTbl('ok')}
              sort={sort}
              onSortChange={setSort}
              emptyState={<EmptyState size="sm" headingLevel={3} title="No results" description="Try changing or clearing your filters." />}
              columns={[
                { key: 'ref', header: 'Reference', priority: 1, isPrimary: true, nowrap: true },
                { key: 'status', header: 'Status', priority: 1, render: (r) => <StatusChip kind="payment" status={r.status} /> },
                { key: 'date', header: 'Date', priority: 3, sortable: true },
                { key: 'amount', header: 'Amount', priority: 1, align: 'end', sortable: true },
              ]}
              rowActions={(r) => [{ label: 'View details', onSelect: () => toast.info(`Viewing ${r.ref}`) }]}
              pagination={{ page, pageCount: 3, onChange: setPage }}
            />
          </Specimen>
        </section>
      </main>
    </div>
  )
}
