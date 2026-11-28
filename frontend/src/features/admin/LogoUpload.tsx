import { useRef, useState } from 'react'
import { isApiError, removeLogo, uploadLogo } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/Modal'
import { fieldErrors, useAdminMutation } from './useAdminMutation'

export const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp']
/** Matches the server default LOGO_MAX_KB=2048; the server stays authoritative. */
export const LOGO_MAX_BYTES = 2048 * 1024

/** Client-side pre-check (type and size). Returns an error message or null. */
export function validateLogoFile(file: { type: string; size: number }): string | null {
  if (!LOGO_TYPES.includes(file.type)) return 'Use a PNG, JPG or WebP image.'
  if (file.size > LOGO_MAX_BYTES) return 'Image must be 2 MB or smaller.'
  return null
}

export function LogoUpload({ logoUrl }: { logoUrl: string | null }) {
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirmRemove, setConfirmRemove] = useState(false)

  const upload = useAdminMutation((file: File) => uploadLogo(file), {
    public: true,
    success: 'Logo updated.',
    onError: (err) => {
      const msg = fieldErrors(err).logo
      if (msg) setError(msg)
      else if (isApiError(err) && err.status === 422) setError(err.message)
    },
  })
  const remove = useAdminMutation(() => removeLogo(), {
    public: true,
    success: 'Logo removed.',
    onSuccess: () => setConfirmRemove(false),
  })

  const onPick = (file: File | undefined) => {
    setError(null)
    if (!file) return
    const problem = validateLogoFile(file)
    if (problem) {
      setError(problem)
      if (input.current) input.current.value = ''
      return
    }
    upload.mutate(file)
    // Clear so picking the same file again fires a new change event.
    if (input.current) input.current.value = ''
  }

  return (
    <div className="stack">
      <h3>Logo</h3>
      {logoUrl ? (
        <div className="adm-logo">
          <img src={logoUrl} alt="Current logo" />
        </div>
      ) : (
        <p className="adm-note">No logo. The site name is shown.</p>
      )}
      <p className="adm-note">PNG, JPG or WebP. Max 2 MB, 16 to 4096 px per side. Recommended height 64px.</p>
      {error && (
        <Alert tone="error" role="alert">
          {error}
        </Alert>
      )}
      <div className="adm-actions">
        <input
          ref={input}
          id="logo-file"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="visually-hidden"
          onChange={(e) => onPick(e.target.files?.[0])}
        />
        <Button variant="secondary" loading={upload.isPending} disabled={upload.throttle.locked} onClick={() => input.current?.click()}>
          Choose image
        </Button>
        {logoUrl && (
          <Button variant="ghost" onClick={() => setConfirmRemove(true)}>
            Remove logo
          </Button>
        )}
        <span className="visually-hidden" role="status" aria-live="polite">
          {upload.isPending ? 'Uploading logo' : ''}
        </span>
      </div>
      <ConfirmDialog
        open={confirmRemove}
        title="Remove the logo?"
        description="The site name will be shown instead."
        confirmLabel="Remove logo"
        destructive
        loading={remove.isPending}
        onCancel={() => setConfirmRemove(false)}
        onConfirm={() => remove.mutate(undefined, { onError: () => setConfirmRemove(false) })}
      />
    </div>
  )
}
