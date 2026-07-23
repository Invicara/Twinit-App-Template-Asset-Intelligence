import { IafItemSvc } from '@dtplatform/platform-api'

const DEFAULT_PAGE_SIZE = 200
const DEFAULT_FETCH_CHUNK = 5
const DEFAULT_MAX_PAGES = 100

/**
 * Load all related items for a collection — batched parallel pages (offset-based `getRelatedItems`).
 *
 * @param {string} collectionId
 * @param {object} [query]
 * @param {object | null} [ctx]
 * @param {{ pageSize?: number, chunk?: number, maxPages?: number, logLabel?: string }} [options]
 * @returns {Promise<object[]>}
 */
export async function fetchAllRelatedItemsBatched(
  collectionId,
  query = {},
  ctx = null,
  options = {}
) {
  if (!collectionId) return []

  const pageSize = options.pageSize ?? DEFAULT_PAGE_SIZE
  const chunk = options.chunk ?? DEFAULT_FETCH_CHUNK
  const maxPages = options.maxPages ?? DEFAULT_MAX_PAGES
  const logLabel = options.logLabel ?? 'fetchAllRelatedItemsBatched'

  const probe = await IafItemSvc.getRelatedItems(collectionId, query, ctx, {
    page: { _pageSize: 0, _offset: 0 },
  })

  let total = probe?._total != null ? Number(probe._total) : NaN
  if (total === 0) total = NaN
  if (!Number.isFinite(total) || total < 0) {
    const firstPage = await IafItemSvc.getRelatedItems(collectionId, query, ctx, {
      page: { _pageSize: pageSize, _offset: 0 },
    })
    const firstList = firstPage?._list ?? []
    if (firstList.length < pageSize) return firstList
    total = firstPage?._total != null ? Number(firstPage._total) : firstList.length
  }

  if (!Number.isFinite(total) || total <= 0) return []

  const uncappedIterations = Math.ceil(total / pageSize)
  const actualQueryIterations = Math.min(uncappedIterations, maxPages)
  if (uncappedIterations > maxPages) {
    console.warn(`[${logLabel}] capped at safety limit`, { total, maxPages })
  }

  const res = []
  let promises = []

  const queryPage = (pageIndex) =>
    IafItemSvc.getRelatedItems(collectionId, query, ctx, {
      page: {
        _pageSize: pageSize,
        _offset: (pageIndex - 1) * pageSize,
      },
    }).catch((err) => {
      throw err
    })

  for (let i = 1; i <= actualQueryIterations; i++) {
    promises.push(queryPage(i))

    if (i === actualQueryIterations || i % chunk === 0) {
      const promiseResult = await Promise.all(promises)
      promises = []
      for (const promise of promiseResult) {
        const pageContent = promise._list || promise
        if (Array.isArray(pageContent)) res.push(...pageContent)
      }
    }
  }

  return res
}
