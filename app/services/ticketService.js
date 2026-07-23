import { IafItemSvc, IafProj } from '@dtplatform/platform-api'

import { createTicketNotification, notifyTicketUpdateNotifications } from './notificationService'
import { fetchAllRelatedItemsBatched } from './relatedItemsPagination'
import { notifyTicketsChanged } from '../ipaCore/redux/tickets'

const TICKETS_COLLECTION_USER_TYPE = 'tickets_coll'
const TICKET_RECORDS_COLLECTION_USER_TYPE = 'ticket_records_coll'
const TICKETS_COLLECTION_KIND = 'collection'

/** Supported ticket workflow statuses — legacy values (e.g. Started, Pending) are excluded from the UI. */
export const TICKET_STATUS_OPTIONS = ['To Do', 'In Progress', 'Completed', 'Cancelled']

/**
 * @param {string | null | undefined} raw
 * @returns {boolean}
 */
export function isCanonicalTicketStatus(raw) {
  const s = raw != null ? String(raw).trim() : ''
  return TICKET_STATUS_OPTIONS.includes(s)
}

/**
 * @param {string | null | undefined} raw
 * @returns {'To Do' | 'In Progress' | 'Completed' | 'Cancelled' | null}
 */
export function parseCanonicalTicketStatus(raw) {
  const s = raw != null ? String(raw).trim() : ''
  return TICKET_STATUS_OPTIONS.includes(s) ? s : null
}

/**
 * Display ticket reference for the UI (not the platform related-item `_id`).
 * Standard RFC 4122 UUID v4 — same approach as platform / collection ids (`crypto.randomUUID`).
 */
export function generateNewTicketDisplayId() {
  try {
    return crypto.randomUUID()
  } catch {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0
      const v = c === 'x' ? r : (r & 0x3) | 0x8
      return v.toString(16)
    })
  }
}

async function getTicketsCollection() {
  const existingCollections = await IafItemSvc.getNamedUserItems({
    query: {
      _userType: TICKETS_COLLECTION_USER_TYPE,
      _kind: TICKETS_COLLECTION_KIND,
    },
  })
  if (!existingCollections || existingCollections._total === 0) return null
  return existingCollections._list[0]
}

async function getTicketRecordsCollection() {
  const existingCollections = await IafItemSvc.getNamedUserItems({
    query: {
      _userType: TICKET_RECORDS_COLLECTION_USER_TYPE,
      _kind: TICKETS_COLLECTION_KIND,
    },
  })
  if (!existingCollections || existingCollections._total === 0) return null
  return existingCollections._list[0]
}

/**
 * Snapshot of a ticket row for `ticket_records_coll` before hard-delete from `tickets_coll`.
 * @param {ReturnType<typeof mapTicketItemToRow>} row
 * @param {string} deletedIso - ISO-8601 timestamp of deletion
 */
function buildArchivedTicketRecord(row, deletedIso) {
  return {
    ticketId: row.ticketId != null ? String(row.ticketId) : '',
    title: row.title != null ? String(row.title) : '',
    description: row.description != null ? String(row.description) : '',
    status: row.status != null ? String(row.status) : 'To Do',
    priority: row.priority != null ? String(row.priority) : '',
    assignee: row.assignee != null ? String(row.assignee) : '',
    assigneeUserId: row.assigneeUserId != null ? String(row.assigneeUserId) : '',
    created: row.created != null ? String(row.created) : '',
    /** ISO instant when the ticket was last set to Completed (for charts / history). */
    completed: row.completed != null ? String(row.completed) : '',
    alertId: row.alertId != null ? String(row.alertId) : '',
    acknowledged: row.acknowledged != null ? String(row.acknowledged) : '',
    deleted: deletedIso,
    originalTicketItemId: row._itemId != null ? String(row._itemId) : '',
    originalTicketAltPlatformItemIds: Array.isArray(row._altPlatformItemIds)
      ? row._altPlatformItemIds.map((x) => String(x ?? '').trim()).filter(Boolean)
      : [],
  }
}

/**
 * Primary platform id for related-item APIs (`_id` preferred, then `_userItemId`, then `id`).
 * @param {object | null | undefined} item
 * @returns {string}
 */
export function relatedItemPrimaryPlatformId(item) {
  if (!item || typeof item !== 'object') return ''
  const a = item._id != null ? String(item._id).trim() : ''
  const b = item._userItemId != null ? String(item._userItemId).trim() : ''
  const c = item.id != null ? String(item.id).trim() : ''
  return a || b || c
}

/**
 * True if `itemId` refers to this mapped ticket row (primary or alternate platform id).
 * @param {{ _itemId?: string, _altPlatformItemIds?: string[] } | null | undefined} row
 * @param {string} itemId
 */
export function ticketRowMatchesPlatformItemId(row, itemId) {
  const t = itemId != null ? String(itemId).trim() : ''
  if (!t || !row || typeof row !== 'object') return false
  if (String(row._itemId ?? '').trim() === t) return true
  const alts = row._altPlatformItemIds
  if (Array.isArray(alts) && alts.some((x) => String(x ?? '').trim() === t)) return true
  return false
}

/**
 * @param {object} item - Related item from `tickets_coll`
 */
export function mapTicketItemToRow(item) {
  if (!item || typeof item !== 'object') {
    return {
      _itemId: '',
      _altPlatformItemIds: /** @type {string[]} */ ([]),
      ticketId: '',
      title: '',
      description: '',
      status: 'To Do',
      priority: '',
      assignee: '',
      assigneeUserId: '',
      created: '',
      completed: '',
      alertId: '',
      acknowledged: '',
    }
  }
  const created =
    item.created != null && String(item.created).trim() !== ''
      ? item.created
      : item._createdAt != null
        ? item._createdAt
        : ''
  const primary = relatedItemPrimaryPlatformId(item)
  const altRaw = [item._id, item._userItemId, item.id]
    .map((v) => (v != null ? String(v).trim() : ''))
    .filter((s) => s && s !== primary)
  const _altPlatformItemIds = [...new Set(altRaw)]
  return {
    _itemId: primary,
    _altPlatformItemIds,
    ticketId: item.ticketId != null ? String(item.ticketId) : '',
    title: item.title != null ? String(item.title) : '',
    description: item.description != null ? String(item.description) : '',
    status: item.status != null ? String(item.status) : 'To Do',
    priority: item.priority != null ? String(item.priority) : '',
    assignee: item.assignee != null ? String(item.assignee) : '',
    assigneeUserId: item.assigneeUserId != null ? String(item.assigneeUserId) : '',
    created,
    completed: item.completed != null ? String(item.completed) : '',
    alertId: item.alertId != null ? String(item.alertId) : '',
    acknowledged: item.acknowledged != null ? String(item.acknowledged).trim() : '',
  }
}

/**
 * Ticket row has been marked acknowledged (viewer name stored on the ticket).
 * @param {{ acknowledged?: string } | null | undefined} row
 */
export function isTicketAcknowledgedRow(row) {
  if (!row || typeof row !== 'object') return false
  const s = row.acknowledged != null ? String(row.acknowledged).trim() : ''
  return Boolean(s)
}

/**
 * Display name for a Passport / project user: prefer first + last when available (project roster).
 * @param {object | null | undefined} u
 * @returns {string}
 */
export function formatProjectUserDisplayName(u) {
  if (u == null || typeof u !== 'object') return ''
  const trim = (v) => (v == null ? '' : String(v).trim())

  const first = trim(u.firstName ?? u._firstname ?? u.givenName)
  const last = trim(u.lastName ?? u._lastname ?? u.familyName ?? u.surname)
  if (first && last) return `${first} ${last}`
  if (first) return first
  if (last) return last

  const full = trim(u._fullname)
  if (full) return full
  const name = trim(u._name)
  if (name) return name
  const em = trim(u.email ?? u._email)
  if (em) return em
  return u._id != null ? String(u._id) : ''
}

/** Closed / inactive workflow states — excluded from "active tickets" KPIs. */
const INACTIVE_TICKET_STATUSES = new Set(['Cancelled', 'Completed'])

/**
 * True when the ticket row counts as active (not cancelled or completed).
 * @param {{ status?: string } | null | undefined} row
 * @returns {boolean}
 */
export function isActiveTicketRow(row) {
  if (!row || typeof row !== 'object') return false
  const s = row.status != null ? String(row.status).trim() : ''
  return !INACTIVE_TICKET_STATUSES.has(s)
}

/**
 * Minimal row for charts: archived ticket span from `ticket_records_coll`.
 * @param {object} item - Related item from `ticket_records_coll`
 * @returns {{ priority: string, status: string, completed: string, created: string, deleted: string }}
 */
export function mapTicketRecordItemToSpanRow(item) {
  if (!item || typeof item !== 'object') {
    return { priority: '', status: '', completed: '', created: '', deleted: '' }
  }
  const created =
    item.created != null && String(item.created).trim() !== ''
      ? String(item.created).trim()
      : item._createdAt != null
        ? String(item._createdAt).trim()
        : ''
  const deleted =
    item.deleted != null && String(item.deleted).trim() !== ''
      ? String(item.deleted).trim()
      : ''
  return {
    priority: item.priority != null ? String(item.priority) : '',
    status: item.status != null ? String(item.status) : '',
    completed: item.completed != null ? String(item.completed) : '',
    created,
    deleted,
  }
}

/** @returns {Promise<Array<{ priority: string, status: string, completed: string, created: string, deleted: string }>>} Archived ticket spans */
export async function getTicketRecordRows() {
  try {
    const coll = await getTicketRecordsCollection()
    if (!coll) {
      return []
    }
    const list = await fetchAllRelatedItemsBatched(coll._userItemId, {}, null, {
      logLabel: 'ticketService.getTicketRecordRows',
    })
    return list
      .map(mapTicketRecordItemToSpanRow)
      .filter((row) => isCanonicalTicketStatus(row?.status))
  } catch (error) {
    console.error('ERROR: getTicketRecordRows', error)
    return []
  }
}

/** @returns {Promise<Array<object>>} Ticket table rows (see `mapTicketItemToRow`). */
export async function getTickets() {
  try {
    const coll = await getTicketsCollection()
    if (!coll) {
      console.log('No tickets collection found')
      return []
    }
    const list = await fetchAllRelatedItemsBatched(coll._userItemId, {}, null, {
      logLabel: 'ticketService.getTickets',
    })
    const rows = list.map(mapTicketItemToRow).filter((row) => isCanonicalTicketStatus(row?.status))
    rows.sort((a, b) => {
      const ta = new Date(a.created).getTime()
      const tb = new Date(b.created).getTime()
      if (Number.isNaN(ta) && Number.isNaN(tb)) return 0
      if (Number.isNaN(ta)) return 1
      if (Number.isNaN(tb)) return -1
      return tb - ta
    })
    return rows
  } catch (error) {
    console.error('ERROR: Getting tickets', error)
    return []
  }
}

/**
 * Users attached to the current project (via project user groups). Optional for assignee picker.
 * @returns {Promise<Array<{ id: string, label: string }>>}
 */
export async function getProjectAssignees() {
  try {
    const project = await IafProj.getCurrent()
    if (!project) return []
    const users = await IafProj.getUsers(project, {}, undefined)
    if (!Array.isArray(users)) return []
    const mapped = users.map((u) => ({
      id: u._id != null ? String(u._id) : '',
      label: formatProjectUserDisplayName(u),
    }))
    const seen = new Set()
    const deduped = []
    for (const row of mapped) {
      if (!row.id || !row.label || seen.has(row.id)) continue
      seen.add(row.id)
      deduped.push(row)
    }
    deduped.sort((a, b) => a.label.localeCompare(b.label))
    return deduped
  } catch (error) {
    console.error('ERROR: getProjectAssignees', error)
    return []
  }
}

/**
 * Distinct platform id strings for an alert (`_id` / `_userItemId` / `id` may differ; tickets may store any one).
 * @param {object | null | undefined} alert
 * @returns {string[]}
 */
export function getAlertItemIdCandidates(alert) {
  if (!alert || typeof alert !== 'object') return []
  const orderedKeys = /** @type {const} */ (['_id', '_userItemId', 'id'])
  const seen = new Set()
  const out = []
  for (const k of orderedKeys) {
    const v = alert[k]
    if (v == null || String(v).trim() === '') continue
    const s = String(v).trim()
    if (seen.has(s)) continue
    seen.add(s)
    out.push(s)
  }
  return out
}

/**
 * Canonical id to store on new tickets: prefer `_id`, then `_userItemId`, then `id`.
 * @param {object | null | undefined} alert
 * @returns {string}
 */
export function getAlertItemIdForTicket(alert) {
  const c = getAlertItemIdCandidates(alert)
  return c.length ? c[0] : ''
}

/**
 * Every ticket row linked to this alert (`alertId` matches any id variant on the alert).
 * @param {object | null | undefined} alert
 * @param {{ alertId?: string, _itemId?: string }[]} ticketRows
 * @returns {object[]}
 */
export function findAllTicketRowsForAlert(alert, ticketRows) {
  if (!alert || typeof alert !== 'object' || !Array.isArray(ticketRows)) return []
  const candidates = new Set(getAlertItemIdCandidates(alert))
  const primary = getAlertItemIdForTicket(alert)
  if (primary) candidates.add(String(primary).trim())
  const out = []
  for (const row of ticketRows) {
    if (!row || typeof row !== 'object') continue
    const rid = row.alertId != null ? String(row.alertId).trim() : ''
    if (!rid) continue
    if (candidates.has(rid)) out.push(row)
  }
  return out
}

/**
 * True when the ticket is still actionable on Knowledge Graph / lists (not Completed / Cancelled).
 * Non-canonical statuses are treated as inactive and hidden.
 * @param {{ status?: string } | null | undefined} row
 */
export function isTicketRowOpenActive(row) {
  const st = parseCanonicalTicketStatus(row?.status)
  if (!st) return false
  return st !== 'Completed' && st !== 'Cancelled'
}

/**
 * Linked tickets for this alert that are not Completed or Cancelled (includes To Do / In Progress).
 * @param {object | null | undefined} alert
 * @param {{ alertId?: string, status?: string }[]} ticketRows
 */
export function findOpenTicketRowsForAlert(alert, ticketRows) {
  return findAllTicketRowsForAlert(alert, ticketRows).filter(isTicketRowOpenActive)
}

/** Rank for choosing which linked ticket drives the alert-card priority icon (Major > Medium > Low). */
function ticketPriorityRankForDisplay(raw) {
  const p = raw != null ? String(raw).trim().toLowerCase() : ''
  if (p === 'major' || p === 'red' || p === 'high') return 3
  if (p === 'medium' || p === 'amber') return 2
  return 1
}

/**
 * One linked ticket row for alert-card chrome (priority icon): highest priority among links, then newest `created`.
 * @param {object | null | undefined} alert
 * @param {{ alertId?: string, priority?: string, created?: string }[]} ticketRows
 * @returns {object | null}
 */
export function findRepresentativeTicketRowForAlert(alert, ticketRows) {
  const rows = findAllTicketRowsForAlert(alert, ticketRows).filter((row) =>
    isCanonicalTicketStatus(row?.status)
  )
  if (rows.length === 0) return null
  if (rows.length === 1) return rows[0]
  let best = rows[0]
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i]
    const rankRow = ticketPriorityRankForDisplay(row?.priority)
    const rankBest = ticketPriorityRankForDisplay(best?.priority)
    if (rankRow > rankBest) {
      best = row
      continue
    }
    if (rankRow < rankBest) continue
    const tRow = row?.created != null ? new Date(row.created).getTime() : NaN
    const tBest = best?.created != null ? new Date(best.created).getTime() : NaN
    if (!Number.isNaN(tRow) && (Number.isNaN(tBest) || tRow > tBest)) best = row
  }
  return best
}

/**
 * @param {string | undefined} raw
 * @returns {'To Do' | 'In Progress' | 'Completed' | 'Cancelled' | null}
 */
function normalizeTicketStatusForAggregate(raw) {
  return parseCanonicalTicketStatus(raw)
}

/**
 * @param {{ created?: string }[]} rows
 * @returns {object | null}
 */
function pickNewestTicketRowByCreated(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return null
  let best = rows[0]
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i]
    const tRow = row?.created != null ? new Date(row.created).getTime() : NaN
    const tBest = best?.created != null ? new Date(best.created).getTime() : NaN
    if (!Number.isNaN(tRow) && (Number.isNaN(tBest) || tRow > tBest)) best = row
  }
  return best
}

/**
 * Single label for All Alerts cards when an alert has one or more tickets.
 * Priority: any To Do → To Do; then any In Progress → In Progress; then all Completed → Completed;
 * all Cancelled → Cancelled; mixed Completed/Cancelled (inactive only) → newest linked ticket's status.
 *
 * @param {object | null | undefined} alert
 * @param {{ alertId?: string, status?: string, created?: string }[]} ticketRows
 * @returns {string | null} `null` when there are no linked tickets (caller shows default / single-ticket UI).
 */
export function aggregateTicketStatusForAlert(alert, ticketRows) {
  const rows = findAllTicketRowsForAlert(alert, ticketRows).filter((row) =>
    isCanonicalTicketStatus(row?.status)
  )
  if (rows.length === 0) return null
  if (rows.length === 1) return normalizeTicketStatusForAggregate(rows[0].status)

  const normalized = rows
    .map((r) => normalizeTicketStatusForAggregate(r.status))
    .filter((s) => s != null)

  if (normalized.length === 0) return null
  if (normalized.some((s) => s === 'To Do')) return 'To Do'
  if (normalized.some((s) => s === 'In Progress')) return 'In Progress'
  if (normalized.every((s) => s === 'Completed')) return 'Completed'
  if (normalized.every((s) => s === 'Cancelled')) return 'Cancelled'

  const onlyCompletedOrCancelled = normalized.every((s) => s === 'Completed' || s === 'Cancelled')
  if (onlyCompletedOrCancelled) {
    const newest = pickNewestTicketRowByCreated(rows)
    return normalizeTicketStatusForAggregate(newest?.status)
  }

  return 'To Do'
}

/**
 * @param {object} payload
 * @param {string} payload.ticketId
 * @param {string} payload.title
 * @param {string} [payload.description]
 * @param {string} payload.priority
 * @param {string} [payload.alertId]
 * @param {object} [payload.alert] - If set, `alertId` on the ticket is taken from `alert._id` or `alert.id` (overrides string when present)
 * @param {string} [payload.assignee] - Display string stored on the ticket
 * @param {string} [payload.assigneeUserId]
 * @param {string} [payload.status]
 */
export async function createTicket(payload) {
  const coll = await getTicketsCollection()
  if (!coll) {
    throw new Error('Tickets collection (tickets_coll) is not available for this project.')
  }
  const created = new Date().toISOString()
  const alertItemId =
    getAlertItemIdForTicket(payload.alert) ||
    (payload.alertId != null && String(payload.alertId).trim() !== '' ? String(payload.alertId).trim() : '')
  const statusStr = payload.status != null ? String(payload.status) : 'To Do'
  const ticketDisplayId =
    payload.ticketId != null && String(payload.ticketId).trim() !== ''
      ? String(payload.ticketId).trim()
      : generateNewTicketDisplayId()
  const item = {
    ticketId: ticketDisplayId,
    title: payload.title,
    description: payload.description != null ? String(payload.description) : '',
    priority: payload.priority,
    alertId: alertItemId,
    status: statusStr,
    assignee: payload.assignee != null ? String(payload.assignee) : '',
    assigneeUserId: payload.assigneeUserId != null ? String(payload.assigneeUserId) : '',
    created,
    ...(statusStr === 'Completed' ? { completed: created } : {}),
    ...(payload.acknowledged != null && String(payload.acknowledged).trim() !== ''
      ? { acknowledged: String(payload.acknowledged).trim() }
      : {}),
  }
  const createdRes = await IafItemSvc.createRelatedItems(coll._userItemId, [item])
  const platformItem = createdRes._list?.[0] || null

  try {
    await createTicketNotification(item, platformItem, {
      type: 'ticket_created',
      alert: payload.alert,
      router: payload.router,
      creator: payload.creator,
    })
  } catch (e) {
    console.warn('[ticketService] createTicketNotification failed', e)
  }

  notifyTicketsChanged()
  return platformItem || createdRes
}

function normalizeTicketField(value) {
  return value != null ? String(value).trim() : ''
}

/** True when an edit save changed at least one ticket field (excluding preserved `created`). */
function ticketUpdatePayloadChanged(prevRow, payload, { nextStatus, nextAcknowledged }) {
  if (!prevRow || typeof prevRow !== 'object') return true

  const pairs = [
    ['ticketId', payload.ticketId],
    ['title', payload.title],
    ['description', payload.description],
    ['priority', payload.priority],
    ['alertId', payload.alertId],
    ['assignee', payload.assignee],
    ['assigneeUserId', payload.assigneeUserId],
  ]

  for (const [rowKey, payloadValue] of pairs) {
    const prevVal = normalizeTicketField(prevRow[rowKey])
    const nextVal = normalizeTicketField(payloadValue)
    if (prevVal !== nextVal) return true
  }

  const prevStatus = normalizeTicketField(prevRow.status)
  const nextStatusNorm = normalizeTicketField(nextStatus)
  if (prevStatus !== nextStatusNorm) return true

  const prevAck = normalizeTicketField(prevRow.acknowledged)
  const nextAck = normalizeTicketField(nextAcknowledged)
  if (prevAck !== nextAck) return true

  return false
}

function ticketUpdateNonAssigneeFieldsChanged(prevRow, payload, { nextStatus, nextAcknowledged }) {
  if (!prevRow || typeof prevRow !== 'object') return true

  const pairs = [
    ['ticketId', payload.ticketId],
    ['title', payload.title],
    ['description', payload.description],
    ['priority', payload.priority],
    ['alertId', payload.alertId],
  ]

  for (const [rowKey, payloadValue] of pairs) {
    const prevVal = normalizeTicketField(prevRow[rowKey])
    const nextVal = normalizeTicketField(payloadValue)
    if (prevVal !== nextVal) return true
  }

  const prevStatus = normalizeTicketField(prevRow.status)
  const nextStatusNorm = normalizeTicketField(nextStatus)
  if (prevStatus !== nextStatusNorm) return true

  const prevAck = normalizeTicketField(prevRow.acknowledged)
  const nextAck = normalizeTicketField(nextAcknowledged)
  if (prevAck !== nextAck) return true

  return false
}

/**
 * @param {string} itemId - Platform `_id` of the ticket related item (see `mapTicketItemToRow` `_itemId`)
 * @param {object} payload
 * @param {object} [payload.creator] - Session user profile for update notifications
 * @param {object} [payload.router]
 *
 * Original `created` is preserved from the existing ticket row (not taken from `payload`).
 */
export async function updateTicket(itemId, payload) {
  const coll = await getTicketsCollection()
  if (!coll) {
    throw new Error('Tickets collection (tickets_coll) is not available for this project.')
  }
  const id = itemId != null ? String(itemId).trim() : ''
  if (!id) {
    throw new Error('Ticket item id is required to update.')
  }

  const alertItemId =
    getAlertItemIdForTicket(payload.alert) ||
    (payload.alertId != null && String(payload.alertId).trim() !== '' ? String(payload.alertId).trim() : '')

  const rows = await getTickets()
  const selfRow = Array.isArray(rows) ? rows.find((r) => ticketRowMatchesPlatformItemId(r, id)) : null
  const updateId = selfRow && String(selfRow._itemId ?? '').trim() ? String(selfRow._itemId).trim() : id

  const nextStatus = payload.status != null ? String(payload.status).trim() : 'To Do'
  const prevStatus = selfRow?.status != null ? String(selfRow.status).trim() : ''
  const prevCompleted =
    selfRow && selfRow.completed != null ? String(selfRow.completed).trim() : ''

  let completedOut = ''
  if (nextStatus === 'Completed') {
    completedOut =
      prevStatus === 'Completed' && prevCompleted ? prevCompleted : new Date().toISOString()
  }

  const ackOut =
    payload.acknowledged !== undefined
      ? payload.acknowledged != null
        ? String(payload.acknowledged).trim()
        : ''
      : selfRow?.acknowledged != null
        ? String(selfRow.acknowledged).trim()
        : ''

  /** `created` is not edited in the UI; always carry forward so `updateRelatedItem` does not drop it. */
  const preservedCreated =
    selfRow?.created != null && String(selfRow.created).trim() !== ''
      ? String(selfRow.created).trim()
      : ''

  const updateBody = {
    ticketId: payload.ticketId != null ? String(payload.ticketId) : '',
    title: payload.title != null ? String(payload.title) : '',
    description: payload.description != null ? String(payload.description) : '',
    priority: payload.priority != null ? String(payload.priority) : '',
    alertId: alertItemId,
    status: nextStatus,
    assignee: payload.assignee != null ? String(payload.assignee) : '',
    assigneeUserId: payload.assigneeUserId != null ? String(payload.assigneeUserId) : '',
    completed: completedOut,
    acknowledged: ackOut,
    ...(preservedCreated ? { created: preservedCreated } : {}),
  }

  const collectionId = coll._id != null ? String(coll._id) : String(coll._userItemId ?? '')
  await IafItemSvc.updateRelatedItem(collectionId, updateId, updateBody)

  const changed = ticketUpdatePayloadChanged(
    selfRow,
    { ...payload, alertId: alertItemId },
    {
      nextStatus,
      nextAcknowledged: ackOut,
    }
  )

  if (changed) {
    try {
      await notifyTicketUpdateNotifications({
        previousRow: selfRow,
        ticket: updateBody,
        platformItem: { _id: updateId, _userItemId: updateId },
        alert: payload.alert,
        router: payload.router,
        creator: payload.creator,
        otherFieldsChanged: ticketUpdateNonAssigneeFieldsChanged(
          selfRow,
          { ...payload, alertId: alertItemId },
          {
            nextStatus,
            nextAcknowledged: ackOut,
          }
        ),
      })
    } catch (e) {
      console.warn('[ticketService] notifyTicketUpdateNotifications failed', e)
    }
  }

  notifyTicketsChanged()
}

/**
 * @param {string} itemId - Platform `_id` of the ticket related item (see `mapTicketItemToRow` `_itemId`)
 */
export async function deleteTicket(itemId) {
  const coll = await getTicketsCollection()
  if (!coll) {
    throw new Error('Tickets collection (tickets_coll) is not available for this project.')
  }
  const id = itemId != null ? String(itemId).trim() : ''
  if (!id) {
    throw new Error('Ticket item id is required to delete.')
  }

  const rows = await getTickets()
  const row = Array.isArray(rows) ? rows.find((r) => ticketRowMatchesPlatformItemId(r, id)) : null
  if (!row) {
    throw new Error('Ticket not found.')
  }

  const recordsColl = await getTicketRecordsCollection()
  if (!recordsColl) {
    throw new Error(
      'Ticket records collection (ticket_records_coll) is not available for this project. Run project setup to create it.'
    )
  }

  const deletedAt = new Date().toISOString()
  const archiveItem = buildArchivedTicketRecord(row, deletedAt)
  await IafItemSvc.createRelatedItems(recordsColl._userItemId, [archiveItem])

  const deleteId =
    row._itemId != null && String(row._itemId).trim() !== '' ? String(row._itemId).trim() : id
  const collectionId = coll._id != null ? String(coll._id) : String(coll._userItemId ?? '')
  await IafItemSvc.deleteRelatedItems(collectionId, [deleteId])
  notifyTicketsChanged()
}
