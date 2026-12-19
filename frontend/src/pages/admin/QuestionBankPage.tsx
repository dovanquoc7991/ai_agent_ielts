import { Button } from '../../components/ui/Button'
import { TabPanel, Tabs } from '../../components/ui/Tabs'
import { useListParams } from '../../features/account/FilterBar'
import { AdminPageHeader, AdminSeo } from '../../features/admin/ui'
import { GroupsTab, MediaTab, PassagesTab } from '../../features/exams/BankTabs'
import { useT } from '../../i18n/i18nContext'
import '../pages.css'

type TabId = 'passages' | 'groups' | 'media'

export default function AdminQuestionBankPage() {
  const { t } = useT()
  const { get, set } = useListParams()
  const tab: TabId = get('tab') === 'groups' ? 'groups' : get('tab') === 'media' ? 'media' : 'passages'
  const tabs = [
    { id: 'passages', label: t('bank.tabs.passages') },
    { id: 'groups', label: t('bank.tabs.groups') },
    { id: 'media', label: t('bank.tabs.media') },
  ]
  // Each tab has its own filters: switching starts from a clean query string.
  const switchTab = (id: string) =>
    set({ tab: id === 'passages' ? null : id, q: null, skill: null, module: null, status: null, question_type: null, kind: null, revisions: null, page: null })
  return (
    <div className="stack">
      <AdminSeo title={t('bank.title')} />
      <AdminPageHeader
        title={t('bank.title')}
        description={t('bank.description')}
        actions={
          tab === 'media' ? undefined : (
            <>
              <Button variant="secondary" to="/admin/exam-import">
                {t('examImport.entry')}
              </Button>
              {tab === 'passages' ? (
                <Button to="/admin/question-bank/passages/new">{t('bank.list.createPassage')}</Button>
              ) : (
                <Button to="/admin/question-bank/groups/new">{t('bank.list.createGroup')}</Button>
              )}
            </>
          )
        }
      />
      <Tabs tabs={tabs} value={tab} ariaLabel={t('bank.tabs.label')} idPrefix="bank" onChange={switchTab} />
      <TabPanel idPrefix="bank" id={tab}>
        {tab === 'passages' ? <PassagesTab /> : tab === 'groups' ? <GroupsTab /> : <MediaTab />}
      </TabPanel>
    </div>
  )
}
