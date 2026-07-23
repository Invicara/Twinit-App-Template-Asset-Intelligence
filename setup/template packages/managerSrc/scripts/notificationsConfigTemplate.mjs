/**
 * notificationsConfigTemplate.mjs — quick-temp template copied into each child project as
 * `_userType: notifications_config` by Project Maker (STEP 10b).
 *
 * Runtime script — load globally via user config `onConfigLoad`.
 * Export top-level functions; the app calls them with `ScriptHelper.executeScript('<name>', operand)`.
 */

let scriptModule = {
  /**
   * Navigate from a notification action. `operand.uri` is stored without origin (hash or path+hash).
   * `operand.baseRoot` is optional (from `endPointConfig.baseRoot` on the client).
   *
   * @param {{ uri?: string, baseRoot?: string, notification?: object, alert?: object }} operand
   */
  linkTo(operand, libraries, ctx) {
    const uri = operand?.uri != null ? String(operand.uri).trim() : ''
    if (!uri) {
      return { ok: false, reason: 'missing uri' }
    }

    if (typeof window === 'undefined') {
      return { ok: false, reason: 'linkTo requires browser context' }
    }

    const baseRoot =
      operand?.baseRoot != null && String(operand.baseRoot).trim() !== ''
        ? String(operand.baseRoot).trim().replace(/\/$/, '')
        : ''

    if (uri.startsWith('http://') || uri.startsWith('https://')) {
      window.location.assign(uri)
      return { ok: true }
    }

    if (uri.startsWith('#')) {
      window.location.hash = uri.slice(1)
      return { ok: true }
    }

    if (uri.startsWith('/')) {
      const target = baseRoot ? `${baseRoot}${uri}` : `${window.location.origin}${uri}`
      window.location.assign(target)
      return { ok: true }
    }

    window.location.hash = uri
    return { ok: true }
  },
}

export default scriptModule
