import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';

export interface PageLayoutProps extends HTMLAttributes<HTMLElement> {
  title?: string;
  subtitle?: string;
  children: ReactNode;
}

export function PageLayout({
  title,
  subtitle,
  children,
  className = '',
  ...props
}: PageLayoutProps) {
  return (
    <main className={['nc-page', className].filter(Boolean).join(' ')} {...props}>
      {(title || subtitle) && (
        <header className="nc-page__header">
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
  children: ReactNode;
}

export function Section({ title, children, className = '', ...props }: SectionProps) {
  return (
    <section className={['nc-section', className].filter(Boolean).join(' ')} {...props}>
      {title && <h2>{title}</h2>}
      {children}
    </section>
  );
}

export function Card({ children, className = '', ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={['nc-card', className].filter(Boolean).join(' ')} {...props}>
      {children}
    </div>
  );
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'quiet' | 'link';
}

export function Button({
  variant = 'secondary',
  className = '',
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      className={[
        'nc-button',
        variant === 'primary' ? 'nc-button--primary' : '',
        variant === 'quiet' ? 'nc-button--quiet' : '',
        variant === 'link' ? 'nc-button--link' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      type={type}
      {...props}
    />
  );
}

export function Badge({ children, className = '', ...props }: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span className={['nc-badge', className].filter(Boolean).join(' ')} {...props}>
      {children}
    </span>
  );
}

export interface FieldProps extends HTMLAttributes<HTMLLabelElement> {
  label: string;
  children: ReactNode;
}

export function Field({ label, children, className = '', ...props }: FieldProps) {
  return (
    <label className={['nc-field', className].filter(Boolean).join(' ')} {...props}>
      <span>{label}</span>
      {children}
    </label>
  );
}
