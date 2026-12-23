import { useEffect, useState } from 'react'
import { AlertCircle, AlertTriangle, Bell, Loader2, Wifi, WifiOff } from 'lucide-react'
import { useT } from '../../i18n/i18nContext'
import { useReducedMotion } from '../../theme/useReducedMotion'
import type { Connection, SaveIndicator } from './logic/playerMachine'

/** True once `flag` has been true for `ms` (the spec shows "Saving..." only when saving takes longer than 500 ms). */
function useAfterDelay(flag: boolean, ms: number): boolean {
  const [late, setLate] = useState(false)
  useEffect(() => {
    if (!flag) return
    const id = setTimeout(() => setLate(true), ms)
    return () => {
      clearTimeout(id)
      setLate(false)
    }
  }, [flag, ms])
  return flag && late
}

/** Quiet by design: an icon with its state as the name and tooltip, not a live region. Repeated failures are announced by the shell, not here. */
export function SaveStatusIndicator({ indicator }: { indicator: SaveIndicator }) {
  const { t } = useT()
  const reduced = useReducedMotion()
  const showSaving = useAfterDelay(indicator === 'saving', 500)
  const shown: SaveIndicator = indicator === 'saving' && !showSaving ? 'saved' : indicator
  const text = t(`exam.save.${shown}`)
  return (
    <span className={`xp-status xp-status--${shown}`} data-state={shown} role="img" aria-label={text} title={text}>
      {shown === 'saved' && <Bell size={24} strokeWidth={2.25} aria-hidden="true" />}
      {shown === 'saving' && (reduced ? <span aria-hidden="true">...</span> : <Loader2 size={22} className="xp-spin" aria-hidden="true" />)}
      {shown === 'retrying' && <AlertTriangle size={22} aria-hidden="true" />}
      {shown === 'failed' && <AlertCircle size={22} aria-hidden="true" />}
    </span>
  )
}

/** The connection as an icon with its state as the name and tooltip. */
export function ConnectionIndicator({ connection }: { connection: Connection }) {
  const { t } = useT()
  const reduced = useReducedMotion()
  const text = t(`exam.connection.${connection}`)
  return (
    <span className={`xp-status xp-conn xp-conn--${connection}`} data-state={connection} role="img" aria-label={text} title={text}>
      {connection === 'online' && <Wifi size={24} strokeWidth={3} aria-hidden="true" />}
      {connection === 'offline' && <WifiOff size={24} strokeWidth={3} aria-hidden="true" />}
      {connection === 'reconnecting' && (reduced ? <span aria-hidden="true">...</span> : <Loader2 size={28} className="xp-spin" aria-hidden="true" />)}
    </span>
  )
}
