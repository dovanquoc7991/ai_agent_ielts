import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Button, Menu, MenuItem, MenuSeparator } from './index'

afterEach(() => vi.restoreAllMocks())

function setup(extra?: { loading?: boolean }) {
  const onLog = vi.fn()
  const utils = render(
    <MemoryRouter>
      <button type="button">before</button>
      <Menu trigger={<Button>Account</Button>} loading={extra?.loading}>
        <MenuItem to="/dashboard">Dashboard</MenuItem>
        <MenuItem disabled>Billing</MenuItem>
        <MenuItem to="/profile">Profile</MenuItem>
        <MenuSeparator />
        <MenuItem onSelect={onLog}>Log out</MenuItem>
      </Menu>
      <button type="button">after</button>
    </MemoryRouter>,
  )
  const trigger = screen.getByRole('button', { name: 'Account' })
  return { ...utils, trigger, onLog, user: userEvent.setup() }
}

const item = (name: string) => screen.getByRole('menuitem', { name })

describe('Menu keyboard (WAI-ARIA menu button)', () => {
  it.each([['{Enter}'], [' '], ['{ArrowDown}']])('%s on the trigger opens and focuses the first item', async (key) => {
    const { trigger, user } = setup()
    trigger.focus()
    await user.keyboard(key)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(item('Dashboard')).toHaveFocus()
  })

  it('ArrowUp on the trigger opens and focuses the last item', async () => {
    const { trigger, user } = setup()
    trigger.focus()
    await user.keyboard('{ArrowUp}')
    expect(item('Log out')).toHaveFocus()
  })

  it('moves focus only after the panel is visible (browsers ignore focus() on hidden elements)', async () => {
    const seen: string[] = []
    const real = HTMLElement.prototype.focus
    vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (this: HTMLElement, o?: FocusOptions) {
      if (this.getAttribute('role') === 'menuitem') {
        seen.push(this.closest<HTMLElement>('[role="menu"]')?.style.visibility ?? 'none')
      }
      real.call(this, o)
    })
    const { trigger, user } = setup()
    trigger.focus()
    await user.keyboard('{Enter}')
    expect(seen.length).toBeGreaterThan(0)
    expect(seen.every((v) => v !== 'hidden')).toBe(true)
  })

  it('ArrowDown/ArrowUp wrap and skip disabled items; Home and End jump', async () => {
    const { trigger, user } = setup()
    trigger.focus()
    await user.keyboard('{Enter}')
    await user.keyboard('{ArrowDown}')
    expect(item('Profile')).toHaveFocus() // Billing is disabled
    await user.keyboard('{ArrowDown}')
    expect(item('Log out')).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(item('Dashboard')).toHaveFocus() // wraps
    await user.keyboard('{ArrowUp}')
    expect(item('Log out')).toHaveFocus() // wraps back
    await user.keyboard('{Home}')
    expect(item('Dashboard')).toHaveFocus()
    await user.keyboard('{End}')
    expect(item('Log out')).toHaveFocus()
  })

  it('Escape closes, sets aria-expanded=false and returns focus to the trigger', async () => {
    const { trigger, user } = setup()
    trigger.focus()
    await user.keyboard('{Enter}')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).toHaveFocus()
  })

  it('Tab closes the menu and moves on to the next control after the trigger', async () => {
    const { trigger, user } = setup()
    trigger.focus()
    await user.keyboard('{Enter}')
    await user.keyboard('{Tab}')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('button', { name: 'after' })).toHaveFocus()
  })

  it('Enter and Space activate the focused item and close the menu', async () => {
    const { trigger, onLog, user } = setup()
    trigger.focus()
    await user.keyboard('{End}') // ignored while closed
    await user.keyboard('{ArrowUp}')
    await user.keyboard('{Enter}')
    expect(onLog).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).toBeNull()
    expect(trigger).toHaveFocus()

    await user.keyboard('{ArrowUp}')
    await user.keyboard(' ')
    expect(onLog).toHaveBeenCalledTimes(2)
  })

  it('typeahead moves focus to the item starting with the typed letters', async () => {
    const { trigger, user } = setup()
    trigger.focus()
    await user.keyboard('{Enter}')
    await user.keyboard('l')
    expect(item('Log out')).toHaveFocus()
  })

  it('keeps focus inside the menu (on the panel) when there is nothing to select', async () => {
    const { trigger, user } = setup({ loading: true })
    trigger.focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('menu')).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(trigger).toHaveFocus()
  })

  it('Escape on the trigger closes an open menu', async () => {
    const { trigger, user } = setup()
    await user.click(trigger)
    trigger.focus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
  })
})
