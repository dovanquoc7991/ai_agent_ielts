import type { ExamMode, ExamModule, ExamSkill } from '../../api'
import { Select, TextField } from '../../components/ui/fields'
import { useT } from '../../i18n/i18nContext'
import { MODES, MODULES, SKILLS } from './families'
import type { SetValues } from './setValues'
import { MODE_KEY, MODULE_KEY, SKILL_KEY, enumOptions } from './labels'

interface Props {
  values: SetValues
  onChange: (next: SetValues) => void
  errors: Record<string, string>
  /** After a version was published only the title may change (API: 409 exam_set_locked). */
  locked: boolean
}

export function ExamSetFields({ values, onChange, errors, locked }: Props) {
  const { t } = useT()
  const fullMock = values.kind === 'FULL_MOCK'
  return (
    <fieldset className="adm-fieldset">
      <legend>{t('exams.set.details')}</legend>
      <TextField
        id="set-title"
        label={t('bank.col.title')}
        required
        maxLength={190}
        value={values.title}
        error={errors.title}
        onChange={(e) => onChange({ ...values, title: e.target.value })}
      />
      <TextField
        id="set-slug"
        label={t('exams.set.slug')}
        hint={t('exams.set.slugHint')}
        disabled={locked}
        value={values.slug}
        error={errors.slug}
        onChange={(e) => onChange({ ...values, slug: e.target.value })}
      />
      <div className="adm-grid2">
        <Select
          id="set-kind"
          label={t('exams.set.kind')}
          required
          disabled={locked}
          placeholder={t('bank.editor.choose')}
          options={enumOptions(MODES, MODE_KEY, t)}
          value={values.kind}
          error={errors.kind}
          onChange={(e) => onChange({ ...values, kind: e.target.value as ExamMode })}
        />
        <Select
          id="set-skill"
          label={t('bank.col.skill')}
          required={!fullMock}
          disabled={locked || fullMock}
          placeholder={fullMock ? t('exams.set.allSkills') : t('bank.editor.choose')}
          hint={fullMock ? t('exams.set.fullMockSkillHint') : undefined}
          options={enumOptions(SKILLS, SKILL_KEY, t)}
          value={fullMock ? '' : values.skill}
          error={errors.skill}
          onChange={(e) => onChange({ ...values, skill: e.target.value as ExamSkill })}
        />
        <Select
          id="set-module"
          label={t('bank.col.module')}
          required
          disabled={locked}
          placeholder={t('bank.editor.choose')}
          options={enumOptions(MODULES, MODULE_KEY, t)}
          value={values.module}
          error={errors.module}
          onChange={(e) => onChange({ ...values, module: e.target.value as ExamModule })}
        />
      </div>
      {locked && <p className="adm-note">{t('exams.set.lockedHint')}</p>}
    </fieldset>
  )
}
