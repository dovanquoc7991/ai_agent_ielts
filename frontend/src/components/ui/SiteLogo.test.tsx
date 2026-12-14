import { render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { ThemeContext, type ThemeContextValue } from '../../theme/themeContext'
import { SiteLogo } from './SiteLogo'

const site = vi.hoisted(() => ({ uploaded: undefined as string | undefined }))
vi.mock('../../layouts/siteInfo', async (orig) => ({
  ...(await orig<typeof import('../../layouts/siteInfo')>()),
  useSiteInfo: () => ({ uploadedLogoSrc: site.uploaded }),
}))

function renderLogo(ui: ReactNode, resolved: 'light' | 'dark' = 'light') {
  const theme = { resolved } as ThemeContextValue
  const { container } = render(
    <QueryClientProvider client={new QueryClient()}>
      <ThemeContext.Provider value={theme}>{ui}</ThemeContext.Provider>
    </QueryClientProvider>,
  )
  return container.querySelector('img') as HTMLImageElement
}

describe('SiteLogo', () => {
  it('shows the light full logo as a decorative image', () => {
    site.uploaded = undefined
    const img = renderLogo(<SiteLogo />)
    expect(img).toHaveAttribute('src', '/brand/ttr-logo-full.png')
    expect(img).toHaveAttribute('alt', '')
  })

  it('shows the dark full logo in the dark theme', () => {
    site.uploaded = undefined
    expect(renderLogo(<SiteLogo />, 'dark')).toHaveAttribute('src', '/brand/ttr-logo-full-dark.png')
  })

  it('shows the square mark for the mark variant', () => {
    site.uploaded = undefined
    expect(renderLogo(<SiteLogo variant="mark" />, 'dark')).toHaveAttribute('src', '/brand/ttr-logo-mark.png')
  })

  it('uses an uploaded logo as is for every variant and theme', () => {
    site.uploaded = 'https://cdn.test/logo.png'
    const img = renderLogo(<SiteLogo variant="mark" />, 'dark')
    expect(img).toHaveAttribute('src', 'https://cdn.test/logo.png')
    expect(img).toHaveClass('site-logo--uploaded')
  })
})
