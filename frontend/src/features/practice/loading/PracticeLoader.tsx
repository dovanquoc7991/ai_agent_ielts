import { useContext } from 'react'
import { useT } from '../../../i18n/i18nContext'
import { DEFAULT_LOGO } from '../../../layouts/siteInfo'
import { ThemeContext } from '../../../theme/themeContext'
import { TtrArt } from './TtrArt'
import './loader.css'

/** The full-screen loading page shared by every practice activity. */
export function PracticeLoader() {
  const { t } = useT()
  const dark = useContext(ThemeContext)?.resolved === 'dark'
  const logo = dark ? DEFAULT_LOGO.dark : DEFAULT_LOGO.light
  return (
    <div className="pl" role="status">
      {/* The animated mark, then the rest of the full logo wiped in beside it. */}
      <div className="pl__logo">
        <img className="pl__word" src={logo} alt="" width={220} height={35} />
        <TtrArt />
        {/* The finishing touch once the logo is whole: a light sweeping over its shape and a few sparkles. */}
        <span className="pl__shine" style={{ maskImage: `url(${logo})`, WebkitMaskImage: `url(${logo})` }} />
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={`pl__spark pl__spark--${n}`} />
        ))}
      </div>
      <div className="pl__bar" aria-hidden="true">
        <span />
      </div>
      <p className="pl__title">{t('practiceLoader.title')}</p>
    </div>
  )
}
