import { useEffect } from 'react'
import { useLocation } from 'react-router'
import { useAuth } from '../../features/auth/authContext'
import { AccountSettings } from '../../features/settings/AccountSettings'
import { AppearanceSettings } from '../../features/settings/AppearanceSettings'
import { CookieSettings } from '../../features/settings/CookieSettings'
import { ExamDisplaySettings } from '../../features/settings/ExamDisplaySettings'
import { NotificationSettings } from '../../features/settings/NotificationSettings'
import { ProfileDisplaySettings } from '../../features/settings/ProfileDisplaySettings'
import { PracticeSettings } from '../../features/settings/PracticeSettings'
import { StudySettings } from '../../features/settings/StudySettings'
import { VocabularySettings } from '../../features/settings/VocabularySettings'
import { useT } from '../../i18n/i18nContext'
import { Seo } from '../../seo'
import '../../features/settings/settings.css'

/**
 * The learner's settings in one scrolling column: study goals, profile display, appearance, notifications, practice, vocabulary and
 * the exam room, cookies, then the account basics (email, phone, password). Choices save at once (no Save button; the phone, typed text,
 * saves on its own Save). Vocabulary needs a finished onboarding (the API requires it of everyone but admins), so it is hidden until then.
 * Sessions, connected accounts and deletion stay on the Profile page.
 */
export default function SettingsPage() {
  const { t } = useT()
  const { user } = useAuth()
  const showVocabulary = Boolean(user?.onboarding_completed)
  const { hash } = useLocation()
  // Deep links (#study, #notifications, ...): the page is lazy, so the browser's own jump may have missed the target.
  useEffect(() => {
    if (hash) document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView?.({ block: 'start' })
  }, [hash])
  return (
    <div className="settings-page">
      <Seo title={t('settings.title')} noindex canonicalPath={false} />
      <header className="settings-banner">
        <h1>{t('settings.title')}</h1>
        <p>{t('settings.subtitle')}</p>
      </header>
      <StudySettings />
      <ProfileDisplaySettings />
      <AppearanceSettings />
      <NotificationSettings />
      <PracticeSettings />
      {showVocabulary && <VocabularySettings />}
      <ExamDisplaySettings />
      <CookieSettings />
      <AccountSettings />
    </div>
  )
}
