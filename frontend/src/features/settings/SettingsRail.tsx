import { HelpCircle } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { useT } from '../../i18n/i18nContext'
import { RailDockItem } from '../../layouts/RailDockItem'
import { RailCard } from '../schedule/RailCard'
import './settings.css'

/** Right rail of the Settings page: a way to Help. Collapsed, it is a dock entry with a help icon. */
export function SettingsRail({ collapsed = false }: { collapsed?: boolean }) {
  const { t } = useT()
  const helpCard = (
    <RailCard id="settings-rail-help" variant="help" title={t('settings.rail.helpTitle')}>
      <div className="settings-rail__body">
        <p className="settings-rail__muted">{t('settings.rail.helpText')}</p>
        <Button to="/dashboard/help" variant="secondary" size="sm" fullWidth>
          {t('settings.rail.helpAction')}
        </Button>
      </div>
    </RailCard>
  )

  if (collapsed) {
    return (
      <RailDockItem label={t('settings.rail.helpTitle')} icon={<HelpCircle size={20} />}>
        {helpCard}
      </RailDockItem>
    )
  }
  return <div className="settings-rail">{helpCard}</div>
}
