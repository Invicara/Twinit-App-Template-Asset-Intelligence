import { ScriptHelper } from '@invicara/ipa-core/modules/IpaUtils'

/** Base app URL from `endPointConfig.baseRoot` (set in `app/public/config.js`). */
export function getAppBaseRoot() {
  if (typeof endPointConfig !== 'undefined' && endPointConfig?.baseRoot != null) {
    const s = String(endPointConfig.baseRoot).trim()
    if (s) return s.replace(/\/$/, '')
  }
  if (typeof window !== 'undefined') return window.location.origin
  return ''
}

/**
 * @param {string | { type?: string, uri?: string } | null | undefined} action
 * @returns {{ type: string, uri: string } | null}
 */
export function normalizeNotificationAction(action) {
  if (action == null) return null
  if (typeof action === 'object' && action.type) {
    const type = String(action.type).trim()
    const uri = action.uri != null ? String(action.uri).trim() : ''
    if (!type) return null
    return { type, uri }
  }
  if (typeof action === 'string') {
    const s = action.trim()
    if (!s) return null
    if (s.startsWith('http://') || s.startsWith('https://')) {
      try {
        const u = new URL(s)
        if (u.hash) return { type: 'linkTo', uri: u.hash }
      } catch (_) {
        /* use full string */
      }
    }
    return { type: 'linkTo', uri: s }
  }
  return null
}

/**
 * Run a notification action via a loaded Twinit script (`ScriptHelper.executeScript`).
 * @param {string | object | null | undefined} action
 * @param {{ notification?: object, alert?: object, router?: object, baseRoot?: string }} [context]
 * @returns {Promise<boolean>} true when navigation was attempted via script
 */
export async function runNotificationAction(action, context = {}) {
  const a = normalizeNotificationAction(action)
  if (!a?.type || !a.uri) return false

  const operand = {
    uri: a.uri,
    baseRoot: context.baseRoot ?? getAppBaseRoot(),
    notification: context.notification,
    alert: context.alert,
    router: context.router,
  }

  try {
    await ScriptHelper.executeScript(a.type, operand)
    return true
  } catch (e) {
    console.warn('[notificationActionRunner] executeScript failed', a.type, e)
    return false
  }
}
