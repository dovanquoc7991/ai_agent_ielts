import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Monitor, Smartphone } from 'lucide-react'
import { getSessions, queryKeys, revokeOtherSessions, revokeSession, type SessionInfo } from '../../../api'
import { Alert } from '../../../components/ui/Alert'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { ErrorState } from '../../../components/ui/ErrorState'
import { ConfirmDialog } from '../../../components/ui/Modal'
import { relativeText } from '../../../components/ui/RelativeTime'
import { Skeleton } from '../../../components/ui/Skeleton'
import { useToast } from '../../../components/ui/toastContext'

/** "Chrome on Windows" from a user-agent string (best effort; the API only sends the raw UA). */
export function describeDevice(ua: string | null): { label: string; mobile: boolean } {
  if (!ua) return { label: 'Unknown device', mobile: false }
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\/|Opera/.test(ua)
      ? 'Opera'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Chrome\//.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : null
  const os = /Windows/.test(ua)
    ? 'Windows'
    : /Android/.test(ua)
      ? 'Android'
      : /iPhone|iPad|iPod/.test(ua)
        ? 'iOS'
        : /Mac OS X|Macintosh/.test(ua)
          ? 'macOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : null
  const mobile = /Android|iPhone|iPod|Mobile/.test(ua)
  const label = browser && os ? `${browser} on ${os}` : (browser ?? os ?? 'Unknown device')
  return { label, mobile }
}

function sortSessions(list: SessionInfo[]): SessionInfo[] {
  return [...list].sort((a, b) => {
    if (a.current !== b.current) return a.current ? -1 : 1
    return (b.last_active_at ?? '').localeCompare(a.last_active_at ?? '')
  })
}

export function SessionsCard() {
  const queryClient = useQueryClient()
  const toast = useToast()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const query = useQuery({
    queryKey: queryKeys.me.sessions,
    queryFn: ({ signal }) => getSessions(signal).then((r) => r.data),
    staleTime: 0,
    refetchOnWindowFocus: true,
  })
  const [target, setTarget] = useState<SessionInfo | null>(null)
  const [confirmOthers, setConfirmOthers] = useState(false)

  const revokeOne = useMutation({
    mutationFn: (id: string) => revokeSession(id),
    onSuccess: async () => {
      setTarget(null)
      toast.success('Device signed out.')
      await queryClient.invalidateQueries({ queryKey: queryKeys.me.sessions })
      headingRef.current?.focus()
    },
    onError: () => {
      setTarget(null)
      toast.error('Could not sign out that device. Please try again.')
    },
  })

  const revokeOthers = useMutation({
    mutationFn: () => revokeOtherSessions(),
    onSuccess: async () => {
      setConfirmOthers(false)
      toast.success('Other devices signed out.')
      await queryClient.invalidateQueries({ queryKey: queryKeys.me.sessions })
    },
    onError: () => {
      setConfirmOthers(false)
      toast.error('Could not sign out other devices. Please try again.')
    },
  })

  const sessions = query.data ? sortSessions(query.data) : []
  const others = sessions.filter((s) => !s.current)
  const targetLabel = target ? describeDevice(target.user_agent).label : ''

  return (
    <Card as="section" aria-labelledby="ses-heading" padding="lg">
      <div className="pcard">
        <h2 id="ses-heading" ref={headingRef} tabIndex={-1}>
          Active sessions
        </h2>
        <p className="pcard__help">Devices where you are logged in. Sign out any you do not recognize.</p>
        {query.isPending ? (
          <div aria-busy="true" className="sessions">
            <Skeleton variant="rect" height={64} />
            <Skeleton variant="rect" height={64} />
          </div>
        ) : query.isError ? (
          <ErrorState variant="inline" retrying={query.isFetching} onRetry={() => void query.refetch()} />
        ) : (
          <>
            <ul className="sessions" role="list">
              {sessions.map((s) => {
                const { label, mobile } = describeDevice(s.user_agent)
                const Icon = mobile ? Smartphone : Monitor
                return (
                  <li key={s.id} className="session">
                    <div className="session__who">
                      <Icon size={24} aria-hidden="true" />
                      <div className="session__text">
                        <span className="session__label">{label}</span>
                        <span className="session__meta">
                          {s.ip_address ? `${s.ip_address} - ` : ''}
                          Last active{' '}
                          {s.last_active_at ? <time dateTime={s.last_active_at}>{relativeText(s.last_active_at)}</time> : 'unknown'}
                        </span>
                      </div>
                    </div>
                    {s.current ? (
                      <Badge tone="success">This device</Badge>
                    ) : (
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={`Sign out ${label}`}
                        onClick={() => setTarget(s)}
                      >
                        Sign out
                      </Button>
                    )}
                  </li>
                )
              })}
            </ul>
            {others.length > 0 ? (
              <div className="pcard__actions">
                <Button variant="secondary" onClick={() => setConfirmOthers(true)}>
                  Sign out other devices
                </Button>
              </div>
            ) : (
              <p className="pcard__help">No other active sessions.</p>
            )}
            {revokeOne.isError && <Alert tone="error">Could not sign out that device. Please try again.</Alert>}
          </>
        )}
      </div>

      <ConfirmDialog
        open={target !== null}
        title="Sign out this device?"
        description={`${targetLabel} will need to log in again.`}
        confirmLabel="Sign out"
        loading={revokeOne.isPending}
        onConfirm={() => target && revokeOne.mutate(target.id)}
        onCancel={() => setTarget(null)}
      />
      <ConfirmDialog
        open={confirmOthers}
        title="Sign out other devices?"
        description="You'll stay signed in here. Every other device will need to log in again."
        confirmLabel="Sign out other devices"
        destructive
        loading={revokeOthers.isPending}
        onConfirm={() => revokeOthers.mutate()}
        onCancel={() => setConfirmOthers(false)}
      />
    </Card>
  )
}
