import { forwardRef, type ReactNode } from 'react'

interface AuthCardProps {
  title: string
  subtitle?: string
  children: ReactNode
}

/** Heading, optional subtitle and a body. The h1 is focusable so success panels can focus it. */
export const AuthCard = forwardRef<HTMLHeadingElement, AuthCardProps>(function AuthCard(
  { title, subtitle, children },
  ref,
) {
  return (
    <section className="authcard" aria-labelledby="auth-title">
      <h1 id="auth-title" ref={ref} tabIndex={-1} className="authcard__title">
        {title}
      </h1>
      {subtitle && <p className="authcard__sub">{subtitle}</p>}
      {children}
    </section>
  )
})
