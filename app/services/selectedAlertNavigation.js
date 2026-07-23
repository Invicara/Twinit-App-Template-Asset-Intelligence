export const SELECTED_ALERT_STORAGE_KEY = 'iaf-asset-intelligence:selectedAlert'

/** Prior key — still read once so existing sessions keep working; removed on next persist. */
const LEGACY_SELECTED_ALERT_STORAGE_KEY = 'iaf-asset-intelligence:selectedExampleAlert'

/** Same-tab updates after `localStorage.setItem` (storage event only fires in other tabs). */
export const SELECTED_ALERT_CHANGED_EVENT = 'iaf-asset-intelligence:selectedAlertChanged'

/** Lightweight same-tab update when only `severity` changed — avoids reloading Knowledge Graph / readings. */
export const ALERT_SEVERITY_PATCH_EVENT = 'iaf-asset-intelligence:alertSeverityPatch'

/** Knowledge Graph: open ticket edit dialog for a display ticket id (Alert info toast “View Ticket”). */
export const KG_VIEW_TICKET_EVENT = 'aia:kg-view-ticket'

/** Fired when KG opens the shared ticket edit dialog — Alert info create dialogs should close. */
export const KG_TICKET_DIALOG_OPENED_EVENT = 'aia:kg-ticket-dialog-opened'

export function requestKnowledgeGraphViewTicket(ticketId) {
  if (typeof window === 'undefined') return
  const id = ticketId != null ? String(ticketId).trim() : ''
  if (!id) return
  window.dispatchEvent(new CustomEvent(KG_VIEW_TICKET_EVENT, { detail: { ticketId: id } }))
}

/** Same-tab signal that tickets were created, updated, or deleted — use {@link notifyTicketsChanged} from `ipaCore/redux/tickets` instead. */
export { notifyTicketsChanged } from '../ipaCore/redux/tickets'

/**
 * Notify listeners (e.g. All Alerts list) that an alert’s severity was saved — without broadcasting full selected-alert sync.
 * @param {string | number} alertId
 * @param {string} severity
 */
export function notifyAlertSeverityListPatch(alertId, severity) {
  if (alertId == null || severity == null || severity === '') return
  try {
    window.dispatchEvent(
      new CustomEvent(ALERT_SEVERITY_PATCH_EVENT, {
        detail: { _id: alertId, severity: String(severity) },
      })
    )
  } catch (e) {
    console.warn('[selectedAlertNavigation] notifyAlertSeverityListPatch failed', e)
  }
}

export function readSelectedAlert() {
  try {
    let raw = window.localStorage.getItem(SELECTED_ALERT_STORAGE_KEY)
    if (!raw) raw = window.localStorage.getItem(LEGACY_SELECTED_ALERT_STORAGE_KEY)
    if (!raw) return null
    return JSON.parse(raw)
  } catch {
    return null
  }
}

/** `meta.dis` (live shape), then legacy `title`. */
export function selectedAlertTitle(alert) {
  if (!alert || typeof alert !== 'object') return ''
  const meta = alert.meta
  if (meta && typeof meta === 'object' && meta.dis != null && String(meta.dis).trim()) {
    return String(meta.dis).trim()
  }
  const t = alert.title
  return t != null && String(t).trim() ? String(t).trim() : ''
}

/**
 * `help` (live), then `description`, then legacy `body`.
 */
export function selectedAlertDescription(alert) {
  if (!alert || typeof alert !== 'object') return ''
  if (alert.help != null && String(alert.help).trim()) return String(alert.help).trim()
  if (alert.description != null && String(alert.description).trim()) return String(alert.description).trim()
  if (alert.body != null && String(alert.body).trim()) return String(alert.body).trim()
  return ''
}

function sparkTimestampMs(spark) {
  if (!spark || typeof spark !== 'object') return Number.NEGATIVE_INFINITY
  const ts = spark.ts
  if (ts && typeof ts === 'object' && ts.val != null) {
    const t = new Date(String(ts.val)).getTime()
    return Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t
  }
  if (typeof ts === 'string' || ts instanceof Date) {
    const t = new Date(ts).getTime()
    return Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t
  }
  return Number.NEGATIVE_INFINITY
}

/** Chronologically latest spark row from a list (by `ts`). */
function pickLatestSparkFromRows(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return null
  let best = null
  let bestMs = Number.NEGATIVE_INFINITY
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue
    if (row.ts == null && row.dur == null) continue
    const ms = sparkTimestampMs(row)
    if (ms >= bestMs) {
      bestMs = ms
      best = row
    }
  }
  return best
}

/**
 * Latest spark row for display — `sparks[]`, `sparks.sparks[]`, a single `{ ts, dur }` object, or date-keyed map.
 * Always picks the newest spark by timestamp (array order is not assumed).
 */
function latestAlertSpark(alert) {
  const sp = alert?.sparks
  if (Array.isArray(sp) && sp.length) return pickLatestSparkFromRows(sp)
  if (sp && typeof sp === 'object' && Array.isArray(sp.sparks) && sp.sparks.length) {
    return pickLatestSparkFromRows(sp.sparks)
  }
  if (sp && typeof sp === 'object' && !Array.isArray(sp) && (sp.ts != null || sp.dur != null)) return sp
  if (sp && typeof sp === 'object' && !Array.isArray(sp)) {
    return pickLatestSparkFromRows(Object.values(sp))
  }
  return null
}

function parseSparkInstant(spark) {
  if (!spark || typeof spark !== 'object') return null
  const ts = spark.ts
  if (ts && typeof ts === 'object' && ts.val != null) {
    const d = new Date(String(ts.val))
    return Number.isNaN(d.getTime()) ? null : d
  }
  if (typeof spark.ts === 'string' || spark.ts instanceof Date) {
    const d = new Date(spark.ts)
    return Number.isNaN(d.getTime()) ? null : d
  }
  return null
}

/**
 * When the alert condition fired (from latest spark `ts`), or `null` if unknown.
 * @param {object | null | undefined} alert
 * @returns {Date | null}
 */
export function getAlertTriggeredDate(alert) {
  return parseSparkInstant(latestAlertSpark(alert))
}

/** e.g. `Tue 30 Jun at 14:32` */
export function selectedAlertTimeTriggered(alert) {
  const d = parseSparkInstant(latestAlertSpark(alert))
  if (!d) return ''
  const wd = d.toLocaleDateString('en-GB', { weekday: 'short' })
  const day = d.getDate()
  const mo = d.toLocaleDateString('en-GB', { month: 'short' })
  const hm = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })
  return `${wd} ${day} ${mo} at ${hm}`
}

/** e.g. `15 mins`, `9 hrs` from `dur.val` + `dur.unit`. */
export function selectedAlertDuration(alert) {
  const spark = latestAlertSpark(alert)
  const dur = spark?.dur
  if (!dur || typeof dur !== 'object') return ''
  const v = dur.val ?? dur.value
  const num = typeof v === 'number' && Number.isFinite(v) ? v : v != null ? Number(v) : NaN
  if (!Number.isFinite(num)) return ''
  const u = String(dur.unit ?? dur._unit ?? '').trim().toLowerCase()
  if (u === 'h' || u === 'hr' || u === 'hrs' || u === 'hour' || u === 'hours') {
    const label = num === 1 ? 'hr' : 'hrs'
    return `${num} ${label}`
  }
  if (u === 'min' || u === 'm' || u === 'mins' || u === 'minute' || u === 'minutes') {
    const label = num === 1 ? 'min' : 'mins'
    return `${num} ${label}`
  }
  if (u === 's' || u === 'sec' || u === 'secs' || u === 'second' || u === 'seconds') {
    const label = num === 1 ? 'sec' : 'secs'
    return `${num} ${label}`
  }
  if (u) return `${num} ${u}`
  return String(num)
}

/**
 * Display priority on Alert info — same values as the KG severity dropdown (Low / Medium / Major).
 * @param {object | null | undefined} alert
 * @returns {string}
 */
export function selectedAlertPriority(alert) {
  return normalizeAlertSeverity(alert)
}

const NORMALIZED_SEVERITIES = ['Low', 'Medium', 'Major']

/**
 * User-set severity on the BMS alert (`severity` on the related item). Drives All Alerts icon colors.
 * @param {object | null | undefined} alert
 * @returns {'Low' | 'Medium' | 'Major'}
 */
/** Operational category pill colors (All Alerts / notification drawer). */
export const ALERT_OPERATIONAL_TAG_COLORS = {
  Warning: '#F9A825',
  Info: '#7CA6FF',
  Maintenance: '#FFAE51',
  Update: '#0E77B7',
  'Action Required': '#C77DFF',
}

/**
 * BMS alert operational category for filter pills and drawer tabs.
 * @param {object | null | undefined} alert
 * @returns {keyof typeof ALERT_OPERATIONAL_TAG_COLORS}
 */
export function normalizeAlertOperationalCategory(alert) {
  if (!alert || typeof alert !== 'object') return 'Update'
  const raw =
    alert.operational ??
    alert.operationalCategory ??
    alert.category ??
    alert.alertCategory ??
    alert.meta?.operational ??
    alert.meta?.category ??
    alert.kind ??
    alert.meta?.kind ??
    ''
  const s = String(raw).trim()
  if (!s) return 'Update'
  const keys = Object.keys(ALERT_OPERATIONAL_TAG_COLORS)
  const hit = keys.find((k) => k.toLowerCase() === s.toLowerCase())
  return hit || 'Update'
}

export function normalizeAlertSeverity(alert) {
  if (!alert || typeof alert !== 'object') return 'Low'
  const raw = alert.severity ?? alert.meta?.severity
  if (raw == null || raw === '') return 'Low'
  const s = String(raw).trim()
  if (!s) return 'Low'
  const titled = s.charAt(0).toUpperCase() + s.slice(1).toLowerCase()
  if (NORMALIZED_SEVERITIES.includes(titled)) return titled
  const lower = s.toLowerCase()
  if (lower === 'major') return 'Major'
  if (lower === 'medium') return 'Medium'
  if (lower === 'low') return 'Low'
  return 'Low'
}

/**
 * @param {object} alert
 * @param {{ notifyListeners?: boolean }} [options] — set `notifyListeners: false` when only non-structural fields (e.g. severity) changed so Knowledge Graph does not re-sync from storage.
 */
export function persistSelectedAlert(alert, options = {}) {
  const notifyListeners = options.notifyListeners !== false
  try {
    const payload = {
      ...alert,
      savedAt: new Date().toISOString(),
    }
    window.localStorage.setItem(SELECTED_ALERT_STORAGE_KEY, JSON.stringify(payload))
    try {
      window.localStorage.removeItem(LEGACY_SELECTED_ALERT_STORAGE_KEY)
    } catch {
      /* ignore */
    }
    if (notifyListeners) {
      window.dispatchEvent(new CustomEvent(SELECTED_ALERT_CHANGED_EVENT, { detail: payload }))
    }
  } catch (e) {
    console.warn('[selectedAlertNavigation] Could not write selected alert to localStorage', e)
  }
}

/** Ipa side nav uses `href="#{path}"` (no extra slash). Normalize list paths to a hash fragment. */
function normalizePathToHash(path) {
  if (path == null) return '#'
  const s = String(path).trim()
  if (!s) return '#'
  return `#${s.replace(/^#/, '').replace(/^\//, '')}`
}

/**
 * Hash for the Knowledge Graph page (e.g. `#KnowledgeGraph`) — must match `router.pageList` / side nav.
 */
export function resolveKnowledgeGraphHash(router) {
  const list = router?.pageList || []
  const hit = list.find(
    (p) =>
      p?.name === 'KnowledgeGraph' ||
      /knowledgegraph/i.test(String(p?.path || '')) ||
      /knowledge\s*graph/i.test(String(p?.title || ''))
  )
  return normalizePathToHash(hit?.path ?? 'KnowledgeGraph')
}

/**
 * Hash for the All Alerts list — matches page `name` AllAlerts, path `alertsSection`, or title.
 */
export function resolveAllAlertsHash(router) {
  const list = router?.pageList || []
  const hit = list.find(
    (p) =>
      p?.name === 'AllAlerts' ||
      /alertssection/i.test(String(p?.path || '')) ||
      /all\s*alerts/i.test(String(p?.title || '')) ||
      /allalerts/i.test(String(p?.path || ''))
  )
  return normalizePathToHash(hit?.path ?? 'alertsSection')
}

/**
 * Project site key from Haystack `meta.targetRef.val` like `p:iputExchange:r:...` → `iputExchange`.
 * @param {object | null | undefined} alert
 * @returns {string}
 */
export function buildingSiteKeyFromTargetRef(alert) {
  if (!alert || typeof alert !== 'object') return ''
  const tr = alert.meta?.targetRef
  if (!tr || typeof tr !== 'object') return ''
  const raw = tr.val != null ? String(tr.val).trim() : tr.value != null ? String(tr.value).trim() : ''
  if (!raw) return ''
  const m = raw.match(/^p:([^:]+):r:/i)
  return m && m[1] ? m[1] : ''
}

export function navigateToKnowledgeGraph(router) {
  window.location.hash = resolveKnowledgeGraphHash(router)
}

export function navigateToAllAlerts(router) {
  window.location.hash = resolveAllAlertsHash(router)
}

/**
 * Hash for the All Tickets list — matches page `name` AllTickets, path under tickets, or title.
 */
export function resolveAllTicketsHash(router) {
  const list = router?.pageList || []
  const hit = list.find(
    (p) =>
      p?.name === 'AllTickets' ||
      /ticketssection/i.test(String(p?.path || '')) ||
      /all\s*tickets/i.test(String(p?.title || '')) ||
      /alltickets/i.test(String(p?.path || ''))
  )
  return normalizePathToHash(hit?.path ?? 'tickets')
}

/**
 * Hash query on All Tickets: `#<AllTicketsPath>?editTicket=<displayTicketId>` — pasting opens All Tickets with the
 * ticket edit dialog for that id (see {@link buildAllTicketsTicketEditShareUrl}).
 */
export const ALL_TICKETS_EDIT_TICKET_HASH_PARAM = 'editTicket'

/** Hash query on All Tickets: `#<AllTicketsPath>?watch=watched` — pre-selects the Watched panel filter. */
export const ALL_TICKETS_WATCH_PANEL_FILTER_HASH_PARAM = 'watch'

/** Hash query on All Tickets: `#<AllTicketsPath>?created=today` — pre-selects the Created → Today panel filter. */
export const ALL_TICKETS_CREATED_PANEL_FILTER_HASH_PARAM = 'created'

export function navigateToAllTickets(router, options = {}) {
  let hash = resolveAllTicketsHash(router)
  const params = new URLSearchParams()
  const watch = options?.watch
  if (watch != null && String(watch).trim() !== '') {
    params.set(ALL_TICKETS_WATCH_PANEL_FILTER_HASH_PARAM, String(watch))
  }
  const created = options?.created
  if (created != null && String(created).trim() !== '') {
    params.set(ALL_TICKETS_CREATED_PANEL_FILTER_HASH_PARAM, String(created))
  }
  const qs = params.toString()
  if (qs) {
    hash = `${hash}?${qs}`
  }
  window.location.hash = hash
}

/** Hash query on Knowledge Graph: `#KnowledgeGraph?ticket=<displayTicketId>` — IPA nav strips `?…` when matching routes. */
export const KG_TICKET_HASH_PARAM = 'ticket'

/**
 * @param {string} hash - `window.location.hash` including leading `#`
 * @returns {string} display ticket id from the `ticket` query param, or ''
 */
export function parseTicketIdFromHash(hash) {
  if (hash == null || String(hash).trim() === '') return ''
  const s = String(hash)
  const q = s.indexOf('?')
  if (q === -1) return ''
  const params = new URLSearchParams(s.slice(q + 1))
  return String(params.get(KG_TICKET_HASH_PARAM) || '').trim()
}

/** Reads {@link parseTicketIdFromHash} from the current location. */
export function parseTicketIdFromLocationHash() {
  if (typeof window === 'undefined') return ''
  return parseTicketIdFromHash(window.location.hash || '')
}

/**
 * @param {string} hash - `window.location.hash` including leading `#`
 * @returns {string} display ticket id from the `editTicket` query param, or ''
 */
export function parseEditTicketIdFromHash(hash) {
  if (hash == null || String(hash).trim() === '') return ''
  const s = String(hash)
  const q = s.indexOf('?')
  if (q === -1) return ''
  const params = new URLSearchParams(s.slice(q + 1))
  return String(params.get(ALL_TICKETS_EDIT_TICKET_HASH_PARAM) || '').trim()
}

/** Reads {@link parseEditTicketIdFromHash} from the current location. */
export function parseEditTicketIdFromLocationHash() {
  if (typeof window === 'undefined') return ''
  return parseEditTicketIdFromHash(window.location.hash || '')
}

/**
 * @param {string} hash - `window.location.hash` including leading `#`
 * @returns {string} watch panel filter token from the `watch` query param, or ''
 */
export function parseAllTicketsWatchFilterFromHash(hash) {
  if (hash == null || String(hash).trim() === '') return ''
  const s = String(hash)
  const q = s.indexOf('?')
  if (q === -1) return ''
  const params = new URLSearchParams(s.slice(q + 1))
  return String(params.get(ALL_TICKETS_WATCH_PANEL_FILTER_HASH_PARAM) || '').trim()
}

/** Reads {@link parseAllTicketsWatchFilterFromHash} from the current location. */
export function parseAllTicketsWatchFilterFromLocationHash() {
  if (typeof window === 'undefined') return ''
  return parseAllTicketsWatchFilterFromHash(window.location.hash || '')
}

/**
 * @param {string} hash - `window.location.hash` including leading `#`
 * @returns {string} created panel filter token from the `created` query param, or ''
 */
export function parseAllTicketsCreatedFilterFromHash(hash) {
  if (hash == null || String(hash).trim() === '') return ''
  const s = String(hash)
  const q = s.indexOf('?')
  if (q === -1) return ''
  const params = new URLSearchParams(s.slice(q + 1))
  return String(params.get(ALL_TICKETS_CREATED_PANEL_FILTER_HASH_PARAM) || '').trim()
}

/** Reads {@link parseAllTicketsCreatedFilterFromHash} from the current location. */
export function parseAllTicketsCreatedFilterFromLocationHash() {
  if (typeof window === 'undefined') return ''
  return parseAllTicketsCreatedFilterFromHash(window.location.hash || '')
}

/**
 * Removes `?ticket=…` (and any other hash query) after handling a deep link so refresh does not re-run logic.
 */
export function stripTicketQueryFromLocationHash() {
  try {
    const h = window.location.hash || ''
    const q = h.indexOf('?')
    if (q === -1) return
    const base = h.slice(0, q)
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${base}`)
  } catch {
    /* ignore */
  }
}

/**
 * Relative navigation target for notifications (no origin) — hash route only.
 * @param {string} ticketDisplayId
 * @param {object | null | undefined} router - AppContext `router` (pageList for KG path)
 * @returns {string} e.g. `#KnowledgeGraph?ticket=<uuid>`
 */
export function buildTicketNotificationActionUri(ticketDisplayId, router) {
  const id = ticketDisplayId != null ? String(ticketDisplayId).trim() : ''
  if (!id) return ''
  const kgHash = resolveKnowledgeGraphHash(router)
  const hashBody = kgHash.replace(/^#/, '')
  const params = new URLSearchParams()
  params.set(KG_TICKET_HASH_PARAM, id)
  return `#${hashBody}?${params.toString()}`
}

/**
 * Structured notification action stored in `notifications_coll`.
 * @param {string} ticketDisplayId
 * @param {object | null | undefined} router
 * @returns {{ type: string, uri: string } | null}
 */
export function buildTicketNotificationAction(ticketDisplayId, router) {
  const uri = buildTicketNotificationActionUri(ticketDisplayId, router)
  if (!uri) return null
  return { type: 'linkTo', uri }
}

/**
 * Full shareable URL: same origin/path/search, hash = All Tickets + `?editTicket=<displayId>` (opens ticket edit dialog).
 * @param {string} ticketDisplayId
 * @param {object | null | undefined} router - AppContext `router` (pageList for All Tickets path)
 * @returns {string}
 */
export function buildAllTicketsTicketEditShareUrl(ticketDisplayId, router) {
  const id = ticketDisplayId != null ? String(ticketDisplayId).trim() : ''
  if (typeof window === 'undefined' || !id) return ''
  const base = resolveAllTicketsHash(router).replace(/^#/, '')
  const params = new URLSearchParams()
  params.set(ALL_TICKETS_EDIT_TICKET_HASH_PARAM, id)
  return `${window.location.origin}${window.location.pathname}${window.location.search}#${base}?${params.toString()}`
}

