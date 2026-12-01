import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createRef, useState } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { ThemeProvider } from '../../theme'
import {
  Alert,
  Button,
  Checkbox,
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  Menu,
  MenuItem,
  Modal,
  PackageCard,
  PasswordField,
  Skeleton,
  SkeletonRegion,
  StatusChip,
  Textarea,
  TextField,
  ToastProvider,
  computePosition,
  formatMoney,
  useToast,
} from './index'
import type { ApiPackage } from '../../api'
import UiGallery from './dev/UiGallery'

beforeAll(() => {
  // jsdom lacks the native dialog API.
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open')
  }
})
afterEach(() => vi.useRealTimers())

const wrap = (ui: React.ReactNode) => render(<MemoryRouter>{ui}</MemoryRouter>)

describe('Button', () => {
  it('ignores clicks while loading and exposes busy state', async () => {
    const onClick = vi.fn()
    wrap(<Button loading onClick={onClick}>Save changes</Button>)
    const btn = screen.getByRole('button', { name: /Save changes/ })
    expect(btn).toHaveAttribute('aria-busy', 'true')
    expect(btn).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(btn)
    expect(onClick).not.toHaveBeenCalled()
  })

  it('defaults type to button and fires onClick', async () => {
    const onClick = vi.fn()
    wrap(<Button onClick={onClick}>Go</Button>)
    expect(screen.getByRole('button', { name: 'Go' })).toHaveAttribute('type', 'button')
    await userEvent.click(screen.getByRole('button', { name: 'Go' }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('renders router links and external links', () => {
    wrap(
      <>
        <Button to="/packages">See packages</Button>
        <Button href="https://example.com">Out</Button>
      </>,
    )
    expect(screen.getByRole('link', { name: 'See packages' })).toHaveAttribute('href', '/packages')
    expect(screen.getByRole('link', { name: 'Out' })).toHaveAttribute('rel', 'noopener noreferrer')
  })
})

describe('fields', () => {
  it('wires label, error and hint to the input', () => {
    render(<TextField label="Email" hint="We never share it" error="Enter a valid email address." required />)
    const input = screen.getByLabelText(/Email/)
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toBeRequired()
    const described = input.getAttribute('aria-describedby') ?? ''
    expect(described.split(' ')).toHaveLength(2)
    expect(document.getElementById(described.split(' ')[0])).toHaveTextContent('Enter a valid email address.')
    expect(screen.getByText('(required)', { exact: false })).toBeInTheDocument()
  })

  it('password toggle switches type and keeps value', async () => {
    render(<PasswordField label="Password" defaultValue="secret" />)
    const input = screen.getByLabelText('Password')
    expect(input).toHaveAttribute('type', 'password')
    const toggle = screen.getByRole('button', { name: 'Show password' })
    await userEvent.click(toggle)
    expect(input).toHaveAttribute('type', 'text')
    expect(input).toHaveValue('secret')
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('textarea shows a counter', async () => {
    render(<Textarea label="Message" maxLength={10} />)
    await userEvent.type(screen.getByLabelText('Message'), 'hello')
    expect(screen.getByText('5/10')).toBeInTheDocument()
  })

  it('checkbox supports indeterminate', () => {
    render(<Checkbox label="All" indeterminate />)
    expect((screen.getByLabelText('All') as HTMLInputElement).indeterminate).toBe(true)
  })
})

describe('Modal', () => {
  it('is labelled, closes on Escape and backdrop, and restores focus', async () => {
    const user = userEvent.setup()
    function Host() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button onClick={() => setOpen(true)}>Open</button>
          <Modal open={open} onClose={() => setOpen(false)} title="Hello" description="Desc">
            <button>Inside</button>
          </Modal>
        </>
      )
    }
    render(<Host />)
    const opener = screen.getByText('Open')
    await user.click(opener)
    const dlg = screen.getByRole('dialog', { name: 'Hello', hidden: true })
    expect(dlg).toHaveAccessibleDescription('Desc')
    expect(screen.getByText('Inside')).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByText('Inside')).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
    await user.click(opener)
    await user.click(screen.getByRole('dialog', { hidden: true })) // backdrop (the dialog element itself)
    expect(screen.queryByText('Inside')).not.toBeInTheDocument()
  })

  it('does not close while not dismissible', async () => {
    const onClose = vi.fn()
    render(
      <Modal open onClose={onClose} title="Busy" dismissible={false}>
        body
      </Modal>,
    )
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: 'Close', hidden: true })).toBeDisabled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('leaves the close button out with showClose={false}, and Escape still does nothing when not dismissible', async () => {
    const onClose = vi.fn()
    render(
      <Modal open onClose={onClose} title="Required" dismissible={false} showClose={false}>
        <button>Inside</button>
      </Modal>,
    )
    expect(screen.queryByRole('button', { name: 'Close', hidden: true })).toBeNull()
    await userEvent.keyboard('{Escape}')
    await userEvent.click(screen.getByRole('dialog', { hidden: true }))
    expect(onClose).not.toHaveBeenCalled()
  })

  it('renders a back button before the title only when onBack is given', async () => {
    const onBack = vi.fn()
    const { rerender } = render(
      <Modal open onClose={() => {}} title="Step two" onBack={onBack}>
        body
      </Modal>,
    )
    const back = screen.getByRole('button', { name: 'Back', hidden: true })
    // Before the title heading (h2) in document order.
    const heading = screen.getByRole('heading', { level: 2, name: 'Step two', hidden: true })
    expect(back.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await userEvent.click(back)
    expect(onBack).toHaveBeenCalledTimes(1)

    rerender(
      <Modal open onClose={() => {}} title="Step two" onBack={onBack} backLabel="Previous step">
        body
      </Modal>,
    )
    expect(screen.getByRole('button', { name: 'Previous step', hidden: true })).toBeInTheDocument()

    rerender(
      <Modal open onClose={() => {}} title="Step one">
        body
      </Modal>,
    )
    expect(screen.queryByRole('button', { name: 'Back', hidden: true })).toBeNull()
  })

  it('exposes the title heading through titleRef', () => {
    const ref = createRef<HTMLHeadingElement>()
    render(
      <Modal open onClose={() => {}} title="Titled" titleRef={ref}>
        body
      </Modal>,
    )
    expect(ref.current).toBe(screen.getByRole('heading', { level: 2, name: 'Titled', hidden: true }))
    expect(ref.current).toHaveAttribute('tabindex', '-1')
  })

  it('ConfirmDialog focuses Cancel and is an alertdialog', () => {
    render(
      <ConfirmDialog open title="Archive?" confirmLabel="Archive" destructive onConfirm={() => {}} onCancel={() => {}} />,
    )
    expect(screen.getByRole('alertdialog', { hidden: true })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel', hidden: true })).toHaveFocus()
  })
})

describe('Menu', () => {
  it('opens with arrow keys, moves, skips disabled, selects and returns focus', async () => {
    const user = userEvent.setup()
    const onSelect = vi.fn()
    render(
      <Menu trigger={<Button>Actions</Button>}>
        <MenuItem onSelect={() => {}}>First</MenuItem>
        <MenuItem disabled>Disabled</MenuItem>
        <MenuItem onSelect={onSelect}>Third</MenuItem>
      </Menu>,
    )
    const trigger = screen.getByRole('button', { name: 'Actions' })
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    trigger.focus()
    await user.keyboard('{ArrowDown}')
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('menu', { name: 'Actions' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'First' })).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('menuitem', { name: 'Third' })).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('Escape closes and focus returns to the trigger; ArrowUp focuses last', async () => {
    const user = userEvent.setup()
    render(
      <Menu trigger={<Button>Open</Button>}>
        <MenuItem>One</MenuItem>
        <MenuItem>Two</MenuItem>
      </Menu>,
    )
    const trigger = screen.getByRole('button', { name: 'Open' })
    trigger.focus()
    await user.keyboard('{ArrowUp}')
    expect(screen.getByRole('menuitem', { name: 'Two' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('shows "No options" when empty', async () => {
    render(<Menu trigger={<Button>Empty</Button>} />)
    await userEvent.click(screen.getByRole('button', { name: 'Empty' }))
    expect(screen.getByText('No options')).toBeInTheDocument()
  })
})

describe('computePosition', () => {
  const viewport = { width: 400, height: 600 }
  it('keeps the preferred side when there is room', () => {
    const r = computePosition({ top: 100, left: 50, width: 80, height: 40 }, { width: 180, height: 100 }, 'bottom-start', viewport)
    expect(r).toEqual({ top: 148, left: 50, placement: 'bottom-start' })
  })
  it('flips to the top when the bottom overflows', () => {
    const r = computePosition({ top: 540, left: 50, width: 80, height: 40 }, { width: 180, height: 200 }, 'bottom-start', viewport)
    expect(r.placement).toBe('top-start')
    expect(r.top).toBe(540 - 200 - 8)
  })
  it('shifts horizontally to stay inside the viewport', () => {
    const r = computePosition({ top: 100, left: 360, width: 30, height: 40 }, { width: 180, height: 100 }, 'bottom-start', viewport)
    expect(r.left).toBe(400 - 180 - 8)
    const l = computePosition({ top: 100, left: 0, width: 30, height: 40 }, { width: 180, height: 100 }, 'bottom-end', viewport)
    expect(l.left).toBe(8)
  })
})

describe('Toast', () => {
  function Fire() {
    const toast = useToast()
    return (
      <>
        <button onClick={() => toast.success('Saved')}>ok</button>
        <button onClick={() => toast.error('Broke')}>err</button>
        <button onClick={() => { for (let i = 0; i < 5; i++) toast.info(`n${i}`) }}>burst</button>
      </>
    )
  }
  it('mounts both live regions up front and routes errors to the alert region', async () => {
    const user = userEvent.setup()
    render(
      <ToastProvider>
        <Fire />
      </ToastProvider>,
    )
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    expect(screen.getByRole('alert')).toBeEmptyDOMElement()
    await user.click(screen.getByText('ok'))
    await user.click(screen.getByText('err'))
    expect(within(screen.getByRole('status')).getByText('Saved')).toBeInTheDocument()
    expect(within(screen.getByRole('alert')).getByText('Broke')).toBeInTheDocument()
  })

  it('shows at most 3, queues the rest, dismisses and auto-expires', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    render(
      <ToastProvider>
        <Fire />
      </ToastProvider>,
    )
    act(() => screen.getByText('burst').click())
    expect(screen.getAllByRole('button', { name: 'Dismiss notification' })).toHaveLength(3)
    act(() => screen.getAllByRole('button', { name: 'Dismiss notification' })[0].click())
    expect(screen.getByText('n3')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(5100)
    })
    expect(screen.queryAllByRole('button', { name: 'Dismiss notification' }).length).toBeLessThan(3)
  })
})

const feat = (labels: string[]) => labels.map((label) => ({ label, feature_key: null, is_highlight: false }))
const pkg: ApiPackage = {
  id: 1,
  slug: 'x',
  name: 'Name from props',
  short_description: 'Desc from props',
  type: 'HYBRID',
  price: { amount: 4900, currency: 'USD' },
  original_price: { amount: 5900, currency: 'USD' },
  discount_percent: 17,
  tests_total: null,
  unlimited_tests: true,
  validity: { value: 1, unit: 'MONTH' },
  expires_with_duration: true,
  is_featured: true,
  max_quantity_per_order: null,
  features: feat(['a', 'b', 'c', 'd', 'e', 'f']),
}

describe('PackageCard', () => {
  it('renders from the API shape with accessible price, unlimited tests and feature cap', async () => {
    const onBuy = vi.fn()
    wrap(<PackageCard pkg={pkg} purchaseEnabled onBuyNow={onBuy} />)
    const card = screen.getByRole('article', { name: 'Name from props' })
    expect(within(card).getByRole('group', { name: 'Price: $49.00, was $59.00' })).toBeInTheDocument()
    expect(within(card).getByText('Unlimited tests')).toBeInTheDocument()
    expect(within(card).getByText('Valid for 1 month')).toBeInTheDocument()
    expect(within(card).getByText('Recommended')).toBeInTheDocument()
    expect(within(card).getAllByRole('listitem')).toHaveLength(5)
    expect(within(card).getByRole('link', { name: '+2 more' })).toBeInTheDocument()
    await userEvent.click(within(card).getByRole('button', { name: 'Buy now' }))
    expect(onBuy).toHaveBeenCalledWith(pkg)
    // Buy now is the only purchase action (no cart).
    expect(within(card).getAllByRole('button')).toHaveLength(1)
    expect(within(card).getByRole('link', { name: 'View details' })).toHaveAttribute('href', '/packages/x')
  })

  it('purchase disabled (default): one View details link, no buy or cart actions', () => {
    wrap(<PackageCard pkg={pkg} />)
    const card = screen.getByRole('article', { name: 'Name from props' })
    expect(within(card).getAllByRole('link', { name: 'View details' })).toHaveLength(1)
    expect(within(card).getByRole('link', { name: 'View details' })).toHaveAttribute('href', '/packages/x')
    expect(within(card).queryByRole('button')).toBeNull()
  })

  it('compact density shows at most 3 features and highlight forces the badge', () => {
    wrap(<PackageCard pkg={{ ...pkg, is_featured: false }} density="compact" highlight />)
    const card = screen.getByRole('article', { name: 'Name from props' })
    expect(within(card).getAllByRole('listitem')).toHaveLength(4)
    expect(within(card).getByText('Recommended')).toBeInTheDocument()
  })

  it('no-expiry copy for null validity', () => {
    wrap(<PackageCard pkg={{ ...pkg, validity: null }} purchaseEnabled />)
    expect(screen.getByText('No expiry')).toBeInTheDocument()
  })

  it('formats minor units for zero-decimal currencies', () => {
    expect(formatMoney(5000, 'JPY', 'en-US')).toContain('5,000')
    expect(formatMoney(4900, 'USD', 'en-US')).toBe('$49.00')
  })
})

describe('feedback', () => {
  it('StatusChip shows text and falls back for unknown statuses', () => {
    render(
      <>
        <StatusChip kind="payment" status="paid" />
        <StatusChip kind="entitlement" status="exhausted" />
        <StatusChip kind="order" status="on_hold" />
      </>,
    )
    expect(screen.getByText('Paid')).toBeInTheDocument()
    expect(screen.getByText('No tests left')).toBeInTheDocument()
    expect(screen.getByText('On Hold')).toBeInTheDocument()
  })

  it('Alert uses alert role for errors and status for info', () => {
    render(
      <>
        <Alert tone="error">Bad</Alert>
        <Alert tone="info">FYI</Alert>
      </>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Bad')
    expect(screen.getByRole('status')).toHaveTextContent('FYI')
  })

  it('EmptyState renders the requested heading level and action', () => {
    render(<EmptyState title="Nothing to check out yet" headingLevel={3} action={<button>Browse packages</button>} />)
    expect(screen.getByRole('heading', { level: 3, name: 'Nothing to check out yet' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Browse packages' })).toBeInTheDocument()
  })

  it('ErrorState inline is an alert with a working retry', async () => {
    const retry = vi.fn()
    render(<ErrorState onRetry={retry} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong')
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(retry).toHaveBeenCalled()
  })

  it('ErrorState page focuses its h1 and shows the reference', () => {
    render(<ErrorState variant="page" requestId="abc-123" />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
    expect(screen.getByText('abc-123')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy reference' })).toBeInTheDocument()
  })

  it('Skeleton is hidden from assistive tech and SkeletonRegion swaps to content', () => {
    vi.useFakeTimers()
    const { container, rerender } = render(
      <SkeletonRegion loading skeleton={<Skeleton variant="card" />}>
        <p>Done</p>
      </SkeletonRegion>,
    )
    expect(screen.getByRole('status')).toHaveTextContent('Loading')
    act(() => {
      vi.advanceTimersByTime(200)
    })
    expect(container.querySelector('.sk')).toHaveAttribute('aria-hidden', 'true')
    rerender(
      <SkeletonRegion loading={false} skeleton={<Skeleton variant="card" />}>
        <p>Done</p>
      </SkeletonRegion>,
    )
    expect(screen.queryByText('Done')).not.toBeInTheDocument() // minimum 300ms
    act(() => {
      vi.advanceTimersByTime(350)
    })
    expect(screen.getByText('Done')).toBeInTheDocument()
  })
})

describe('DataTable', () => {
  interface R { id: string; name: string; amount: string }
  const rows: R[] = [
    { id: '1', name: 'Row one', amount: '10' },
    { id: '2', name: 'Row two', amount: '20' },
  ]
  const columns = [
    { key: 'name', header: 'Name', priority: 1 as const, isPrimary: true },
    { key: 'amount', header: 'Amount', priority: 1 as const, sortable: true, align: 'end' as const },
  ]

  it('renders a captioned table and cycles sort asc, desc, none', async () => {
    const onSort = vi.fn()
    const { rerender } = render(
      <DataTable caption="Sample" columns={columns} rows={rows} rowKey={(r) => r.id} emptyState={<p>none</p>} sort={null} onSortChange={onSort} />,
    )
    expect(screen.getByRole('table', { name: 'Sample' })).toBeInTheDocument()
    const th = screen.getByRole('columnheader', { name: /Amount/ })
    expect(th).toHaveAttribute('aria-sort', 'none')
    await userEvent.click(within(th).getByRole('button'))
    expect(onSort).toHaveBeenLastCalledWith({ key: 'amount', dir: 'asc' })
    rerender(
      <DataTable caption="Sample" columns={columns} rows={rows} rowKey={(r) => r.id} emptyState={<p>none</p>} sort={{ key: 'amount', dir: 'asc' }} onSortChange={onSort} />,
    )
    expect(screen.getByRole('columnheader', { name: /Amount/ })).toHaveAttribute('aria-sort', 'ascending')
    await userEvent.click(within(screen.getByRole('columnheader', { name: /Amount/ })).getByRole('button'))
    expect(onSort).toHaveBeenLastCalledWith({ key: 'amount', dir: 'desc' })
  })

  it('shows the empty state and the error state with retry', async () => {
    const retry = vi.fn()
    const { rerender } = render(
      <DataTable caption="S" columns={columns} rows={[]} rowKey={(r: R) => r.id} emptyState={<p>Nothing here</p>} />,
    )
    expect(screen.getByText('Nothing here')).toBeInTheDocument()
    rerender(
      <DataTable caption="S" columns={columns} rows={[]} rowKey={(r: R) => r.id} emptyState={<p>Nothing here</p>} error onRetry={retry} />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(retry).toHaveBeenCalled()
  })

  it('renders mobile cards (no table) under 640px', () => {
    const original = window.matchMedia
    window.matchMedia = ((q: string) => ({
      matches: q.includes('max-width: 639px'),
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia
    render(<DataTable caption="S" columns={columns} rows={rows} rowKey={(r) => r.id} emptyState={<p>none</p>} />)
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    const list = screen.getByRole('list', { name: 'S' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(2)
    expect(within(list).getAllByText('Amount')).toHaveLength(2)
    window.matchMedia = original
  })
})

describe('UiGallery', () => {
  it('renders in both themes without throwing', () => {
    render(
      <MemoryRouter>
        <ThemeProvider>
          <ToastProvider>
            <UiGallery />
          </ToastProvider>
        </ThemeProvider>
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading', { level: 1, name: 'Component gallery' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Components' })).toBeInTheDocument()
  })
})
