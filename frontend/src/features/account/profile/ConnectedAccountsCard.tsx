import { useRef, type RefObject } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation } from 'react-router'
import {
  getSocialAccounts,
  queryKeys,
  SOCIAL_PROVIDER_NAMES,
  SOCIAL_PROVIDERS,
  socialRedirectUrl,
  unlinkSocialAccount,
  useSocialProviders,
  type SocialProvider,
} from '../../../api'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { ErrorState } from '../../../components/ui/ErrorState'
import { Skeleton } from '../../../components/ui/Skeleton'
import { useToast } from '../../../components/ui/toastContext'
import { useT } from '../../../i18n/i18nContext'
import { useAuth } from '../../auth/authContext'
import { ProviderMark } from '../../auth/SocialSignIn'

/**
 * Google / Facebook identities linked to this account (ADR-012). Lists the providers the server
 * has configured plus any already linked (a linked provider that is no longer configured can still
 * be disconnected, not connected). Hidden for admins (they sign in with a password only) and when
 * the list is empty. Connect is a full-page navigation that returns here; connect errors come back
 * as `?social_error=` (shown by the profile page).
 */
interface ConnectedAccountsCardProps {
  headingLevel?: 2 | 3 | 4
  /** Where focus goes after a disconnect (default: the card heading). */
  returnFocusRef?: RefObject<HTMLElement | null>
}

export function ConnectedAccountsCard(props: ConnectedAccountsCardProps) {
  const { user } = useAuth()
  if (!user || user.role === 'ADMIN') return null
  return <ConnectedAccountsList {...props} />
}

function ConnectedAccountsList({ headingLevel = 2, returnFocusRef }: ConnectedAccountsCardProps) {
  const Heading = `h${headingLevel}` as const
  const { t } = useT()
  const toast = useToast()
  const queryClient = useQueryClient()
  const { pathname } = useLocation()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const configured = useSocialProviders()
  const query = useQuery({
    queryKey: queryKeys.me.socialAccounts,
    queryFn: ({ signal }) => getSocialAccounts(signal).then((r) => r.data),
    staleTime: 0,
  })

  const unlink = useMutation({
    mutationFn: (provider: SocialProvider) => unlinkSocialAccount(provider),
    onSuccess: (_data, provider) => {
      toast.success(t('auth.social.connected.disconnected', { provider: SOCIAL_PROVIDER_NAMES[provider] }))
      const focusTarget = returnFocusRef?.current ?? headingRef.current
      focusTarget?.focus()
    },
    onError: (_err, provider) => {
      toast.error(t('auth.social.connected.disconnectFailed', { provider: SOCIAL_PROVIDER_NAMES[provider] }))
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.me.socialAccounts }),
  })

  const linkedAccounts = query.data ?? []
  const providers = SOCIAL_PROVIDERS.filter(
    (p) => configured.includes(p) || linkedAccounts.some((a) => a.provider === p),
  )
  // Nothing to offer or show: no configured provider and (as far as we know) nothing linked.
  if (providers.length === 0) return null

  return (
    <Card as="section" aria-labelledby="social-heading" padding="lg">
      <div className="pcard">
        <Heading id="social-heading" ref={headingRef} tabIndex={-1}>
          {t('auth.social.connected.title')}
        </Heading>
        <p className="pcard__help">{t('auth.social.connected.help')}</p>
        {query.isPending ? (
          <div aria-busy="true" className="sessions">
            {providers.map((p) => (
              <Skeleton key={p} variant="rect" height={64} />
            ))}
          </div>
        ) : query.isError ? (
          <ErrorState variant="inline" retrying={query.isFetching} onRetry={() => void query.refetch()} />
        ) : (
          <ul className="sessions" role="list">
            {providers.map((p) => {
              const linked = linkedAccounts.find((a) => a.provider === p)
              const name = SOCIAL_PROVIDER_NAMES[p]
              const busy = unlink.isPending && unlink.variables === p
              return (
                <li key={p} className="session">
                  <div className="session__who">
                    <ProviderMark provider={p} size={24} />
                    <div className="session__text">
                      <span className="session__label">{name}</span>
                      <span className="session__meta">
                        {linked
                          ? (linked.email ?? t('auth.social.connected.linked'))
                          : t('auth.social.connected.notConnected')}
                      </span>
                    </div>
                  </div>
                  {linked ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={busy}
                      disabled={unlink.isPending && !busy}
                      aria-label={t('auth.social.connected.disconnectLabel', { provider: name })}
                      onClick={() => unlink.mutate(p)}
                    >
                      {t('auth.social.connected.disconnect')}
                    </Button>
                  ) : configured.includes(p) ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      href={socialRedirectUrl(p, pathname)}
                      aria-label={t('auth.social.connected.connectLabel', { provider: name })}
                    >
                      {t('auth.social.connected.connect')}
                    </Button>
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}
        <p className="pcard__help">{t('auth.social.connected.hint')}</p>
      </div>
    </Card>
  )
}
