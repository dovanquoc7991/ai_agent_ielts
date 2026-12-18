import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { RefreshCw, ShieldCheck, Trash2 } from 'lucide-react'
import {
  addAiKey,
  getAiSettings,
  listAiModels,
  removeAiKey,
  testAiSettings,
  updateAiSettings,
  type AdminAiSettings,
  type AiModelsResult,
  type AiNumberField,
  type AiProvider,
  type AiProviderId,
  type AiProviderInfo,
  type AiSettingsUpdate,
  type AiTestErrorCode,
  type AiTestResult,
} from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog } from '../../components/ui/Modal'
import { Skeleton } from '../../components/ui/Skeleton'
import { Select, Switch, TextField, Textarea } from '../../components/ui/fields'
import { adminKeys } from '../../features/admin/keys'
import { AdminPageHeader, AdminSeo, AiDetail } from '../../features/admin/ui'
import { fieldErrors, useAdminMutation } from '../../features/admin/useAdminMutation'
import { LoadError } from '../../features/exams/shared'
import { useT } from '../../i18n/i18nContext'
import type { MessageKey } from '../../i18n/types'
import '../pages.css'

/** The numeric settings and the ranges the server accepts. */
const NUMBERS = [
  { key: 'monthly_user_limit', min: 0, max: 100_000 },
  { key: 'monthly_global_cap', min: 0, max: 10_000_000 },
  { key: 'rate_per_minute', min: 1, max: 600 },
] as const satisfies readonly { key: AiNumberField; min: number; max: number }[]

/** Keys are free-form (any charset); the server accepts non-empty, whitespace-free values up to 4096 characters. */
const KEY_MAX = 4096
const MODEL_PATTERN = /^[A-Za-z0-9._:/-]{1,100}$/
const BASE_URL_MAX = 255
const PROMPT_MAX = 2000

const ERROR_KEY: Record<AiTestErrorCode, MessageKey> = {
  provider_not_configured: 'adminAi.test.provider_not_configured',
  provider_timeout: 'adminAi.test.provider_timeout',
  provider_rate_limited: 'adminAi.test.provider_rate_limited',
  provider_unavailable: 'adminAi.test.provider_unavailable',
  provider_rejected: 'adminAi.test.provider_rejected',
  provider_blocked: 'adminAi.test.provider_blocked',
  invalid_output: 'adminAi.test.invalid_output',
  provider_connection_failed: 'adminAi.test.provider_connection_failed',
  provider_model_not_found: 'adminAi.test.provider_model_not_found',
  provider_error: 'adminAi.test.provider_error',
}

const noError = (errors: Record<string, string>, key: string) => errors[key] || undefined

/** Card 1: active provider, write-only API keys (several per provider, tried in order) and base URL for the custom provider. */
function ProviderCard({ settings, info }: { settings: AdminAiSettings; info: AiProviderInfo | undefined }) {
  const { t } = useT()
  const [apiKey, setApiKey] = useState('')
  const [baseUrl, setBaseUrl] = useState(info?.base_url ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [removeId, setRemoveId] = useState<string | null>(null)

  const switchProvider = useAdminMutation((body: AiSettingsUpdate) => updateAiSettings(body), {
    onError: (err) => setErrors(fieldErrors(err)),
  })
  // Saves a changed base URL first, then adds the key (if any).
  const saveKey = useAdminMutation(
    async ({ id, url, key }: { id: AiProviderId; url: string | null; key: string }) => {
      if (url !== null) await updateAiSettings({ providers: { [id]: { base_url: url } } })
      return key === '' ? null : addAiKey(id, key)
    },
    {
      success: t('adminAi.key.saved'),
      onSuccess: () => {
        setErrors({})
        setApiKey('')
      },
      onError: (err) => setErrors(fieldErrors(err)),
    },
  )
  const remove = useAdminMutation(({ id, keyId }: { id: AiProviderId; keyId: string }) => removeAiKey(id, keyId), {
    success: t('adminAi.key.removed'),
    onSuccess: () => setRemoveId(null),
    onError: () => setRemoveId(null),
  })

  const custom = info?.custom_model === true
  const trimmedKey = apiKey.trim()
  const keyReason = /\s/.test(trimmedKey) ? t('adminAi.key.invalid') : trimmedKey.length > KEY_MAX ? t('adminAi.key.tooLong', { max: KEY_MAX }) : null
  const url = baseUrl.trim()
  const urlChanged = custom && url !== (info?.base_url ?? '')
  const urlReason = !custom || url === '' ? null : !/^https:\/\/\S+$/i.test(url) ? t('adminAi.baseUrl.invalid') : url.length > BASE_URL_MAX ? t('adminAi.baseUrl.tooLong', { max: BASE_URL_MAX }) : null
  const canSave = info !== undefined && keyReason === null && urlReason === null && (trimmedKey !== '' || (urlChanged && url !== ''))
  const emptyHint = trimmedKey === '' && !urlChanged ? t('adminAi.key.hintEmpty') : undefined

  const submit = () => {
    if (info && canSave) saveKey.mutate({ id: info.id, url: urlChanged && url !== '' ? url : null, key: trimmedKey })
  }

  return (
    <Card as="section" padding="lg" aria-labelledby="adm-ai-provider" className="stack">
      <h2 id="adm-ai-provider">{t('adminAi.provider.title')}</h2>
      <Select
        label={t('adminAi.provider.label')}
        value={settings.active_provider}
        disabled={switchProvider.isPending}
        onChange={(e) => switchProvider.mutate({ active_provider: e.target.value as AiProvider })}
        error={noError(errors, 'active_provider')}
        hint={t('adminAi.provider.hint')}
        options={[
          ...settings.providers.map((p) => ({ value: p.id, label: p.label })),
          ...(info === undefined ? [{ value: 'fake', label: t('adminAi.provider.fake') }] : []),
        ]}
      />
      {info === undefined ? (
        <Alert tone="info">{t('adminAi.provider.fakeActive')}</Alert>
      ) : (
        <>
          {custom && (
            <TextField
              type="url"
              label={t('adminAi.baseUrl.label')}
              hint={t('adminAi.baseUrl.hint')}
              value={baseUrl}
              error={urlReason ?? noError(errors, `providers.${info.id}.base_url`)}
              onChange={(e) => {
                setBaseUrl(e.target.value)
                setErrors({})
              }}
            />
          )}
          <div className="adm-ai__inline">
            <TextField
              type="password"
              autoComplete="new-password"
              label={t('adminAi.key.label', { provider: info.label })}
              placeholder={t('adminAi.key.placeholder')}
              hint={emptyHint}
              value={apiKey}
              error={keyReason ?? noError(errors, 'key') ?? noError(errors, `providers.${info.id}.api_key`)}
              onChange={(e) => {
                setApiKey(e.target.value)
                setErrors({})
              }}
            />
            <Button type="button" variant="primary" className="adm-ai__inline-btn" loading={saveKey.isPending} disabled={!canSave || saveKey.throttle.locked} onClick={submit}>
              {t('adminAi.key.save')}
            </Button>
          </div>
          {info.keys.map((k, i) => (
            <div key={k.id} className="adm-ai__saved">
              <span>
                {t('adminAi.key.savedRow', { n: i + 1 })} <span className="adm-code">{k.masked}</span>
              </span>
              <Button type="button" variant="ghost" iconOnly aria-label={t('adminAi.key.remove', { n: i + 1 })} leftIcon={<Trash2 size={16} />} disabled={remove.isPending} onClick={() => setRemoveId(k.id)} />
            </div>
          ))}
          {info.keys.length > 1 && <p className="adm-note">{t('adminAi.key.order')}</p>}
          {info.source === 'environment' && <p className="adm-note">{t('adminAi.key.environment')}</p>}
          {info.key_count === 0 && <p className="adm-note">{t('adminAi.key.none')}</p>}
          <ConfirmDialog
            open={removeId !== null}
            destructive
            title={t('adminAi.key.clearTitle', { provider: info.label })}
            description={t('adminAi.key.clearText')}
            confirmLabel={t('adminAi.key.confirmRemove')}
            cancelLabel={t('common.cancel')}
            loading={remove.isPending}
            onConfirm={() => removeId !== null && remove.mutate({ id: info.id, keyId: removeId })}
            onCancel={() => setRemoveId(null)}
          />
        </>
      )}
    </Card>
  )
}

/** Card 2: model of the active provider; the list can be refreshed live from the provider. */
function ModelCard({ info }: { info: AiProviderInfo }) {
  const { t } = useT()
  const [model, setModel] = useState(info.model)
  const [loaded, setLoaded] = useState<AiModelsResult | null>(null)
  const [error, setError] = useState<string | undefined>()

  const refresh = useAdminMutation((provider: AiProvider) => listAiModels({ provider }), { onSuccess: (r) => setLoaded(r) })
  const save = useAdminMutation((body: AiSettingsUpdate) => updateAiSettings(body), {
    success: t('adminAi.model.saved'),
    onSuccess: () => setError(undefined),
    onError: (err) => setError(fieldErrors(err)[`providers.${info.id}.model`] ?? t('adminAi.saveFailed')),
  })

  const value = model.trim()
  const invalid = value !== '' && !MODEL_PATTERN.test(value) ? t('adminAi.model.invalid') : undefined
  const options = loaded
    ? loaded.models.map((m) => ({ value: m.id, label: m.label }))
    : info.models.map((m) => ({ value: m.id, label: m.note ? `${m.label} - ${m.note}` : m.label }))
  // The saved/selected model stays selectable even when the list does not contain it.
  if (value !== '' && !options.some((o) => o.value === value)) options.unshift({ value, label: value })

  const notice = loaded
    ? loaded.source === 'provider'
      ? t('adminAi.model.loaded', { count: loaded.models.length })
      : t('adminAi.model.fallback', { reason: t(loaded.error_code ? ERROR_KEY[loaded.error_code] : 'adminAi.test.provider_error') })
    : null

  return (
    <Card as="section" padding="lg" aria-labelledby="adm-ai-model" className="stack">
      <h2 id="adm-ai-model">{t('adminAi.model.title')}</h2>
      <div className="adm-ai__inline">
        {info.custom_model ? (
          <TextField label={t('adminAi.model.label')} hint={t('adminAi.model.customHint')} value={model} error={invalid ?? error} onChange={(e) => setModel(e.target.value)} />
        ) : (
          <Select label={t('adminAi.model.label')} value={value} error={invalid ?? error} options={options} onChange={(e) => setModel(e.target.value)} />
        )}
        {!info.custom_model && (
          <Button type="button" variant="secondary" className="adm-ai__inline-btn" leftIcon={<RefreshCw size={16} />} loading={refresh.isPending} disabled={info.key_count === 0} onClick={() => refresh.mutate(info.id)}>
            {t('adminAi.model.refresh')}
          </Button>
        )}
      </div>
      <p className="adm-note" role="status">
        {notice ?? (info.key_count > 0 ? t('adminAi.model.helper') : t('adminAi.model.needKey'))}
      </p>
      {loaded?.source === 'catalog' && <AiDetail detail={loaded.detail} />}
      <div className="adm-ai__actions">
        <Button type="button" variant="primary" loading={save.isPending} disabled={value === '' || value === info.model || invalid !== undefined || save.throttle.locked} onClick={() => save.mutate({ providers: { [info.id]: { model: value } } })}>
          {t('adminAi.model.save')}
        </Button>
      </div>
    </Card>
  )
}

/** Card 3: playground; the answer is rendered as plain pre-wrapped text only. */
function TestCard({ settings, info }: { settings: AdminAiSettings; info: AiProviderInfo | undefined }) {
  const { t } = useT()
  const [prompt, setPrompt] = useState(() => t('adminAi.play.sample'))
  const [result, setResult] = useState<AiTestResult | null>(null)
  const run = useAdminMutation(testAiSettings, { onSuccess: (r) => setResult(r) })
  const noKey = info !== undefined && info.key_count === 0
  const text = prompt.trim()

  return (
    <Card as="section" padding="lg" aria-labelledby="adm-ai-play" className="stack">
      <h2 id="adm-ai-play">{t('adminAi.play.title')}</h2>
      <div className="adm-ai__inline">
        <Textarea label={t('adminAi.play.prompt')} value={prompt} maxLength={PROMPT_MAX} onChange={(e) => setPrompt(e.target.value)} />
        <Button type="button" variant="primary" className="adm-ai__inline-btn" loading={run.isPending} disabled={text === '' || noKey} onClick={() => run.mutate({ provider: settings.active_provider, prompt: text })}>
          {t('adminAi.play.run')}
        </Button>
      </div>
      {noKey && <Alert tone="warning">{t('adminAi.play.noKey')}</Alert>}
      {result && (
        <div className="stack" role="status">
          <Alert tone={result.ok ? 'success' : 'error'}>{result.ok ? t('adminAi.test.ok') : t(result.error_code ? ERROR_KEY[result.error_code] : 'adminAi.test.unknown')}</Alert>
          {!result.ok && <AiDetail detail={result.detail} />}
          <p className="adm-note">{t('adminAi.play.meta', { model: result.model, ms: result.latency_ms })}</p>
          {result.response_text && <pre className="adm-ai__response">{result.response_text}</pre>}
        </div>
      )}
    </Card>
  )
}

/** Card 4: switch and limits. */
function UsageCard({ settings }: { settings: AdminAiSettings }) {
  const { t } = useT()
  const saved = {
    enabled: settings.enabled,
    numbers: Object.fromEntries(NUMBERS.map((n) => [n.key, String(settings[n.key])])) as Record<AiNumberField, string>,
  }
  const [enabled, setEnabled] = useState(saved.enabled)
  const [numbers, setNumbers] = useState(saved.numbers)
  const [errors, setErrors] = useState<Record<string, string>>({})

  const save = useAdminMutation((body: AiSettingsUpdate) => updateAiSettings(body), {
    success: t('adminAi.usage.saved'),
    onSuccess: () => setErrors({}),
    onError: (err) => setErrors({ ...fieldErrors(err), form: t('adminAi.saveFailed') }),
  })
  const dirty = enabled !== saved.enabled || NUMBERS.some((n) => numbers[n.key] !== saved.numbers[n.key])

  const submit = () => {
    const next: Record<string, string> = {}
    const body: AiSettingsUpdate = {}
    if (enabled !== saved.enabled) body.enabled = enabled
    for (const { key, min, max } of NUMBERS) {
      if (numbers[key] === saved.numbers[key]) continue
      const n = Number(numbers[key])
      if (numbers[key].trim() === '' || !Number.isInteger(n) || n < min || n > max) next[key] = t('adminAi.usage.rangeError', { min, max })
      else body[key] = n
    }
    setErrors(next)
    if (Object.keys(next).length === 0) save.mutate(body)
  }

  return (
    <Card as="section" padding="lg" aria-labelledby="adm-ai-usage" className="stack">
      <h2 id="adm-ai-usage">{t('adminAi.usage.title')}</h2>
      <Switch label={t('adminAi.usage.enabled')} checked={enabled} onChange={setEnabled} />
      <div className="adm-ai__numbers">
        {NUMBERS.map((n) => (
          <TextField
            key={n.key}
            type="number"
            inputMode="numeric"
            min={n.min}
            max={n.max}
            step={1}
            label={t(`adminAi.usage.fields.${n.key}`)}
            hint={t('adminAi.usage.range', { min: n.min, max: n.max })}
            value={numbers[n.key]}
            error={noError(errors, n.key)}
            onChange={(e) => {
              setNumbers((cur) => ({ ...cur, [n.key]: e.target.value }))
              setErrors({})
            }}
          />
        ))}
      </div>
      {errors.form && <Alert tone="error">{errors.form}</Alert>}
      <div className="adm-ai__actions">
        <Button type="button" variant="primary" loading={save.isPending} disabled={!dirty || save.throttle.locked} onClick={submit}>
          {t('adminAi.usage.save')}
        </Button>
      </div>
    </Card>
  )
}

/** ADMIN-only AI configuration (Writing evaluation): provider and write-only key, model, playground, limits. */
export default function AdminAiSettingsPage() {
  const { t } = useT()
  const query = useQuery({ queryKey: [...adminKeys.all, 'ai-settings'], queryFn: ({ signal }) => getAiSettings(signal) })
  const settings = query.data
  // `fake` (testing only) is not in the provider list.
  const info = settings?.providers.find((p) => p.id === settings.active_provider)
  return (
    <div className="stack">
      <AdminSeo title={t('adminAi.title')} />
      <AdminPageHeader title={t('adminAi.title')} description={t('adminAi.description')} />
      {query.isPending ? (
        <div className="stack" role="status">
          <span className="visually-hidden">{t('common.loading')}</span>
          <Skeleton variant="card" />
        </div>
      ) : query.isError || !settings ? (
        <LoadError error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <div className="stack">
          <p className="adm-ai__banner">
            <ShieldCheck size={18} aria-hidden="true" /> {t('adminAi.banner')}
          </p>
          {/* Keyed by provider so the typed key, model choice and loaded list never leak to another provider. */}
          <ProviderCard key={`p-${settings.active_provider}`} settings={settings} info={info} />
          {info && <ModelCard key={`m-${info.id}`} info={info} />}
          <TestCard key={`t-${settings.active_provider}`} settings={settings} info={info} />
          <UsageCard settings={settings} />
        </div>
      )}
    </div>
  )
}
