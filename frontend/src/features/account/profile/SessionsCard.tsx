import { useRef, useState, type RefObject } from 'react'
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
import { useT } from '../../../i18n/i18nContext'
import type { Translate } from '../../../i18n/types'

/** "Chrome on Windows" from a user-agent string (best effort; the API only sends the raw UA). */
export function describeDevice(ua: string | null, t: Translate): { label: string; mobile: boolean } {
  if (!ua) return { label: t('profile.sessionsCard.unknownDevice'), mobile: false }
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
  const label =
    browser && os
      ? t('profile.sessionsCard.device', { browser, os })
      : (browser ?? os ?? t('profile.sessionsCard.unknownDevice'))
  return { label, mobile }
}

function sortSessions(list: SessionInfo[]): SessionInfo[] {
  return [...list].sort((a, b) => {
    if (a.current !== b.current) return a.current ? -1 : 1
    return (b.last_active_at ?? '').localeCompare(a.last_active_at ?? '')
  })
}

interface SessionsCardProps {
  headingLevel?: 2 | 3 | 4
  /** Where focus goes after a device is signed out (default: the card heading). */
  returnFocusRef?: RefObject<HTMLElement | null>
}

export function SessionsCard({ headingLevel = 2, returnFocusRef }: SessionsCardProps) {
  const Heading = `h${headingLevel}` as const
  const { t } = useT()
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
      toast.success(t('profile.sessionsCard.signedOut'))
      await queryClient.invalidateQueries({ queryKey: queryKeys.me.sessions })
      const focusTarget = returnFocusRef?.current ?? headingRef.current
      focusTarget?.focus()
    },
    onError: () => {
      setTarget(null)
      toast.error(t('profile.sessionsCard.signOutFailed'))
    },
  })

  const revokeOthers = useMutation({
    mutationFn: () => revokeOtherSessions(),
    onSuccess: async () => {
      setConfirmOthers(false)
      toast.success(t('profile.sessionsCard.othersSignedOut'))
      await queryClient.invalidateQueries({ queryKey: queryKeys.me.sessions })
    },
    onError: () => {
      setConfirmOthers(false)
      toast.error(t('profile.sessionsCard.othersFailed'))
    },
  })

  const sessions = query.data ? sortSessions(query.data) : []
  const others = sessions.filter((s) => !s.current)
  const targetLabel = target ? describeDevice(target.user_agent, t).label : ''

  return (
    <Card as="section" aria-labelledby="ses-heading" padding="lg">
      <div className="pcard">
        <Heading id="ses-heading" ref={headingRef} tabIndex={-1}>
          {t('profile.sessionsCard.title')}
        </Heading>
        <p className="pcard__help">{t('profile.sessionsCard.help')}</p>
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
                const { label, mobile } = describeDevice(s.user_agent, t)
                const Icon = mobile ? Smartphone : Monitor
                return (
                  <li key={s.id} className="session">
                    <div className="session__who">
                      <Icon size={24} aria-hidden="true" />
                      <div className="session__text">
                        <span className="session__label">{label}</span>
                        <span className="session__meta">
                          {s.ip_address ? `${s.ip_address} - ` : ''}
                          {s.last_active_at ? (
                            <time dateTime={s.last_active_at}>
                              {t('profile.sessionsCard.lastActive', { time: relativeText(s.last_active_at) })}
                            </time>
                          ) : (
                            t('profile.sessionsCard.lastActiveUnknown')
                          )}
                        </span>
                      </div>
                    </div>
                    {s.current ? (
                      <Badge tone="success">{t('profile.sessionsCard.thisDevice')}</Badge>
                    ) : (
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={t('profile.sessionsCard.signOutLabel', { device: label })}
                        onClick={() => setTarget(s)}
                      >
                        {t('profile.sessionsCard.signOut')}
                      </Button>
                    )}
                  </li>
                )
              })}
            </ul>
            {others.length > 0 ? (
              <div className="pcard__actions">
                <Button variant="secondary" onClick={() => setConfirmOthers(true)}>
                  {t('profile.sessionsCard.signOutOthers')}
                </Button>
              </div>
            ) : (
              <p className="pcard__help">{t('profile.sessionsCard.noOthers')}</p>
            )}
            {revokeOne.isError && <Alert tone="error">{t('profile.sessionsCard.signOutFailed')}</Alert>}
          </>
        )}
      </div>

      <ConfirmDialog
        open={target !== null}
        title={t('profile.sessionsCard.confirmOneTitle')}
        description={t('profile.sessionsCard.confirmOneDescription', { device: targetLabel })}
        confirmLabel={t('profile.sessionsCard.signOut')}
        loading={revokeOne.isPending}
        onConfirm={() => target && revokeOne.mutate(target.id)}
        onCancel={() => setTarget(null)}
      />
      <ConfirmDialog
        open={confirmOthers}
        title={t('profile.sessionsCard.confirmOthersTitle')}
        description={t('profile.sessionsCard.confirmOthersDescription')}
        confirmLabel={t('profile.sessionsCard.signOutOthers')}
        destructive
        loading={revokeOthers.isPending}
        onConfirm={() => revokeOthers.mutate()}
        onCancel={() => setConfirmOthers(false)}
      />
    </Card>
  )
}
