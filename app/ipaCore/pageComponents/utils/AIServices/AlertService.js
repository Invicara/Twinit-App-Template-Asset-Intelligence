import { IafItemSvc } from '@dtplatform/platform-api'

import { fetchAllRelatedItemsBatched } from '../../../../services/relatedItemsPagination'

const BMS_ALERTS_COLLECTION_QUERY = {
  _userType: 'bms_alert_coll',
  _kind: 'collection',
}

let cachedBmsAlertsCollection = null

/**
 * Named user collection document for `bms_alert_coll` (short name `alert_coll` in Project Maker).
 * @returns {Promise<object | null>}
 */
export async function getBmsAlertsCollection() {
  if (cachedBmsAlertsCollection) return cachedBmsAlertsCollection

  try {
    const existingCollections = await IafItemSvc.getNamedUserItems({
      query: BMS_ALERTS_COLLECTION_QUERY,
    })

    if (!existingCollections || existingCollections._total === 0) {
      console.log('No Alerts collection found')
      return null
    }

    cachedBmsAlertsCollection = existingCollections._list[0]
    return cachedBmsAlertsCollection
  } catch (error) {
    console.error('ERROR: getBmsAlertsCollection', error)
    return null
  }
}

/** Id for `getRelatedItems` — matches historical AlertService behaviour. */
export function getBmsAlertsCollectionIdForRead(coll) {
  if (!coll) return ''
  if (coll._userItemId != null && String(coll._userItemId).trim() !== '') {
    return String(coll._userItemId).trim()
  }
  if (coll._id != null && String(coll._id).trim() !== '') {
    return String(coll._id).trim()
  }
  return ''
}

/** Id for `updateRelatedItem` — matches AlertCard / AlertInfoCard (`coll._id`). */
export function getBmsAlertsCollectionIdForUpdate(coll) {
  if (!coll) return ''
  if (coll._id != null && String(coll._id).trim() !== '') {
    return String(coll._id).trim()
  }
  if (coll._userItemId != null && String(coll._userItemId).trim() !== '') {
    return String(coll._userItemId).trim()
  }
  return ''
}

/**
 * Gets all alerts from `bms_alert_coll`.
 * @returns {Promise<Array>}
 */
export const getAlerts = async () => {
  try {
    const coll = await getBmsAlertsCollection()
    const collectionId = getBmsAlertsCollectionIdForRead(coll)
    if (!collectionId) return []

    const list = await fetchAllRelatedItemsBatched(collectionId, {}, null, {
      logLabel: 'AlertService.getAlerts',
    })
    list.sort((a, b) => new Date(b._createdAt) - new Date(a._createdAt))
    return list
  } catch (error) {
    console.error('ERROR: Getting user alerts')
    console.error(error)
    return []
  }
}

// --- Latest spark instant (string) — `sparks` may be date-keyed object or array ---

/**
 * @param {Array<[string, object]>} entries
 * @returns {string | undefined} `ts.val` of the chronologically latest spark
 */
function pickLatestTsValFromEntries(entries) {
  let maxMs = Number.NEGATIVE_INFINITY
  let best
  for (const [, s] of entries) {
    const v = s?.ts?.val
    if (v == null) continue
    const t = new Date(v).getTime()
    if (!Number.isNaN(t) && t >= maxMs) {
      maxMs = t
      best = v
    }
  }
  return best
}

/**
 * Best display/sort instant for an alert: latest spark `ts.val`, else sparkDetail, else synthetic from `sparkDate`.
 * @param {object | null | undefined} alert
 * @returns {string | undefined}
 */
export const getAlertLatestSparkTsVal = (alert) => {
  if (!alert || typeof alert !== 'object') return undefined

  const sparks = alert.sparks
  let fromSparks
  if (sparks != null) {
    if (Array.isArray(sparks) && sparks.length > 0) {
      fromSparks = pickLatestTsValFromEntries(sparks.map((s, i) => [String(i), s]))
    } else if (typeof sparks === 'object' && !Array.isArray(sparks)) {
      const keys = Object.keys(sparks)
      if (keys.length > 0) {
        fromSparks = pickLatestTsValFromEntries(keys.map((k) => [k, sparks[k]]))
      }
    }
  }
  if (fromSparks != null) return fromSparks
  if (alert.sparkDetail?.ts?.val != null) return alert.sparkDetail.ts.val
  if (alert.sparkDate != null) {
    const d = String(alert.sparkDate).slice(0, 10)
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return `${d}T12:00:00`
  }
  return undefined
}
