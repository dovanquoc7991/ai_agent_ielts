import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MediaFrame } from './MediaFrame'

const media = { webm: '/home/a.webm', mp4: '/home/a.mp4', poster: '/home/a.webp' }
const originalMatchMedia = window.matchMedia

function mockReducedMotion() {
  window.matchMedia = ((query: string) => ({
    matches: query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia
}

afterEach(() => {
  window.matchMedia = originalMatchMedia
  vi.restoreAllMocks()
})

describe('MediaFrame', () => {
  it('draws a labelled placeholder while there is no recording', () => {
    render(<MediaFrame media={null} label="The exam screen" />)
    expect(screen.getByRole('img', { name: 'The exam screen' })).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('is a muted, looping, lazily loaded video that can be paused', async () => {
    render(<MediaFrame media={media} label="The exam screen" />)
    const video = document.querySelector('video')!
    expect(video).toHaveAttribute('preload', 'none')
    expect(video).toHaveAttribute('poster', media.poster)
    expect(video.loop).toBe(true)
    expect(video.muted).toBe(true)
    await userEvent.click(screen.getByRole('button', { name: 'Pause' }))
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
  })

  it('seeks once the length is known', () => {
    render(<MediaFrame media={media} label="The exam screen" />)
    const video = document.querySelector('video')!
    const seek = screen.getByRole('slider', { name: 'Seek' })
    expect(seek).toBeDisabled()
    Object.defineProperty(video, 'duration', { value: 75, configurable: true })
    fireEvent.loadedMetadata(video)
    expect(seek).toBeEnabled()
    fireEvent.change(seek, { target: { value: '65' } })
    expect(video.currentTime).toBe(65)
    expect(seek).toHaveAttribute('aria-valuetext', '1:05 / 1:15')
  })

  it('goes full screen with its controls and back', async () => {
    render(<MediaFrame media={media} label="The exam screen" />)
    const frame = document.querySelector<HTMLElement>('.media')!
    const request = vi.fn().mockResolvedValue(undefined)
    const exit = vi.fn().mockResolvedValue(undefined)
    frame.requestFullscreen = request
    document.exitFullscreen = exit
    await userEvent.click(screen.getByRole('button', { name: 'Full screen' }))
    expect(request).toHaveBeenCalled()
    Object.defineProperty(document, 'fullscreenElement', { value: frame, configurable: true })
    act(() => void document.dispatchEvent(new Event('fullscreenchange')))
    await userEvent.click(screen.getByRole('button', { name: 'Exit full screen' }))
    expect(exit).toHaveBeenCalled()
    Object.defineProperty(document, 'fullscreenElement', { value: null, configurable: true })
  })

  it('does not start by itself under reduced motion', () => {
    mockReducedMotion()
    const play = vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockResolvedValue()
    render(<MediaFrame media={media} label="The exam screen" />)
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
    expect(play).not.toHaveBeenCalled()
  })
})
