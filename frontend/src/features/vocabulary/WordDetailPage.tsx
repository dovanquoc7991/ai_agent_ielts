import { Link, useParams } from 'react-router'
import { isApiError, type WordSense } from '../../api'
import { Badge } from '../../components/ui/Badge'
import { Breadcrumb } from '../../components/ui/Breadcrumb'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { QueryError } from '../../pages/QueryError'
import { Seo } from '../../seo'
import { useSaveToggle, useVocabSettings, useVocabWord } from './hooks'
import { ipaText } from './vocabLogic'
import { LevelBadges, SaveButton } from './VocabularyShared'
import './vocabulary.css'

function SenseBlock({ sense, index, showVi }: { sense: WordSense; index: number; showVi: boolean }) {
  const { t } = useT()
  const rows: [string, string | null, 'en' | 'vi'][] = [
    [t('vocabulary.word.definition'), sense.definition_en, 'en'],
    ...(showVi ? ([[t('vocabulary.word.meaningVi'), sense.meaning_vi, 'vi']] as [string, string | null, 'vi'][]) : []),
    [t('vocabulary.word.exampleEn'), sense.example_en, 'en'],
    ...(showVi ? ([[t('vocabulary.word.exampleVi'), sense.example_vi, 'vi']] as [string, string | null, 'vi'][]) : []),
  ]
  const lists: [string, string[]][] = [
    [t('vocabulary.word.collocations'), sense.collocations],
    [t('vocabulary.word.synonyms'), sense.synonyms],
    [t('vocabulary.word.antonyms'), sense.antonyms],
  ]
  return (
    <li className="vocab-detail__sense">
      <Card>
        <h3>{t('vocabulary.word.senseN', { n: index + 1 })}</h3>
        <dl className="vocab-detail__dl">
          {rows
            .filter(([, v]) => v)
            .map(([label, v, lang]) => (
              <div key={label} className="vocab-detail__pair">
                <dt>{label}</dt>
                <dd lang={lang}>{v}</dd>
              </div>
            ))}
          {lists
            .filter(([, v]) => v.length > 0)
            .map(([label, v]) => (
              <div key={label} className="vocab-detail__pair">
                <dt>{label}</dt>
                <dd lang="en">{v.join(', ')}</dd>
              </div>
            ))}
        </dl>
      </Card>
    </li>
  )
}

export default function WordDetailPage() {
  const { id = '' } = useParams()
  const { t, locale } = useT()
  const query = useVocabWord(id)
  const { settings } = useVocabSettings()
  const { toggle, pendingId } = useSaveToggle()

  if (query.isPending) {
    return (
      <div className="vocab-page" aria-busy="true">
        <Skeleton variant="title" />
        <Skeleton variant="card" height={200} />
      </div>
    )
  }
  if (query.isError) {
    const notFound = isApiError(query.error) && query.error.status === 404
    return (
      <div className="vocab-page">
        <Breadcrumb items={[{ label: t('vocabulary.bank.title'), to: '/dashboard/vocabulary' }, { label: t('vocabulary.word.title') }]} />
        {notFound ? (
          <EmptyState
            title={t('vocabulary.word.notFound.title')}
            description={t('vocabulary.word.notFound.text')}
            action={<Link to="/dashboard/vocabulary">{t('vocabulary.word.back')}</Link>}
          />
        ) : (
          <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
        )}
      </div>
    )
  }
  const word = query.data
  const back = [{ label: t('vocabulary.bank.title'), to: '/dashboard/vocabulary' }, { label: word.headword }]
  const ipa = ipaText(word, settings.accent)
  const usage = [
    word.usage_note_en ? { lang: 'en' as const, text: word.usage_note_en } : null,
    settings.show_vi && word.usage_note_vi ? { lang: 'vi' as const, text: word.usage_note_vi } : null,
  ].filter((x) => x !== null)
  if (locale === 'vi') usage.reverse()
  const topics = word.topics.map((tp) => (locale === 'vi' && tp.name_vi ? tp.name_vi : tp.name_en))

  return (
    <div className="vocab-page">
      <Seo title={word.headword} noindex canonicalPath={false} />
      <Breadcrumb items={back} />
      <header className="vocab-head">
        <div className="vocab-head__row">
          <h1 tabIndex={-1}>{word.headword}</h1>
          <SaveButton word={word} pending={pendingId === word.id} onToggle={toggle} />
        </div>
        <div className="vocab-card__head">
          {word.pos && <Badge tone="accent">{word.pos}</Badge>}
          <LevelBadges word={word} />
          {ipa && (
            <span className="vocab-card__ipa" aria-label={t('vocabulary.word.ipa')}>
              {ipa}
            </span>
          )}
        </div>
      </header>
      <section className="vocab-section" aria-labelledby="vocab-senses">
        <h2 id="vocab-senses">{t('vocabulary.word.senses')}</h2>
        <ol className="vocab-detail__senses">
          {word.senses.map((s, i) => (
            <SenseBlock key={s.position} sense={s} index={i} showVi={settings.show_vi} />
          ))}
        </ol>
      </section>
      {(usage.length > 0 || word.word_family.length > 0 || topics.length > 0) && (
        <Card>
          <dl className="vocab-detail__dl">
            {usage.map((u) => (
              <div key={u.lang} className="vocab-detail__pair">
                <dt>{t('vocabulary.word.usageNote')}</dt>
                <dd lang={u.lang}>{u.text}</dd>
              </div>
            ))}
            {word.word_family.length > 0 && (
              <>
                <dt>{t('vocabulary.word.wordFamily')}</dt>
                <dd lang="en">{word.word_family.join(', ')}</dd>
              </>
            )}
            {topics.length > 0 && (
              <>
                <dt>{t('vocabulary.word.topics')}</dt>
                <dd>{topics.join(' · ')}</dd>
              </>
            )}
          </dl>
        </Card>
      )}
    </div>
  )
}
