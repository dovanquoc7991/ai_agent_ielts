import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { polyfillDialog } from '../../test/helpers'
import { I18nProvider } from '../../i18n/I18nProvider'
import { Modal } from './Modal'

polyfillDialog()

describe('Modal cancel', () => {
  it('ignores the cancel of a file picker inside it, and still closes on its own', () => {
    const onClose = vi.fn()
    render(
      <I18nProvider>
        <Modal open onClose={onClose} title="Edit">
          <input type="file" aria-label="Photo" />
        </Modal>
      </I18nProvider>,
    )
    fireEvent(screen.getByLabelText('Photo'), new Event('cancel', { bubbles: true, cancelable: true }))
    expect(onClose).not.toHaveBeenCalled()
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
