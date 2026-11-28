import { Link, useLocation } from 'react-router'
import { PageTransition } from '../../components/motion/PageTransition'
import { Alert } from '../../components/ui/Alert'
import { useMediaQuery } from '../../components/ui/useMediaQuery'
import { LEGAL_REVIEWED } from '../../features/constants'
import { useSiteInfo } from '../../layouts/siteInfo'
import { Seo, webPageLd } from '../../seo'
import type { LegalDocument } from './content/types'
import '../pages.css'
import './legal.css'

/** Static legal draft page. Noindex and a visible notice until LEGAL_REVIEWED is true. */
export function LegalPage({ doc }: { doc: LegalDocument }) {
  const { siteName } = useSiteInfo()
  const { pathname } = useLocation()
  const wide = useMediaQuery('(min-width: 1024px)')
  const fill = (t: string) => t.replaceAll('{site_name}', siteName)

  const toc = (
    <ul className="legal__toc-list">
      {doc.sections.map((s) => (
        <li key={s.id}>
          <a href={`#${s.id}`}>{s.heading}</a>
        </li>
      ))}
    </ul>
  )

  return (
    <PageTransition>
      <div className="page legal">
        <Seo
          title={doc.title}
          description={doc.seoDescription?.replaceAll('{site_name}', siteName)}
          noindex={!LEGAL_REVIEWED}
          jsonLd={[webPageLd('WebPage', doc.title, pathname)]}
        />
        <h1>{doc.title}</h1>
        {!LEGAL_REVIEWED && (
          <Alert tone="warning" role="none" title="Draft for review">
            This page is a neutral draft and is to be reviewed by the business before it is relied on.
          </Alert>
        )}
        <div className="legal__layout">
          <article className="legal__body prose">
            {!wide && (
              <details className="legal__toc-details">
                <summary>On this page</summary>
                {toc}
              </details>
            )}
            {doc.intro && <p>{fill(doc.intro)}</p>}
            {doc.sections.map((s) => (
              <section key={s.id} aria-labelledby={`${s.id}-h`}>
                <h2 id={s.id}>
                  <span id={`${s.id}-h`}>{s.heading}</span>
                </h2>
                {s.body.map((p, i) => (
                  <p key={i}>{fill(p)}</p>
                ))}
              </section>
            ))}
            <p className="legal__footer">
              Questions about this page? <Link to="/contact">Contact us</Link>.
            </p>
          </article>
          {wide && (
            <nav aria-label="On this page" className="legal__toc">
              {toc}
            </nav>
          )}
        </div>
      </div>
    </PageTransition>
  )
}
