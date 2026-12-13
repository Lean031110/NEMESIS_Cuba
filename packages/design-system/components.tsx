import type { HTMLAttributes, ReactNode } from 'react';

export interface PageLayoutProps extends HTMLAttributes<HTMLElement> {
  title?: string;
  subtitle?: string;
  eyebrow?: string;
  children: ReactNode;
}

export function PageLayout({
  title,
  subtitle,
  eyebrow,
  children,
  className = '',
  ...props
}: PageLayoutProps) {
  return (
    <main className={['nc-page', className].filter(Boolean).join(' ')} {...props}>
      {(eyebrow || title || subtitle) && (
        <header className="nc-page__header">
          {eyebrow && <p className="nc-page__eyebrow">{eyebrow}</p>}
          {title && <h1 className="nc-page__title">{title}</h1>}
          {subtitle && <p className="nc-page__subtitle">{subtitle}</p>}
        </header>
      )}
      {children}
    </main>
  );
}

export interface SectionProps extends HTMLAttributes<HTMLElement> {
  title?: string;
  eyebrow?: string;
  description?: string;
  actions?: ReactNode;
  tone?: 'plain' | 'sunken';
  children: ReactNode;
}

export function Section({
  title,
  eyebrow,
  description,
  actions,
  tone = 'plain',
  children,
  className = '',
  ...props
}: SectionProps) {
  return (
    <section
      className={['nc-section', tone === 'sunken' ? 'nc-section--sunken' : '', className]
        .filter(Boolean)
        .join(' ')}
      {...props}
    >
      {(eyebrow || title || description || actions) && (
        <header className="nc-section__head">
          <div>
            {eyebrow && <p className="nc-section__eyebrow">{eyebrow}</p>}
            {title && <h2>{title}</h2>}
            {description && <p className="nc-section__description">{description}</p>}
          </div>
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}
