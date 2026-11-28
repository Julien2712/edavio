import type { ReactNode } from 'react'

/** Common frame of every section page: same width, same title block. */
export function Page({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-5xl px-4 pb-24 sm:px-6">{children}</div>
}

export function PageHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <header className="pt-12 pb-8">
      <h1 className="text-3xl font-semibold tracking-tight text-[var(--color-text-primary)]">{title}</h1>
      {subtitle && <p className="mt-2 max-w-2xl text-base text-[var(--color-text-secondary)]">{subtitle}</p>}
    </header>
  )
}

/** Neutral icon tile used by every card, whatever the section. */
export const ICON_TILE = 'flex size-10 shrink-0 items-center justify-center rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-raised)] text-[var(--color-text-primary)]'
