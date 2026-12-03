import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download, X } from 'lucide-react'

type UpdateBridge = {
  onAvailable: (cb: (data: { version: string }) => void) => () => void
  restart: () => Promise<void>
}

function getBridge(): UpdateBridge | undefined {
  return (window as unknown as { edavio?: { update?: UpdateBridge } }).edavio?.update
}

/** Desktop only: a downloaded update is ready, shown the same way everywhere in the app. */
export function UpdateNotice() {
  const { t } = useTranslation()
  const [version, setVersion] = useState<string | null>(null)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    const bridge = getBridge()
    if (!bridge) return
    return bridge.onAvailable(({ version }) => { setVersion(version); setDismissed(false) })
  }, [])

  if (!version || dismissed) return null

  return (
    <div
      role="status"
      className="flex h-9 shrink-0 items-center gap-3 border-b border-[var(--color-accent)]/25 bg-[var(--color-accent)]/10 px-4 text-xs text-[var(--color-text-primary)]"
    >
      <Download className="size-3.5 shrink-0 text-[var(--color-accent)]" aria-hidden />
      <span className="flex-1 truncate">{t('update.available', { version })}</span>
      <button
        type="button"
        onClick={() => void getBridge()?.restart()}
        className="shrink-0 rounded-md bg-[var(--color-accent)] px-2.5 py-1 font-medium text-white hover:opacity-90"
      >
        {t('update.restart')}
      </button>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label={t('update.dismiss')}
        title={t('update.dismiss')}
        className="shrink-0 text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]"
      >
        <X className="size-3.5" />
      </button>
    </div>
  )
}
