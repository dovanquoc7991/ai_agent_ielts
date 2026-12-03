import { useState } from 'react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../i18n/I18nProvider'
import { polyfillDialog } from '../../test/helpers'
import { ThemeProvider } from '../../theme'
import { OptionsDialog } from './OptionsDialog'
import { DEFAULT_DISPLAY, type DisplaySettings } from './logic/display'

function Harness({ onDisplay, onSubmission = () => {} }: { onDisplay: (next: DisplaySettings) => void; onSubmission?: () => void }) {
  const [open, setOpen] = useState(false)
  const [display, setDisplay] = useState<DisplaySettings>(DEFAULT_DISPLAY)
  return (
    <ThemeProvider>
      <I18nProvider>
        <button type="button" onClick={() => setOpen(true)}>
          Menu
        </button>
        <OptionsDialog
          open={open}
          onClose={() => setOpen(false)}
          display={display}
          onDisplay={(patch) => {
            const next = { ...display, ...patch }
            setDisplay(next)
            onDisplay(next)
          }}
          onSubmission={onSubmission}
          onHelp={() => {}}
          onExit={() => {}}
        />
      </I18nProvider>
    </ThemeProvider>
  )
}

beforeEach(() => {
  polyfillDialog()
  window.localStorage.clear()
})

describe('Options panel', () => {
  it('starts at the list, and the first control has the focus', async () => {
    const user = userEvent.setup()
    render(<Harness onDisplay={() => {}} />)
    await user.click(screen.getByRole('button', { name: 'Menu' }))
    const dialog = await screen.findByRole('dialog', { name: 'Options' })
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Go to submission page' })).toHaveFocus())
  })

  it('has the current contrast checked and moves the choice with the arrow keys', async () => {
    const user = userEvent.setup()
    const seen: DisplaySettings[] = []
    render(<Harness onDisplay={(next) => seen.push(next)} />)
    await user.click(screen.getByRole('button', { name: 'Menu' }))
    await user.click(await screen.findByRole('button', { name: 'Contrast' }))
    const dialog = await screen.findByRole('dialog', { name: 'Contrast' })
    const radios = within(dialog).getAllByRole('radio')
    expect(radios.map((r) => (r as HTMLInputElement).labels?.[0]?.textContent)).toEqual(['Black on white', 'White on black', 'Yellow on black'])
    await waitFor(() => expect(radios[0]).toHaveFocus())
    expect(radios[0]).toBeChecked()
    await user.keyboard('{ArrowDown}')
    expect(radios[1]).toBeChecked()
    expect(seen.at(-1)).toEqual({ contrast: 'whiteOnBlack', textSize: 'regular' })
    await user.keyboard('{ArrowDown}')
    expect(seen.at(-1)).toEqual({ contrast: 'yellowOnBlack', textSize: 'regular' })
  })

  it('chooses a text size and keeps the contrast', async () => {
    const user = userEvent.setup()
    const seen: DisplaySettings[] = []
    render(<Harness onDisplay={(next) => seen.push(next)} />)
    await user.click(screen.getByRole('button', { name: 'Menu' }))
    await user.click(await screen.findByRole('button', { name: 'Text size' }))
    const dialog = await screen.findByRole('dialog', { name: 'Text size' })
    expect(within(dialog).getByRole('radio', { name: 'Regular' })).toBeChecked()
    await user.click(within(dialog).getByRole('radio', { name: 'Extra large' }))
    expect(seen.at(-1)).toEqual({ contrast: 'default', textSize: 'xlarge' })
    expect(within(dialog).getByRole('radio', { name: 'Extra large' })).toBeChecked()
  })

  it('goes back to the list from a sub-screen and always reopens at the list', async () => {
    const user = userEvent.setup()
    render(<Harness onDisplay={() => {}} />)
    await user.click(screen.getByRole('button', { name: 'Menu' }))
    await user.click(await screen.findByRole('button', { name: 'Text size' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Text size' })).getByRole('button', { name: 'Back' }))
    expect(await screen.findByRole('dialog', { name: 'Options' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Options' })).toBeNull())
    await user.click(screen.getByRole('button', { name: 'Menu' }))
    expect(await screen.findByRole('dialog', { name: 'Options' })).toBeInTheDocument()
  })

  it('closes and opens the submission page from its primary row', async () => {
    const user = userEvent.setup()
    const onSubmission = vi.fn()
    render(<Harness onDisplay={() => {}} onSubmission={onSubmission} />)
    await user.click(screen.getByRole('button', { name: 'Menu' }))
    await user.click(await screen.findByRole('button', { name: 'Go to submission page' }))
    expect(onSubmission).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Options' })).toBeNull())
  })
})
