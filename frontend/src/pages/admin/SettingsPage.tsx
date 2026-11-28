import { useQuery } from '@tanstack/react-query'
import { getAdminSettings } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { ErrorState } from '../../components/ui/ErrorState'
import { Skeleton } from '../../components/ui/Skeleton'
import { adminKeys } from '../../features/admin/keys'
import { LogoUpload } from '../../features/admin/LogoUpload'
import { SettingsSection, type SettingField } from '../../features/admin/SettingsSection'
import { AdminPageHeader, AdminSeo } from '../../features/admin/ui'
import '../pages.css'

// A built-in subset of ISO 4217 codes; the server validates against its own list.
const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'NZD', 'CHF', 'JPY', 'SGD', 'HKD', 'INR', 'VND', 'AED', 'SAR', 'ZAR', 'BRL', 'MXN'].map((c) => ({ value: c, label: c }))

const url = (key: string, label: string): SettingField => ({
  key,
  label,
  type: 'url',
  max: 255,
  hint: undefined,
})

export default function AdminSettingsPage() {
  const query = useQuery({
    queryKey: adminKeys.settings,
    queryFn: ({ signal }) => getAdminSettings(signal),
    staleTime: 0,
  })

  if (query.isError) {
    return (
      <>
        <AdminSeo title="Website settings" />
        <ErrorState variant="inline" onRetry={() => void query.refetch()} retrying={query.isFetching} />
      </>
    )
  }
  if (!query.data) {
    return (
      <div className="stack" aria-busy="true">
        <AdminSeo title="Website settings" />
        <Skeleton variant="title" width="40%" />
        <Skeleton variant="card" height={220} />
        <Skeleton variant="card" height={220} />
      </div>
    )
  }
  const settings = query.data.data
  const currentCurrency = String(settings.find((s) => s.key === 'currency')?.value ?? 'USD')
  const currencies = CURRENCIES.some((c) => c.value === currentCurrency) ? CURRENCIES : [{ value: currentCurrency, label: currentCurrency }, ...CURRENCIES]
  const instructions = String(settings.find((s) => s.key === 'payment_manual_instructions')?.value ?? '').trim()
  // Remount a section only when the server value set changes (after its own save).
  const sig = (keys: string[]) => keys.map((k) => JSON.stringify(settings.find((s) => s.key === k)?.value ?? null)).join('|')

  const general: SettingField[] = [
    { key: 'site_name', label: 'Site name', required: true, max: 120 },
    {
      key: 'currency',
      label: 'Currency',
      kind: 'select',
      options: currencies,
      hint: 'Locked once any order exists.',
      confirm: { title: 'Change the currency?', description: 'Changing currency does not convert existing prices or past orders.' },
    },
    { key: 'email_verification_required_for_checkout', label: 'Require a verified email before checkout', kind: 'switch' },
  ]
  const contact: SettingField[] = [
    { key: 'contact_email', label: 'Support email', type: 'email', max: 254 },
    { key: 'phone', label: 'Phone', type: 'tel', max: 32 },
    { key: 'address', label: 'Address', kind: 'textarea', max: 300 },
    { key: 'support_hours', label: 'Support hours', max: 200 },
  ]
  const social: SettingField[] = [
    url('social_facebook', 'Facebook'),
    url('social_instagram', 'Instagram'),
    url('social_x', 'X'),
    url('social_youtube', 'YouTube'),
    url('social_linkedin', 'LinkedIn'),
    url('social_tiktok', 'TikTok'),
  ]
  const home: SettingField[] = [
    { key: 'site_tagline', label: 'Tagline', max: 200 },
    { key: 'hero_title', label: 'Hero title', max: 150 },
    { key: 'hero_subtitle', label: 'Hero subtitle', kind: 'textarea', max: 300 },
  ]
  const payment: SettingField[] = [
    {
      key: 'payment_manual_instructions',
      label: 'Bank transfer instructions',
      kind: 'textarea',
      max: 2000,
      hint: 'Plain text, line breaks are kept.',
    },
  ]
  const seo: SettingField[] = [
    { key: 'seo_title', label: 'Default meta title', max: 120 },
    { key: 'seo_description', label: 'Default meta description', kind: 'textarea', max: 320 },
    { ...url('og_image', 'Social share image URL'), hint: 'Optional. A full https:// image address.' },
  ]

  return (
    <div className="stack">
      <AdminSeo title="Website settings" />
      <AdminPageHeader title="Website settings" description="Each section is saved on its own." />
      <SettingsSection key={`g-${sig(general.map((f) => f.key))}`} title="General" fields={general} settings={settings}>
        <LogoUpload logoUrl={query.data.meta.logo_url} />
      </SettingsSection>
      <SettingsSection
        key={`c-${sig(contact.map((f) => f.key))}`}
        title="Contact info"
        description="Shown in the footer and Contact page. Leave empty to hide."
        fields={contact}
        settings={settings}
      />
      <SettingsSection
        key={`s-${sig(social.map((f) => f.key))}`}
        title="Social links"
        description="Full URLs starting with https://. Leave empty to hide."
        fields={social}
        settings={settings}
      />
      <SettingsSection key={`h-${sig(home.map((f) => f.key))}`} title="Homepage content" description="Leave empty to use the default text." fields={home} settings={settings} />
      <SettingsSection
        key={`p-${sig(payment.map((f) => f.key))}`}
        title="Payment instructions (manual)"
        isPrivate
        description="Private. Shown only to customers after they place an order. Never shown on public pages."
        fields={payment}
        settings={settings}
        notice={
          instructions === '' ? (
            <Alert tone="warning">Customers will see that bank details are not available yet.</Alert>
          ) : undefined
        }
      />
      <SettingsSection key={`o-${sig(seo.map((f) => f.key))}`} title="SEO" fields={seo} settings={settings} />
    </div>
  )
}
