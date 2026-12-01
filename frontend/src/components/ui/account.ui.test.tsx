import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { describeWait, formatClock } from '../../features/auth/throttle'
import { StatusChip } from './Badge'
import { Avatar, initials } from './Avatar'
import { FormErrorSummary } from './FormErrorSummary'
import { Meter } from './Meter'
import { passwordStrength, PasswordStrength } from './PasswordStrength'
import { relativeText, RelativeTime } from './RelativeTime'
import { TabPanel, Tabs } from './Tabs'

describe('Meter', () => {
  it('exposes role=meter with a text value', () => {
    render(<Meter remaining={14} total={20} />)
    const meter = screen.getByRole('meter', { name: 'Remaining tests' })
    expect(meter).toHaveAttribute('aria-valuemin', '0')
    expect(meter).toHaveAttribute('aria-valuemax', '20')
    expect(meter).toHaveAttribute('aria-valuenow', '14')
    expect(meter).toHaveAttribute('aria-valuetext', '14 of 20 tests left')
    expect(screen.getByText('14 of 20 tests left')).toBeInTheDocument()
  })

  it('flags running low at 20% or less and none left at 0', () => {
    const { rerender } = render(<Meter remaining={4} total={20} />)
    expect(screen.getByText('4 of 20 tests left (running low)')).toBeInTheDocument()
    rerender(<Meter remaining={0} total={20} />)
    expect(screen.getByText('No tests left')).toBeInTheDocument()
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '0')
  })

  it('renders text only for unlimited and nothing when unknown', () => {
    const { container, rerender } = render(<Meter remaining={null} total={null} unlimited />)
    expect(screen.getByText('Unlimited tests')).toBeInTheDocument()
    expect(screen.queryByRole('meter')).toBeNull()
    rerender(<Meter remaining={null} total={null} />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe('Tabs', () => {
  function Harness() {
    const [value, setValue] = useState('a')
    return (
      <>
        <Tabs
          ariaLabel="Demo"
          value={value}
          onChange={setValue}
          tabs={[
            { id: 'a', label: 'First', count: 2 },
            { id: 'b', label: 'Second' },
            { id: 'c', label: 'Third' },
          ]}
        />
        <TabPanel id={value}>Panel {value}</TabPanel>
      </>
    )
  }

  it('uses roving tabindex and arrow, Home and End keys', async () => {
    render(<Harness />)
    const first = screen.getByRole('tab', { name: 'First (2)' })
    expect(first).toHaveAttribute('aria-selected', 'true')
    expect(first).toHaveAttribute('tabindex', '0')
    expect(screen.getByRole('tab', { name: 'Second' })).toHaveAttribute('tabindex', '-1')
    first.focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: 'Second' })).toHaveFocus()
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Panel b')
    await userEvent.keyboard('{End}')
    expect(screen.getByRole('tab', { name: 'Third' })).toHaveFocus()
    await userEvent.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: 'First (2)' })).toHaveFocus()
    await userEvent.keyboard('{Home}')
    expect(screen.getByRole('tab', { name: 'First (2)' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', first.id)
  })

  it('only the selected tab has aria-controls, pointing at the rendered panel (F17)', async () => {
    render(<Harness />)
    const check = () => {
      const tabs = screen.getAllByRole('tab')
      const withControls = tabs.filter((t) => t.hasAttribute('aria-controls'))
      expect(withControls).toHaveLength(1)
      expect(withControls[0]).toHaveAttribute('aria-selected', 'true')
      expect(withControls[0].getAttribute('aria-controls')).toBe(screen.getByRole('tabpanel').id)
    }
    check()
    await userEvent.click(screen.getByRole('tab', { name: 'Third' }))
    check()
  })
})

describe('FormErrorSummary', () => {
  it('renders only for two or more errors and links to fields', async () => {
    const { rerender } = render(
      <>
        <input id="f1" aria-label="one" />
        <FormErrorSummary errors={[{ fieldId: 'f1', message: 'Fix one' }]} />
      </>,
    )
    expect(screen.queryByText('Please fix the following')).toBeNull()
    rerender(
      <>
        <input id="f1" aria-label="one" />
        <input id="f2" aria-label="two" />
        <FormErrorSummary
          errors={[
            { fieldId: 'f1', message: 'Fix one' },
            { fieldId: 'f2', message: 'Fix two' },
          ]}
        />
      </>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Please fix the following')
    await userEvent.click(screen.getByRole('link', { name: 'Fix two' }))
    expect(screen.getByLabelText('two')).toHaveFocus()
  })
})

describe('PasswordStrength', () => {
  it('follows the spec levels', () => {
    expect(passwordStrength('abc').level).toBe('Too short')
    expect(passwordStrength('abcdefghij').level).toBe('Fair')
    expect(passwordStrength('abcdefghijkl1').level).toBe('Good')
    expect(passwordStrength('Abcdefghijk1').level).toBe('Strong')
    expect(passwordStrength('abcdefghijklmnop').level).toBe('Strong')
    // equal to the email local part: capped at Fair
    expect(passwordStrength('abcdefghijklmnop', 'abcdefghijklmnop@x.test').level).toBe('Fair')
  })

  it('renders nothing before typing, hides the bar from assistive tech and never blocks', () => {
    const { container, rerender } = render(<PasswordStrength value="" />)
    expect(container).toBeEmptyDOMElement()
    rerender(<PasswordStrength value="abc" checklist />)
    expect(screen.getByText('Password strength: Too short')).toBeInTheDocument()
    expect(container.querySelector('.strength__bar')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getByText('At least 10 characters')).toBeInTheDocument()
    expect(screen.getByText(', not met')).toBeInTheDocument()
  })
})

describe('RelativeTime and Avatar', () => {
  it('prints the absolute date and a relative phrase', () => {
    const now = Date.parse('2026-11-28T10:00:00Z')
    expect(relativeText('2026-12-22T10:00:00Z', now, 'en')).toBe('in 24 days')
    expect(relativeText('2026-11-25T10:00:00Z', now, 'en')).toBe('3 days ago')
    expect(relativeText('2026-11-28T10:00:20Z', now, 'en')).toBe('now')
    expect(relativeText('2027-03-12T10:00:00Z', now, 'en')).toBe('in 3 months')
    render(<RelativeTime iso="2099-01-01T00:00:00+00:00" showRelative />)
    const time = document.querySelector('time')
    expect(time).toHaveAttribute('datetime', '2099-01-01T00:00:00+00:00')
    expect(time?.textContent).toMatch(/2098|2099/)
  })

  it('computes initials, max two letters', () => {
    expect(initials('Ann Lee')).toBe('AL')
    expect(initials('ann')).toBe('A')
    expect(initials('Jean Claude Van Damme')).toBe('JD')
    const { container } = render(<Avatar name="Ann Lee" />)
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true')
  })

  it('shows the chosen emoji instead of initials, decorative, and falls back to initials', () => {
    const { container, rerender } = render(<Avatar name="Ann Lee" emoji="fox" size={64} />)
    const root = container.firstChild as HTMLElement
    expect(root).toHaveAttribute('aria-hidden', 'true')
    const img = root.querySelector('img')
    expect(img).not.toBeNull()
    expect(img).toHaveAttribute('alt', '')
    // About 60% of the avatar size.
    expect(img).toHaveAttribute('width', '38')
    expect(root).not.toHaveTextContent('AL')

    rerender(<Avatar name="Ann Lee" emoji={null} />)
    expect((container.firstChild as HTMLElement).querySelector('img')).toBeNull()
    expect(container.firstChild).toHaveTextContent('AL')

    // An unknown value from an older or newer API shows the initials.
    rerender(<Avatar name="Ann Lee" emoji={'dragon' as never} />)
    expect((container.firstChild as HTMLElement).querySelector('img')).toBeNull()
    expect(container.firstChild).toHaveTextContent('AL')
  })
})

describe('StatusChip additions', () => {
  it('maps entitlement and order states from the API (case-insensitive)', () => {
    render(
      <>
        <StatusChip kind="entitlement" status="SCHEDULED" />
        <StatusChip kind="entitlement" status="SUSPENDED" />
        <StatusChip kind="entitlement" status="REVOKED" />
        <StatusChip kind="entitlement" status="EXHAUSTED" />
        <StatusChip kind="order" status="CONFIRMED" />
        <StatusChip kind="payment" status="PAID" />
      </>,
    )
    for (const label of ['Queued', 'Suspended', 'Revoked', 'No tests left', 'Confirmed', 'Paid']) {
      expect(screen.getByText(label)).toBeInTheDocument()
    }
  })
})

describe('throttle copy', () => {
  it('describes waits and clocks', () => {
    expect(describeWait(42)).toBe('42 seconds')
    expect(describeWait(1)).toBe('1 second')
    expect(describeWait(61)).toBe('about 2 minutes')
    expect(describeWait(60)).toBe('about 1 minute')
    expect(formatClock(75)).toBe('1:15')
    expect(formatClock(5)).toBe('0:05')
  })
})
