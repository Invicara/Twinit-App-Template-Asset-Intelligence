import { IafItemSvc, IafProj } from '@dtplatform/platform-api'

import {
  buildTicketNotificationAction,
} from './selectedAlertNavigation'
import { fetchAllRelatedItemsBatched } from './relatedItemsPagination'
import {
  formatProjectUserDisplayName,
  getAlertItemIdForTicket,
  relatedItemPrimaryPlatformId,
} from './ticketService'

/** Notification `type` values for ticket assignment flows (drawer / bell). */
export const NOTIFICATION_TYPE = {
  TICKET_CREATED: 'ticket_created',
  TICKET_UPDATED: 'ticket_updated',
  TICKET_UNASSIGNED: 'ticket_unassigned',
}

/**
 * Platform row shape (`notifications_coll`):
 * - `recipientUserIds`: string[] — users who receive this notification (one row, many recipients)
 * - `userGroupRecipients`: string[] — project user group names (or ids) targeted; empty when none selected
 * - `notificationRead`: { user: string, read: boolean }[] — per-recipient read state
 *
 * When `userGroupRecipients` is non-empty, `recipientUserIds` is the unique union of explicit user ids
 * plus all users in those groups at creation time.
 *
 * UI view models also expose `acknowledged` (boolean) for the signed-in session user only.
 */

export function normalizePlatformUserId(id) {
  if (id == null) return ''
  return String(id).trim()
}

/** All platform ids for the signed-in user (Passport / project user shapes differ). */
export function resolveSessionUserIds(user) {
  if (!user || typeof user !== 'object') return new Set()
  const keys = ['_id', '_userItemId', 'id', 'userId', 'user_id']
  const ids = new Set()
  for (const key of keys) {
    const v = user[key]
    if (v != null && String(v).trim() !== '') ids.add(String(v).trim())
  }
  return ids
}

function resolveSessionUserIdsFromArg(userOrId) {
  return typeof userOrId === 'object' && userOrId !== null
    ? resolveSessionUserIds(userOrId)
    : new Set([normalizePlatformUserId(userOrId)].filter(Boolean))
}

/** @param {object | null | undefined} record */
export function normalizeRecipientUserIds(record) {
  if (!record || typeof record !== 'object') return []
  if (Array.isArray(record.recipientUserIds)) {
    const fromArray = [
      ...new Set(
        record.recipientUserIds.map((id) => normalizePlatformUserId(id)).filter(Boolean)
      ),
    ]
    if (fromArray.length > 0) return fromArray
  }
  const legacy = normalizePlatformUserId(record.recipientUserId)
  return legacy ? [legacy] : []
}

/** @param {object | null | undefined} record */
export function normalizeNotificationReadEntries(record) {
  if (!record || typeof record !== 'object') return []
  if (Array.isArray(record.notificationRead)) {
    const entries = []
    for (const entry of record.notificationRead) {
      if (!entry || typeof entry !== 'object') continue
      const user = normalizePlatformUserId(entry.user ?? entry.userId)
      if (!user) continue
      entries.push({ user, read: Boolean(entry.read) })
    }
    if (entries.length > 0) return entries
  }
  const recipients = normalizeRecipientUserIds(record)
  if (recipients.length === 0) return []
  const legacyRead = record.acknowledged === true || record.notificationRead === true
  return initNotificationReadForRecipients(recipients, legacyRead)
}

/** @param {string[]} recipientUserIds */
export function initNotificationReadForRecipients(recipientUserIds, read = false) {
  const seen = new Set()
  const entries = []
  for (const rawId of Array.isArray(recipientUserIds) ? recipientUserIds : []) {
    const user = normalizePlatformUserId(rawId)
    if (!user || seen.has(user)) continue
    seen.add(user)
    entries.push({ user, read: Boolean(read) })
  }
  return entries
}

/**
 * Read state for the signed-in user on a platform notification row.
 * @param {object} record
 * @param {Set<string>} sessionUserIds
 * @param {Map<string, boolean> | null} [pendingAckById]
 */
export function resolveNotificationReadForSessionUser(record, sessionUserIds, pendingAckById = null) {
  const id = record?._id
  const pendingKey = id != null ? String(id) : ''
  if (
    pendingKey &&
    pendingAckById instanceof Map &&
    pendingAckById.has(pendingKey)
  ) {
    return pendingAckById.get(pendingKey)
  }
  for (const entry of normalizeNotificationReadEntries(record)) {
    if (sessionUserIds.has(entry.user)) return Boolean(entry.read)
  }
  return false
}

/** @param {object | null | undefined} item */
export function notificationVisibleToSessionUser(item, sessionUserIds) {
  return normalizeRecipientUserIds(item).some((id) => sessionUserIds.has(id))
}

/**
 * Patch per-user read state on a drawer row (optimistic UI / Redux).
 * @param {object} row
 * @param {object | string} userOrId
 * @param {boolean} read
 */
export function applySessionUserReadToNotificationRow(row, userOrId, read) {
  if (!row || typeof row !== 'object') return row
  const sessionUserIds = resolveSessionUserIdsFromArg(userOrId)
  const nextRead = Boolean(read)
  let recipientUserIds = normalizeRecipientUserIds(row)
  const readByUser = new Map(normalizeNotificationReadEntries(row).map((e) => [e.user, e.read]))

  for (const uid of recipientUserIds) {
    if (sessionUserIds.has(uid)) readByUser.set(uid, nextRead)
  }
  for (const sessionId of sessionUserIds) {
    readByUser.set(sessionId, nextRead)
    if (!recipientUserIds.includes(sessionId)) {
      recipientUserIds = [...recipientUserIds, sessionId]
    }
  }

  const notificationRead = recipientUserIds.map((user) => ({
    user,
    read: readByUser.has(user) ? Boolean(readByUser.get(user)) : false,
  }))
  const patched = { ...row, recipientUserIds, notificationRead }
  const acknowledged = resolveNotificationReadForSessionUser(patched, sessionUserIds)
  return { ...patched, acknowledged }
}

function normalizeCreateRecipientUserIds(item) {
  if (!item || typeof item !== 'object') return []
  if (Array.isArray(item.recipientUserIds)) {
    return normalizeRecipientUserIds(item)
  }
  const single = normalizePlatformUserId(item.recipientUserId)
  return single ? [single] : []
}

/** @param {unknown} input */
export function normalizeUserGroupRecipients(input) {
  if (!Array.isArray(input)) return []
  return [...new Set(input.map((g) => String(g).trim()).filter(Boolean))]
}

function mergeUniqueRecipientUserIds(...lists) {
  const seen = new Set()
  const out = []
  for (const list of lists) {
    for (const raw of Array.isArray(list) ? list : []) {
      const id = normalizePlatformUserId(raw)
      if (!id || seen.has(id)) continue
      seen.add(id)
      out.push(id)
    }
  }
  return out
}

function userBelongsToNamedGroup(user, groupName) {
  const target = String(groupName).trim().toLowerCase()
  if (!target) return false
  const groups = Array.isArray(user?.userGroups) ? user.userGroups : []
  return groups.some((ug) => {
    if (!ug || typeof ug !== 'object') return false
    const candidates = [ug._name, ug._shortName, ug._id]
    return candidates.some((value) => {
      if (value == null || String(value).trim() === '') return false
      return String(value).trim().toLowerCase() === target
    })
  })
}

/**
 * Resolve project user group names/ids to platform user ids (for notification recipients).
 * @param {string[]} userGroupRecipients
 * @returns {Promise<string[]>}
 */
export async function resolveRecipientUserIdsFromUserGroups(userGroupRecipients) {
  const groupNames = normalizeUserGroupRecipients(userGroupRecipients)
  if (groupNames.length === 0) return []

  try {
    const project = await IafProj.getCurrent()
    if (!project) return []
    const users = await IafProj.getUsers(project, {}, undefined)
    if (!Array.isArray(users)) return []

    const ids = new Set()
    for (const user of users) {
      if (!user || typeof user !== 'object') continue
      const inAnyGroup = groupNames.some((groupName) => userBelongsToNamedGroup(user, groupName))
      if (!inAnyGroup) continue
      const uid = normalizePlatformUserId(user._id ?? user._userItemId ?? user.id ?? user.userId)
      if (uid) ids.add(uid)
    }
    return [...ids]
  } catch (e) {
    console.warn('[notificationService] resolveRecipientUserIdsFromUserGroups failed', e)
    return []
  }
}

async function resolveCreateRecipientUserIds(item) {
  const userGroupRecipients = normalizeUserGroupRecipients(item?.userGroupRecipients)
  const explicitRecipientUserIds = normalizeCreateRecipientUserIds(item)
  const groupRecipientUserIds = await resolveRecipientUserIdsFromUserGroups(userGroupRecipients)
  return {
    userGroupRecipients,
    recipientUserIds: mergeUniqueRecipientUserIds(explicitRecipientUserIds, groupRecipientUserIds),
  }
}

export function normalizeNotificationType(type) {
  return type != null ? String(type).trim() : ''
}

/** True when the canonical type is a ticket workflow notification (`ticket_created`, etc.). */
export function isTicketNotificationType(type) {
  const t = normalizeNotificationType(type)
  return t.startsWith('ticket_')
}

/**
 * Headline suffix for ticket assignment cards (creator name is rendered separately in the UI).
 * @param {string | undefined} type
 */
export function getTicketNotificationHeadlineMessage(type) {
  const t = normalizeNotificationType(type)
  if (t === NOTIFICATION_TYPE.TICKET_UPDATED) return 'has updated a ticket assigned to you.'
  if (t === NOTIFICATION_TYPE.TICKET_UNASSIGNED) return 'has unassigned you from a ticket.'
  return 'has assigned a ticket to you.'
}

/** Plain-text headline for ticket notification aria labels. */
export function getTicketNotificationHeadlineText(type, creatorName) {
  const name = creatorName != null && String(creatorName).trim() ? String(creatorName).trim() : 'Someone'
  return `${name} ${getTicketNotificationHeadlineMessage(type)}`
}

/** Display timestamp for drawer cards — notification `timestamp` only. */
export function resolveNotificationDisplayTimestamp(row) {
  if (!row || typeof row !== 'object') return null
  if (row.timestamp != null && String(row.timestamp).trim() !== '') return row.timestamp
  return null
}

function notificationRowHasNavAction(row) {
  const type = normalizeNotificationType(row?.type)
  if (type === NOTIFICATION_TYPE.TICKET_UNASSIGNED) return false
  const action = row?.action
  if (!action || typeof action !== 'object') return false
  const actionType = action.type != null ? String(action.type).trim() : ''
  const uri = action.uri != null ? String(action.uri).trim() : ''
  return Boolean(actionType && uri)
}

/**
 * View model for {@link NotificationCard} — expects stored `message`, `subtitle`, and `timestamp`.
 * @param {object | null | undefined} row
 * @param {object | string} [viewerUserOrId] — session user; resolves per-user `acknowledged`
 */
export function normalizeNotificationForCard(row, viewerUserOrId = null) {
  if (!row || typeof row !== 'object') return null

  const type = normalizeNotificationType(row.type)
  const isTicketNotification = isTicketNotificationType(type)
  const message = row.message != null ? String(row.message).trim() : ''
  const subtitle = row.subtitle != null ? String(row.subtitle).trim() : ''
  const displayTimestamp = resolveNotificationDisplayTimestamp(row)
  const hasNavAction = notificationRowHasNavAction({ ...row, type })
  /** Card body toggles read/unread; navigation is only via the Open action. */
  const togglesReadOnCardClick = isTicketNotification
  const recipientUserIds = normalizeRecipientUserIds(row)
  const userGroupRecipients = normalizeUserGroupRecipients(row.userGroupRecipients)
  const notificationRead = normalizeNotificationReadEntries(row)
  const sessionUserIds =
    viewerUserOrId != null ? resolveSessionUserIdsFromArg(viewerUserOrId) : new Set()
  const acknowledged =
    viewerUserOrId != null
      ? resolveNotificationReadForSessionUser(row, sessionUserIds)
      : typeof row.acknowledged === 'boolean'
        ? row.acknowledged
        : notificationRead.some((entry) => Boolean(entry.read))

  const cardAriaLabel = [message, subtitle, formatNotificationRelativeTime(displayTimestamp)]
    .filter(Boolean)
    .join('. ')

  const payloadAlert = getNotificationPayloadAlert(row)
  const payloadTicket = getNotificationPayloadTicket(row)
  const alertId =
    payloadAlert?.alertId != null && String(payloadAlert.alertId).trim() !== ''
      ? String(payloadAlert.alertId).trim()
      : payloadTicket?.alertId != null && String(payloadTicket.alertId).trim() !== ''
        ? String(payloadTicket.alertId).trim()
        : ''

  const navAlert = alertId ? { _id: alertId, alertId } : null

  return {
    _id: row._id,
    type,
    message,
    subtitle,
    payload: row.payload && typeof row.payload === 'object' ? row.payload : {},
    creator: row.creator,
    creatorUserId: row.creatorUserId,
    timestamp: row.timestamp,
    action: row.action,
    recipientUserIds,
    userGroupRecipients,
    notificationRead,
    acknowledged,
    isTicketNotification,
    displayTimestamp,
    hasNavAction,
    openActionLabel: hasNavAction ? 'Open' : '',
    togglesReadOnCardClick,
    cardAriaLabel,
    navAlert,
  }
}

function resolveNotificationTypeOption(raw) {
  const key = raw != null ? String(raw).trim() : ''
  return key || NOTIFICATION_TYPE.TICKET_CREATED
}

/**
 * Ticket slice inside `payload.ticket`.
 * @param {object | null | undefined} item
 */
export function getNotificationPayloadTicket(item) {
  if (!item || typeof item !== 'object') return null
  if (item.payload?.ticket && typeof item.payload.ticket === 'object') {
    return item.payload.ticket
  }
  return null
}

/**
 * Alert reference inside `payload.alert` (`{ alertId }`).
 * @param {object | null | undefined} item
 */
export function getNotificationPayloadAlert(item) {
  if (!item || typeof item !== 'object') return null
  if (item.payload?.alert && typeof item.payload.alert === 'object') {
    return item.payload.alert
  }
  return null
}

function recordCreatorUserId(record) {
  return normalizePlatformUserId(record?.creatorUserId ?? record?.creator?.userId)
}

const getNotificationTimestamp = (item) => item?.timestamp ?? item?._metadata?._createdAt ?? 0

const getTimestampMs = (item) => {
  const timestamp = getNotificationTimestamp(item)
  if (timestamp == null || timestamp === '') return 0

  const parsedTimestamp =
    typeof timestamp === 'string' && /^\d+$/.test(timestamp.trim())
      ? Number(timestamp)
      : timestamp
  const date = parsedTimestamp instanceof Date ? parsedTimestamp : new Date(parsedTimestamp)
  const time = date.getTime()
  return Number.isNaN(time) ? 0 : time
}

/**
 * Sort key for drawer rows — latest spark instant (same as AlertCard / NotificationCard footer).
 * @param {object | null | undefined} item
 * @returns {number}
 */
export function getDrawerNotificationSortMs(item) {
  if (!item || typeof item !== 'object') return 0
  return getTimestampMs({ timestamp: item.timestamp })
}

/** Newest first (descending by display timestamp). */
export function sortDrawerNotificationsNewestFirst(items) {
  return [...(Array.isArray(items) ? items : [])].sort(
    (a, b) => getDrawerNotificationSortMs(b) - getDrawerNotificationSortMs(a)
  )
}

/** UTC calendar day `YYYY-MM-DD` for today minus `daysAgo` (0 = today). */
export function utcDateStringDaysAgo(daysAgo) {
  const n = Number(daysAgo)
  const offset = Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0
  const d = new Date()
  d.setUTCDate(d.getUTCDate() - offset)
  return d.toISOString().split('T')[0]
}

/** UTC day for a drawer notification row (`timestamp` / `created`). */
export function getNotificationUtcDayIso(item) {
  if (!item || typeof item !== 'object') return ''
  const ts = item.timestamp ?? getNotificationTimestamp(item)
  if (ts == null || ts === '') return ''
  const d = ts instanceof Date ? ts : new Date(ts)
  if (Number.isNaN(d.getTime())) return ''
  return d.toISOString().split('T')[0]
}

export const DRAWER_NOTIFICATION_DAY_SECTIONS = [
  { key: 'today', label: 'Today', daysAgo: 0 },
  { key: 'yesterday', label: 'Yesterday', daysAgo: 1 },
  { key: 'twoDaysAgo', label: '2 Days Ago', daysAgo: 2 },
]

export const DRAWER_OLDER_SECTION = { key: 'older', label: 'Older' }

/** How many older-than-recent notifications to reveal per scroll/load step. */
export const DRAWER_OLDER_PAGE_SIZE = 10

/** Bell badge label — exact count 1–8, `9+` when nine or more unread. */
export function formatNotificationBellBadgeCount(unreadCount) {
  const n = Number(unreadCount)
  if (!Number.isFinite(n) || n <= 0) return null
  if (n >= 9) return '9+'
  return String(n)
}

/** UTC day keys for Today / Yesterday / 2 Days Ago. */
export function isRecentDrawerNotificationDay(dayIso) {
  if (!dayIso) return false
  return DRAWER_NOTIFICATION_DAY_SECTIONS.some((s) => dayIso === utcDateStringDaysAgo(s.daysAgo))
}

export function isRecentDrawerNotification(item) {
  return isRecentDrawerNotificationDay(getNotificationUtcDayIso(item))
}

/**
 * Split drawer rows into recent day buckets vs everything older than 2 Days Ago (UTC).
 * @param {object[]} items
 * @returns {{ recent: object[], older: object[] }}
 */
export function partitionDrawerNotificationsByRecency(items) {
  const sorted = sortDrawerNotificationsNewestFirst(items)
  const recent = []
  const older = []
  for (const item of sorted) {
    if (isRecentDrawerNotification(item)) recent.push(item)
    else older.push(item)
  }
  return { recent, older }
}

/**
 * Bucket drawer rows into Today / Yesterday / 2 Days Ago (UTC), newest first within each bucket.
 * @param {object[]} items
 * @returns {{ today: object[], yesterday: object[], twoDaysAgo: object[] }}
 */
export function groupDrawerNotificationsByDay(items) {
  const dayToKey = Object.fromEntries(
    DRAWER_NOTIFICATION_DAY_SECTIONS.map((s) => [utcDateStringDaysAgo(s.daysAgo), s.key])
  )
  const buckets = { today: [], yesterday: [], twoDaysAgo: [] }
  const sorted = sortDrawerNotificationsNewestFirst(items)
  for (const item of sorted) {
    const key = dayToKey[getNotificationUtcDayIso(item)]
    if (key && buckets[key]) buckets[key].push(item)
  }
  return buckets
}

function collectionRelatedItemsId(coll) {
  if (!coll) return ''
  return coll._userItemId != null && String(coll._userItemId).trim() !== ''
    ? String(coll._userItemId).trim()
    : coll._id != null
      ? String(coll._id).trim()
      : ''
}

/** e.g. Now, 1 hr ago, 2 days ago */
export function formatNotificationRelativeTime(timestamp) {
  const ms = getTimestampMs({ timestamp })
  if (!ms) return ''

  const diffMs = Date.now() - ms
  if (diffMs < 60 * 1000) return 'Now'

  const mins = Math.floor(diffMs / (60 * 1000))
  if (mins < 60) return `${mins} min${mins === 1 ? '' : 's'} ago`

  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs} hr${hrs === 1 ? '' : 's'} ago`

  const days = Math.floor(hrs / 24)
  return `${days} day${days === 1 ? '' : 's'} ago`
}

function resolveUserProfileFromSessionUser(user) {
  if (!user || typeof user !== 'object') {
    return { name: '', email: '', userId: '' }
  }
  const userId = normalizePlatformUserId(user._id ?? user._userItemId ?? user.id ?? user.userId)
  return {
    name: formatProjectUserDisplayName(user),
    email: String(user.email ?? user._email ?? '').trim(),
    userId,
  }
}

async function resolveAssigneeProfile(assigneeUserId, assigneeDisplay) {
  const uid = normalizePlatformUserId(assigneeUserId)
  let name = assigneeDisplay != null ? String(assigneeDisplay).trim() : ''
  let email = ''
  if (!uid) return { name, email }

  try {
    const project = await IafProj.getCurrent()
    if (!project) return { name, email }
    const users = await IafProj.getUsers(project, {}, undefined)
    const match = Array.isArray(users)
      ? users.find((u) => u && String(u._id ?? '').trim() === uid)
      : null
    if (match) {
      if (!name) name = formatProjectUserDisplayName(match)
      email = String(match.email ?? match._email ?? '').trim()
    }
  } catch (e) {
    console.warn('[notificationService] resolveAssigneeProfile failed', e)
  }

  return { name, email }
}

function resolveNotificationTimestamp(ticketCreated) {
  if (ticketCreated != null && String(ticketCreated).trim() !== '') return String(ticketCreated).trim()
  return new Date().toISOString()
}

function mapNotificationItemToDrawerRow(item, userOrId) {
  if (!item || typeof item !== 'object') return null
  return normalizeNotificationForCard(item, userOrId)
}

/**
 * Apply drawer read/unread to notification rows (merges server state and in-flight toggles).
 */
export function applyDrawerNotificationReadState(rows, userOrId, pendingAckById = null) {
  const sessionUserIds = resolveSessionUserIdsFromArg(userOrId)
  const pending =
    pendingAckById instanceof Map
      ? pendingAckById
      : pendingAckById && typeof pendingAckById === 'object'
        ? pendingAckMapFromRecordObject(pendingAckById)
        : null

  return (Array.isArray(rows) ? rows : []).map((row) => {
    if (!row || typeof row !== 'object') return row
    const acknowledged = resolveNotificationReadForSessionUser(row, sessionUserIds, pending)
    if (Boolean(row.acknowledged) === acknowledged) return row
    return { ...row, acknowledged }
  })
}

function pendingAckMapFromRecordObject(record) {
  if (!record || typeof record !== 'object') return new Map()
  return new Map(Object.entries(record).map(([id, read]) => [id, Boolean(read)]))
}

/**
 * Drop pending read toggles once a fetch returns matching server state for this user.
 * @param {object[]} fetchedRows
 * @param {Map<string, boolean>} pendingAckById
 * @param {object | string} userOrId
 */
export function reconcilePendingDrawerAckOverrides(fetchedRows, pendingAckById, userOrId) {
  if (!(pendingAckById instanceof Map) || pendingAckById.size === 0) return
  const sessionUserIds = resolveSessionUserIdsFromArg(userOrId)
  for (const row of Array.isArray(fetchedRows) ? fetchedRows : []) {
    const id = row?._id
    const pendingKey = id != null ? String(id) : ''
    if (!pendingKey || !pendingAckById.has(pendingKey)) continue
    const pending = pendingAckById.get(pendingKey)
    const serverAck = resolveNotificationReadForSessionUser(row, sessionUserIds)
    if (serverAck === pending) {
      pendingAckById.delete(pendingKey)
    }
  }
}

export async function persistDrawerNotificationAcknowledged(notification, acknowledged, userOrId) {
  if (!notification || typeof notification !== 'object' || notification._id == null) return
  await markNotificationAsReadOrUnread(notification, Boolean(acknowledged), userOrId)
}

/**
 * Mark every drawer notification read or unread on the platform for the signed-in user.
 */
export async function persistAllDrawerNotificationsAcknowledged(
  notifications,
  acknowledged,
  userOrId
) {
  const list = (Array.isArray(notifications) ? notifications : []).filter(
    (n) => n && n._id != null
  )
  if (list.length === 0) return
  await markNotificationsAsReadOrUnread(list, Boolean(acknowledged), userOrId)
}


export const getNotificationsCollection = async () => {
  const notificationsCollection = await IafItemSvc.getNamedUserItems({
    query: {
      _userType: 'notifications_coll',
      _kind: 'collection',
    },
  })
  if (!notificationsCollection || notificationsCollection._total === 0) return null
  return notificationsCollection._list[0]
}

function buildAlertPayloadRef(alertId) {
  const id = alertId != null ? String(alertId).trim() : ''
  if (!id) return null
  return { alertId: id }
}

function buildTicketPayloadSummary(ticket, { assigneeProfile, ticketItemId, alertId } = {}) {
  if (!ticket || typeof ticket !== 'object') return null
  const ticketDisplayId = ticket.ticketId != null ? String(ticket.ticketId).trim() : ''
  return {
    ticketId: ticketDisplayId,
    ...(ticketItemId ? { ticketItemId } : {}),
    title: ticket.title != null ? String(ticket.title).trim() : '',
    description: ticket.description != null ? String(ticket.description).trim() : '',
    status: ticket.status != null ? String(ticket.status) : 'To Do',
    priority: ticket.priority != null ? String(ticket.priority).trim() : 'Low',
    assignee:
      assigneeProfile?.name != null
        ? String(assigneeProfile.name).trim()
        : ticket.assignee != null
          ? String(ticket.assignee).trim()
          : '',
    assigneeUserId:
      ticket.assigneeUserId != null ? String(ticket.assigneeUserId).trim() : '',
    alertId: alertId != null ? String(alertId).trim() : '',
    created: ticket.created != null ? String(ticket.created).trim() : '',
  }
}

/**
 * Persist a notification row in `notifications_coll`. Action-agnostic — callers supply `type`, `payload`, etc.
 *
 * @param {{
 *   type: string,
 *   recipientUserIds?: string[],
 *   recipientUserId?: string,
 *   userGroupRecipients?: string[],
 *   message?: string,
 *   subtitle?: string,
 *   payload?: object,
 *   creator?: { name?: string, email?: string, userId?: string },
 *   timestamp?: string,
 *   action?: object | null,
 *   notificationRead?: { user: string, read: boolean }[],
 * }} item
 */
export async function createNotificationItem(item) {
  const notificationsCollection = await getNotificationsCollection()
  if (!notificationsCollection) {
    console.warn('[notificationService] notifications_coll is not available; skipping notification.')
    return null
  }

  if (!item || typeof item !== 'object') return null

  const notificationType = resolveNotificationTypeOption(item.type)
  const { userGroupRecipients, recipientUserIds: resolvedRecipientUserIds } =
    await resolveCreateRecipientUserIds(item)
  let recipientUserIds = resolvedRecipientUserIds
  if (recipientUserIds.length === 0) return null

  const creator =
    item.creator && typeof item.creator === 'object'
      ? {
          name: item.creator.name != null ? String(item.creator.name).trim() : '',
          email: item.creator.email != null ? String(item.creator.email).trim() : '',
          userId: normalizePlatformUserId(item.creator.userId),
        }
      : { name: '', email: '', userId: '' }

  const creatorUserId = creator.userId
  if (creatorUserId) {
    recipientUserIds = recipientUserIds.filter((id) => id !== creatorUserId)
  }
  if (recipientUserIds.length === 0) return null

  const collectionId = collectionRelatedItemsId(notificationsCollection)
  if (!collectionId) return null

  const payload = item.payload && typeof item.payload === 'object' ? item.payload : {}
  const timestamp =
    item.timestamp != null && String(item.timestamp).trim() !== ''
      ? String(item.timestamp).trim()
      : new Date().toISOString()
  const message = item.message != null ? String(item.message).trim() : ''
  const subtitle = item.subtitle != null ? String(item.subtitle).trim() : ''

  const readByUser = new Map(
    normalizeNotificationReadEntries({ notificationRead: item.notificationRead }).map((entry) => [
      entry.user,
      entry.read,
    ])
  )
  const notificationRead = recipientUserIds.map((user) => ({
    user,
    read: readByUser.has(user) ? Boolean(readByUser.get(user)) : false,
  }))

  const notificationItem = {
    type: notificationType,
    recipientUserIds,
    userGroupRecipients,
    notificationRead,
    creator: { name: creator.name, email: creator.email },
    ...(creatorUserId ? { creatorUserId } : {}),
    timestamp,
    payload,
    ...(message ? { message } : {}),
    ...(subtitle ? { subtitle } : {}),
    ...(item.action != null ? { action: item.action } : {}),
  }

  const createdRes = await IafItemSvc.createRelatedItems(collectionId, [notificationItem])
  return createdRes._list?.[0] || createdRes
}

/**
 * Ticket assignment/update notification — builds `payload.ticket` / `payload.alert`, then {@link createNotificationItem}.
 * @param {object} ticket - Ticket payload / row written to `tickets_coll`
 * @param {object | null} createdPlatformItem - Platform related item returned from create/update
 * @param {{ type?: string, recipientUserIds?: string[], recipientUserId?: string, userGroupRecipients?: string[], alert?: object, router?: object, creator?: { name?: string, email?: string, userId?: string }, sessionUser?: object, timestamp?: string }} [options]
 */
export async function createTicketNotification(ticket, createdPlatformItem = null, options = {}) {
  const notificationType = resolveNotificationTypeOption(options.type)
  const userGroupRecipients = normalizeUserGroupRecipients(options.userGroupRecipients)

  const recipientUserIds =
    Array.isArray(options.recipientUserIds) && options.recipientUserIds.length > 0
      ? normalizeRecipientUserIds({ recipientUserIds: options.recipientUserIds })
      : normalizeCreateRecipientUserIds({
          recipientUserId:
            options.recipientUserId != null
              ? options.recipientUserId
              : ticket?.assigneeUserId,
        })
  if (recipientUserIds.length === 0 && userGroupRecipients.length === 0) return null
  const primaryRecipientUserId = recipientUserIds[0]

  const creator =
    options.creator && typeof options.creator === 'object'
      ? {
          name: options.creator.name != null ? String(options.creator.name).trim() : '',
          email: options.creator.email != null ? String(options.creator.email).trim() : '',
          userId: normalizePlatformUserId(options.creator.userId),
        }
      : resolveUserProfileFromSessionUser(options.sessionUser)

  const alert = options.alert && typeof options.alert === 'object' ? options.alert : null
  const alertId =
    (alert ? getAlertItemIdForTicket(alert) : '') ||
    (ticket?.alertId != null && String(ticket.alertId).trim() !== ''
      ? String(ticket.alertId).trim()
      : '')

  const ticketDisplayId = ticket?.ticketId != null ? String(ticket.ticketId).trim() : ''
  const ticketItemId = relatedItemPrimaryPlatformId(createdPlatformItem)
  const assigned = primaryRecipientUserId
    ? await resolveAssigneeProfile(primaryRecipientUserId, ticket?.assignee)
    : { name: '', email: '' }
  const timestamp =
    options.timestamp != null && String(options.timestamp).trim() !== ''
      ? String(options.timestamp).trim()
      : notificationType === NOTIFICATION_TYPE.TICKET_UPDATED ||
          notificationType === NOTIFICATION_TYPE.TICKET_UNASSIGNED
        ? new Date().toISOString()
        : resolveNotificationTimestamp(ticket?.created)

  const ticketPayload = buildTicketPayloadSummary(ticket, {
    assigneeProfile: assigned,
    ticketItemId,
    alertId,
  })
  const alertPayload = buildAlertPayloadRef(alertId)

  const action =
    notificationType !== NOTIFICATION_TYPE.TICKET_UNASSIGNED && ticketDisplayId
      ? buildTicketNotificationAction(ticketDisplayId, options.router)
      : null

  const creatorDisplayName = creator.name || 'Someone'
  const message = getTicketNotificationHeadlineText(notificationType, creatorDisplayName)
  const subtitle =
    ticketPayload?.title != null && String(ticketPayload.title).trim() !== ''
      ? String(ticketPayload.title).trim()
      : ticket?.title != null
        ? String(ticket.title).trim()
        : ''

  return createNotificationItem({
    type: notificationType,
    recipientUserIds,
    userGroupRecipients,
    message,
    subtitle,
    payload: {
      ...(ticketPayload ? { ticket: ticketPayload } : {}),
      ...(alertPayload ? { alert: alertPayload } : {}),
    },
    creator,
    timestamp,
    ...(action ? { action } : {}),
  })
}

/**
 * Create the correct notification rows after a ticket update (assignee change vs field edit).
 *
 * @param {object} params
 * @param {object | null} params.previousRow - Ticket row before save
 * @param {object} params.ticket - Ticket payload written to `tickets_coll`
 * @param {object | null} params.platformItem - Platform related item id ref
 * @param {object} [params.alert]
 * @param {object} [params.router]
 * @param {{ name?: string, email?: string, userId?: string }} [params.creator]
 * @param {boolean} params.otherFieldsChanged - True when non-assignee fields changed
 */
export async function notifyTicketUpdateNotifications({
  previousRow,
  ticket,
  platformItem,
  alert,
  router,
  creator,
  otherFieldsChanged,
}) {
  const prevAssigneeUserId = normalizePlatformUserId(previousRow?.assigneeUserId)
  const nextAssigneeUserId = normalizePlatformUserId(ticket?.assigneeUserId)
  const assigneeChanged = prevAssigneeUserId !== nextAssigneeUserId

  const baseOpts = { alert, router, creator }
  const platformRef = platformItem

  if (assigneeChanged) {
    if (prevAssigneeUserId && prevAssigneeUserId !== nextAssigneeUserId) {
      await createTicketNotification(
        {
          ...ticket,
          assigneeUserId: prevAssigneeUserId,
          assignee: previousRow?.assignee != null ? String(previousRow.assignee) : '',
        },
        platformRef,
        {
          ...baseOpts,
          type: NOTIFICATION_TYPE.TICKET_UNASSIGNED,
          recipientUserId: prevAssigneeUserId,
        }
      )
    }

    if (nextAssigneeUserId && prevAssigneeUserId !== nextAssigneeUserId) {
      await createTicketNotification(ticket, platformRef, {
        ...baseOpts,
        type: NOTIFICATION_TYPE.TICKET_CREATED,
        recipientUserId: nextAssigneeUserId,
      })
    }

    return
  }

  if (otherFieldsChanged && nextAssigneeUserId) {
    await createTicketNotification(ticket, platformRef, {
      ...baseOpts,
      type: NOTIFICATION_TYPE.TICKET_UPDATED,
      recipientUserId: nextAssigneeUserId,
    })
  }
}

function buildNotificationReadForSessionUser(notification, userOrId, read) {
  const sessionUserIds = resolveSessionUserIdsFromArg(userOrId)
  let recipientUserIds = normalizeRecipientUserIds(notification)
  const readByUser = new Map(
    normalizeNotificationReadEntries(notification).map((entry) => [entry.user, entry.read])
  )

  for (const uid of recipientUserIds) {
    if (sessionUserIds.has(uid)) readByUser.set(uid, Boolean(read))
  }
  for (const sessionId of sessionUserIds) {
    readByUser.set(sessionId, Boolean(read))
    if (!recipientUserIds.includes(sessionId)) {
      recipientUserIds = [...recipientUserIds, sessionId]
    }
  }

  return recipientUserIds.map((user) => ({
    user,
    read: readByUser.has(user) ? Boolean(readByUser.get(user)) : false,
  }))
}

function buildNotificationPersistPayload(notification, userOrId, read) {
  const timestamp =
    notification.timestamp != null && String(notification.timestamp).trim() !== ''
      ? notification.timestamp
      : new Date().toISOString()
  const message =
    notification.message != null && String(notification.message).trim() !== ''
      ? String(notification.message).trim()
      : ''
  const subtitle =
    notification.subtitle != null && String(notification.subtitle).trim() !== ''
      ? String(notification.subtitle).trim()
      : ''
  const recipientUserIds = normalizeRecipientUserIds(notification)
  const userGroupRecipients = normalizeUserGroupRecipients(notification.userGroupRecipients)
  const payload = {
    type: notification.type,
    recipientUserIds,
    userGroupRecipients,
    notificationRead: buildNotificationReadForSessionUser(notification, userOrId, read),
    timestamp,
    payload:
      notification.payload && typeof notification.payload === 'object' ? notification.payload : {},
    creator:
      notification.creator && typeof notification.creator === 'object'
        ? notification.creator
        : { name: '', email: '' },
  }
  const creatorUserId = normalizePlatformUserId(
    notification.creatorUserId ?? notification.creator?.userId
  )
  if (creatorUserId) payload.creatorUserId = creatorUserId
  if (message) payload.message = message
  if (subtitle) payload.subtitle = subtitle
  if (notification.action != null) payload.action = notification.action
  return payload
}

export const markNotificationAsReadOrUnread = async (notification, acknowledged, userOrId) => {
  const notificationsCollection = await getNotificationsCollection()
  if (!notificationsCollection) {
    throw new Error('Notification collection (notifications_coll) is not available.')
  }
  const collectionId = collectionRelatedItemsId(notificationsCollection)
  const notificationId = notification?._id

  if (!collectionId || notificationId == null) {
    throw new Error('Notification collection or notification id is missing.')
  }

  const read = Boolean(acknowledged)
  const notificationItem = buildNotificationPersistPayload(notification, userOrId, read)

  return IafItemSvc.updateRelatedItem(collectionId, notificationId, notificationItem)
}

export const markNotificationsAsReadOrUnread = async (notifications, acknowledged, userOrId) => {
  const notificationsCollection = await getNotificationsCollection()
  const collectionId = collectionRelatedItemsId(notificationsCollection)

  if (!collectionId) {
    throw new Error('Notification collection is missing.')
  }

  const read = Boolean(acknowledged)
  const updates = (Array.isArray(notifications) ? notifications : [])
    .filter((notification) => notification?._id != null)
    .map((notification) =>
      IafItemSvc.updateRelatedItem(
        collectionId,
        notification._id,
        buildNotificationPersistPayload(notification, userOrId, read)
      )
    )

  return Promise.all(updates)
}

export const getNotificationItems = async () => {
  const notificationsCollection = await getNotificationsCollection()
  if (!notificationsCollection) return []

  const collectionId = collectionRelatedItemsId(notificationsCollection)
  if (!collectionId) return []

  const items = await fetchAllRelatedItemsBatched(collectionId, {}, null, {
    logLabel: 'notificationService.getNotificationItems',
  })
  return items.sort((a, b) => getTimestampMs(b) - getTimestampMs(a))
}

function filterRawNotificationsForDrawerUser(items, sessionUserIds) {
  return (Array.isArray(items) ? items : []).filter((item) => {
    if (!item || typeof item !== 'object') return false
    if (!notificationVisibleToSessionUser(item, sessionUserIds)) return false
    const matchingRecipient = normalizeRecipientUserIds(item).find((id) => sessionUserIds.has(id))
    const creatorId = recordCreatorUserId(item)
    if (creatorId && matchingRecipient && creatorId === matchingRecipient) return false
    const ts = item.timestamp ?? getNotificationTimestamp(item)
    const dayIso = getNotificationUtcDayIso({ timestamp: ts })
    return dayIso !== ''
  })
}

/**
 * All assignment notifications for the session user (newest first), no day limit.
 * @param {object | string} userOrId
 */
export async function getAllDrawerNotificationsForUser(userOrId) {
  const sessionUserIds = resolveSessionUserIdsFromArg(userOrId)
  try {
    const items = await getNotificationItems()
    const rows = filterRawNotificationsForDrawerUser(items, sessionUserIds)
      .map((item) => mapNotificationItemToDrawerRow(item, userOrId))
      .filter(Boolean)
    return sortDrawerNotificationsNewestFirst(rows)
  } catch (e) {
    console.warn('[notificationService] getAllDrawerNotificationsForUser failed', e)
    return []
  }
}
