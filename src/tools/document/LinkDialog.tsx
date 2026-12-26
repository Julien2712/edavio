import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'

/** "exemple.fr" → "https://exemple.fr"; refuses javascript: and other active schemes. */
export function normalizeUrl(raw: string): string | null {
  const url = raw.trim()
  if (!url) return null
  if (/^(https?:|mailto:|tel:|#)/i.test(url)) return url
  if (/^[\w.+-]+@[\w-]+\.[\w.-]+$/.test(url)) return `mailto:${url}`
  if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(url)) return null
  return `https://${url.replace(/^\/+/, '')}`
}

/** Link address prompt (window.prompt does not exist in the desktop app). */
export function LinkDialog({ initial, onClose, onSubmit }: { initial: string; onClose: () => void; onSubmit: (url: string) => void }) {
  const { t } = useTranslation()
  const [value, setValue] = useState(initial)
  const url = normalizeUrl(value)
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form role="dialog" aria-modal="true" aria-label={t('tools.documentEditor.insertLink')} onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}
        onSubmit={(e) => { e.preventDefault(); if (url) onSubmit(url) }}
        className="w-full max-w-sm rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-2xl">
        <label className="block text-sm font-semibold text-[var(--color-text-primary)]">
          {t('tools.documentEditor.linkAddress')}
          <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} onFocus={(e) => e.target.select()} placeholder="https://"
            className="mt-3 h-10 w-full rounded-lg border border-[var(--color-border)] bg-transparent px-3 text-sm font-normal outline-none focus:border-[var(--color-accent)]" />
        </label>
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>{t('tools.documentEditor.cancel')}</Button>
          <Button type="submit" size="sm" disabled={!url}>{t('tools.documentEditor.insertLink')}</Button>
        </div>
      </form>
    </div>
  )
}
