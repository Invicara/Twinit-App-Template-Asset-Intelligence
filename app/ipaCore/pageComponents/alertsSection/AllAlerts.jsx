import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { Box, LinearProgress } from '@mui/material'
import { useSelector, useDispatch, useStore } from 'react-redux'
import { useLocation } from 'react-router-dom'

import './AllAlerts.scss'

import AIAssistantChat from '../../components/AIAssistantChat/AIAssistantChat'
import FilterPanel from '../../components/FilterPanel'
import SearchBar from '../../components/misc/SearchBar'
import TimeDropdown from '../../components/misc/TimeDropdown'
import AlertCard from './AlertCard'

import { getAlerts, getAlertLatestSparkTsVal } from '../utils/AIServices/AlertService'
import {
  aggregateTicketStatusForAlert,
  findAllTicketRowsForAlert,
  findRepresentativeTicketRowForAlert,
  isCanonicalTicketStatus,
  parseCanonicalTicketStatus,
} from '../../../services/ticketService'
import {
  getAllAlerts,
  getTodaysAlertsLoading,
  setAlertsData,
} from '../../redux/alerts'
import { fetchTickets, getTicketsRows } from '../../redux/tickets'
import {
  ALERT_SEVERITY_PATCH_EVENT,
  normalizeAlertSeverity,
  SELECTED_ALERT_CHANGED_EVENT,
} from '../../../services/selectedAlertNavigation'

const styles = {
  root: {
    display: 'flex',
    minHeight: '100vh',
    width: '100%',
    backgroundColor: '#F9F9F9',
  },
  filterColumn: {
    flexShrink: 0,
  },
  mainColumn: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    minHeight: '100vh',
    minWidth: 0,
    boxSizing: 'border-box',
    overflowX: 'hidden',
  },
  mainColumnBody: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    marginTop: { xs: 2, sm: 3, md: '40px' },
    minWidth: 0,
    px: { xs: 1, sm: 2, md: 2.5, lg: 3 },
  },
  loadingProgress: {
    width: '100%',
    flexShrink: 0,
    height: 10,
    borderRadius: 0,
    backgroundColor: '#C71784',
    '& .MuiLinearProgress-bar': {
      backgroundColor: '#FCE8F3',
    },
  },
  contentArea: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
    margin: 'auto',
    width: { xs: '100%', sm: '95%', md: '85%', lg: '75%', xl: '70%' },
    maxWidth: 850,
    minWidth: 0,
    boxSizing: 'border-box',
    alignSelf: 'stretch',
    px: { xs: 1.5, sm: 2, md: 2.5, lg: 3 },
    py: { xs: 2, sm: 2.5, md: 3 },
  },
  titleContainer: {
    maxWidth: '100%',
  },
  searchAndFilterContainer: {
    display: 'flex',
    flexWrap: 'nowrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: { xs: 1.5, sm: 2 },
    marginTop: { xs: 2, sm: '16px' },
  },
  searchBar: {
    width: { xs: '100%', sm: '70%' },
    minWidth: 0,
    maxWidth: { xs: '100%', sm: '100%' },
    flex: { xs: '1 1 100%', sm: '1 1 auto' },
  },
}

const filterOptions = [
  {
    label: 'Status',
    options: ['All', 'To Do', 'In Progress', 'Completed', 'Cancelled']
  },
  {
    label: 'Priority',
    options: ['All', 'Medium', 'Low', 'Major']
  },
  {
    label: 'Watch',
    options: ['All', 'Watched', 'Not Watched']
  }
]

let CUSTOM_DATE_RANGE_LABEL = 'Custom date range'

const datePickerOptions = [
  'All',
  'Last 24 hours',
  'Last 2 days',
  'Last 7 days',
  'Last 15 days',
  'Last 30 days',
  'Last 3 months',
  'Last 6 months',
  CUSTOM_DATE_RANGE_LABEL,
]

// ---------------------------------------------------------------------------
// All Alerts — pure helpers. Used by filteredAlerts / groupedAlerts & AlertCard props.
//
// Order: latest spark string (BMS payload) → time range → spark instant (ms) →
//        sort & cutoff → local day → group (Today / Yesterday / Older) → search
// ---------------------------------------------------------------------------

// --- Time range (must stay in sync with `datePickerOptions` / TimeDropdown) ---

/**
 * Maps the selected time dropdown label to the oldest spark instant to keep (inclusive).
 * @param {string} selectedTimeOption Label from `datePickerOptions` (e.g. `'Last 7 days'`).
 * @returns {number | null} Cutoff as epoch ms, or `null` when `'All'` / unknown — meaning no time filter.
 */
function getTimeRangeCutoffMs(selectedTimeOption) {
  const now = Date.now()
  switch (selectedTimeOption) {
    case 'All':
      return null
    case 'Last 24 hours':
      return now - 24 * 60 * 60 * 1000
    case 'Last 2 days':
      return now - 2 * 24 * 60 * 60 * 1000
    case 'Last 7 days':
      return now - 7 * 24 * 60 * 60 * 1000
    case 'Last 15 days':
      return now - 15 * 24 * 60 * 60 * 1000
    case 'Last 30 days':
      return now - 30 * 24 * 60 * 60 * 1000
    case 'Last 3 months': {
      const d = new Date()
      d.setMonth(d.getMonth() - 3)
      return d.getTime()
    }
    case 'Last 6 months': {
      const d = new Date()
      d.setMonth(d.getMonth() - 6)
      return d.getTime()
    }
    default:
      return null
  }
}

// --- Spark time (ms) — sort, cutoff filter; uses getAlertLatestSparkTsVal ---

/**
 * Latest spark instant for an alert as epoch ms, for ordering and comparisons.
 * @param {object | null | undefined} alert
 * @returns {number} Epoch ms, or `Number.NEGATIVE_INFINITY` if missing/invalid (sorts last).
 */
function alertSparkTimeMs(alert) {
  const v = getAlertLatestSparkTsVal(alert)
  if (v == null) return Number.NEGATIVE_INFINITY
  const t = new Date(v).getTime()
  return Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t
}

/**
 * Whether the alert’s spark time is on or after `cutoffMs`. Alerts with no valid time are excluded.
 * @param {object} alert
 * @param {number} cutoffMs Epoch ms (inclusive floor).
 * @returns {boolean}
 */
function alertSparkOnOrAfterCutoff(alert, cutoffMs) {
  const t = alertSparkTimeMs(alert)
  if (t === Number.NEGATIVE_INFINITY) return false
  return t >= cutoffMs
}

/**
 * Whether the alert’s spark time falls within the inclusive local calendar range [start, end].
 * @param {object} alert
 * @param {Date | null | undefined} rangeStartDate
 * @param {Date | null | undefined} rangeEndDate
 * @returns {boolean}
 */
function alertSparkInCustomRange(alert, rangeStartDate, rangeEndDate) {
  const t = alertSparkTimeMs(alert)
  if (t === Number.NEGATIVE_INFINITY) return false
  if (!rangeStartDate || !rangeEndDate) return true
  let startMs = startOfLocalDayMs(new Date(rangeStartDate))
  let endMs = startOfLocalDayMs(new Date(rangeEndDate))
  if (startMs > endMs) {
    const swap = startMs
    startMs = endMs
    endMs = swap
  }
  const rangeEndExclusive = endMs + 24 * 60 * 60 * 1000
  return t >= startMs && t < rangeEndExclusive
}

/**
 * Stable newest-first ordering. Alerts without a valid spark time sort to the end.
 * @param {unknown[]} list
 * @returns {unknown[]}
 */
function sortAlertsNewestFirst(list) {
  if (!Array.isArray(list) || list.length < 2) return list
  return [...list].sort((a, b) => alertSparkTimeMs(b) - alertSparkTimeMs(a))
}

// --- Group by calendar day (local) — Today / Yesterday / Older sections ---

/**
 * Start of the local calendar day for `d` (midnight local), epoch ms.
 * @param {Date} d
 * @returns {number}
 */
function startOfLocalDayMs(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

/**
 * Buckets alerts into today / yesterday / older using the local calendar (not UTC day boundaries).
 * Skips alerts with no valid latest spark instant. Does not mutate the input array.
 * @param {unknown} alertList
 * @returns {{ today: unknown[], yesterday: unknown[], older: unknown[] }}
 */
function organiseAlertsByDate(alertList) {
  const now = new Date()
  const todayStartMs = startOfLocalDayMs(now)

  const grouped = {
    today: [],
    yesterday: [],
    older: [],
  }

  if (!Array.isArray(alertList)) return grouped

  alertList.forEach((alert) => {
    const isoDate = getAlertLatestSparkTsVal(alert)
    if (!isoDate) return

    const alertDate = new Date(isoDate)
    if (Number.isNaN(alertDate.getTime())) return

    const alertDayStartMs = startOfLocalDayMs(alertDate)
    const diffDays = Math.round((todayStartMs - alertDayStartMs) / (24 * 60 * 60 * 1000))

    if (diffDays === 0) {
      grouped.today.push(alert)
    } else if (diffDays === 1) {
      grouped.yesterday.push(alert)
    } else {
      grouped.older.push(alert)
    }
  })

  return grouped
}

// --- Search — case-insensitive substring over fields we show or commonly surface ---

/**
 * Case-insensitive match across card-visible / typical alert fields. Empty or whitespace-only query matches all.
 * @param {object | null | undefined} alert
 * @param {string | null | undefined} rawQuery
 * @returns {boolean}
 */
function alertMatchesSearch(alert, rawQuery) {
  if (rawQuery == null || !String(rawQuery).trim()) return true
  const q = String(rawQuery).trim().toLowerCase()
  const hay = [
    alert?.meta?.ruleRef?.dis,
    alert?.meta?.dis,
    alert?.meta?.targetRef?.dis,
    typeof alert?.help === 'string' ? alert.help : '',
    alert?.name,
    getAlertLatestSparkTsVal(alert),
    alert?.sparkDetail?.ts?.val,
    alert?.ruleSparkTz,
    alert?.sparkDate,
  ]
  return hay.some((s) => s != null && String(s).toLowerCase().includes(q))
}

/**
 * When Status, Priority, and/or Watch checkboxes are set:
 * - Status uses aggregated ticket workflow (requires linked tickets).
 * - Priority uses alert `severity` from the KG dropdown (Low / Medium / Major), not ticket priority.
 * - Watch → Watched / Not Watched uses `acknowledged.read`.
 *
 * @param {object | null | undefined} alert
 * @param {object[]} ticketRows
 * @param {Record<string, string[]>} panelFilterSelection
 */
function alertMatchesPanelTicketFilters(alert, ticketRows, panelFilterSelection) {
  if (!panelFilterSelection || typeof panelFilterSelection !== 'object') return true

  const statusSelected = (panelFilterSelection.Status || []).filter((x) => x && x !== 'All')
  const prioritySelected = (panelFilterSelection.Priority || []).filter((x) => x && x !== 'All')
  const watchSelected = (panelFilterSelection.Watch || []).filter((x) => x && x !== 'All')

  if (statusSelected.length === 0 && prioritySelected.length === 0 && watchSelected.length === 0) {
    return true
  }

  if (statusSelected.length > 0) {
    const linked = findAllTicketRowsForAlert(alert, ticketRows).filter((row) =>
      isCanonicalTicketStatus(row?.status)
    )
    if (linked.length === 0) return false
    const aggregated = aggregateTicketStatusForAlert(alert, ticketRows)
    const normalized = parseCanonicalTicketStatus(aggregated)
    if (!normalized || !statusSelected.includes(normalized)) return false
  }

  if (prioritySelected.length > 0) {
    const alertPriority = normalizeAlertSeverity(alert)
    if (!prioritySelected.includes(alertPriority)) return false
  }

  if (watchSelected.length > 0) {
    const isWatched = Boolean(alert?.acknowledged?.read)
    const wantsWatched = watchSelected.includes('Watched')
    const wantsNotWatched = watchSelected.includes('Not Watched')
    if (wantsWatched && wantsNotWatched) {
    } else if (wantsWatched && !isWatched) {
      return false
    } else if (wantsNotWatched && isWatched) {
      return false
    }
  }

  return true
}

const AllAlerts = ({ user }) => {
  const [searchText, setSearchText] = useState('')
  const [alertsFetchLoading, setAlertsFetchLoading] = useState(true)
  const [panelFilterSelection, setPanelFilterSelection] = useState({})
  const [selectedTimeOption, setSelectedTimeOption] = useState('All')
  const [customRangeStart, setCustomRangeStart] = useState(new Date(Date.now() - 604800000).toLocaleDateString('en-US'))
  const [customRangeEnd, setCustomRangeEnd] = useState(new Date().toLocaleDateString('en-US'))

  const dispatch = useDispatch()
  const store = useStore()
  const allAlerts = useSelector(getAllAlerts)
  const alertsLoading = useSelector(getTodaysAlertsLoading)
  const tickets = useSelector(getTicketsRows)

  const location = useLocation()

  useEffect(() => {
    const filter = location.state?.filter
    if (!filter) return

    if (String(filter).toLowerCase() === 'watched') {
      setPanelFilterSelection({ Watch: ['Watched'] })
      return
    }

    if (datePickerOptions.includes(filter)) {
      setSelectedTimeOption(filter)
    }
  }, [location.state])

  const handleSearchChange = (e) => {
    setSearchText(e.target.value)
  }

  const alertsForView = allAlerts

  const handleAlertAckUpdated = useCallback(() => {}, [])

  const filteredAlerts = useMemo(() => {
    if (!alertsForView.length) return []

    let list = alertsForView
    if (selectedTimeOption === CUSTOM_DATE_RANGE_LABEL) {
      list = list.filter((a) =>
        alertSparkInCustomRange(a, customRangeStart, customRangeEnd)
      )
    } else {
      const cutoffMs = getTimeRangeCutoffMs(selectedTimeOption)
      if (cutoffMs != null) {
        list = list.filter((a) => alertSparkOnOrAfterCutoff(a, cutoffMs))
      }
    }
    list = list.filter((a) => alertMatchesSearch(a, searchText))
    list = list.filter((a) => alertMatchesPanelTicketFilters(a, tickets, panelFilterSelection))
    return sortAlertsNewestFirst(list)
  }, [
    alertsForView,
    selectedTimeOption,
    customRangeStart,
    customRangeEnd,
    searchText,
    tickets,
    panelFilterSelection,
  ])

  const groupedAlerts = useMemo(() => organiseAlertsByDate(filteredAlerts), [filteredAlerts])

  const showTopLoader =
    alertsFetchLoading || (alertsLoading && alertsForView.length === 0)

  useEffect(() => {
    dispatch(fetchTickets())
  }, [dispatch])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setAlertsFetchLoading(true)
      try {
        const list = await getAlerts().catch((e) => {
          console.error(e)
          return []
        })
        if (cancelled) return
        const raw = Array.isArray(list) ? list : []
        dispatch(setAlertsData(raw))
      } finally {
        if (!cancelled) setAlertsFetchLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [dispatch])

  /** Merge severity saved on KG into this page’s list without refetch (`ALERT_SEVERITY_PATCH_EVENT` or full selected-alert payload). */
  useEffect(() => {
    const mergeSeverityFromEvent = (ev) => {
      const payload = ev.detail
      if (!payload || typeof payload !== 'object' || payload._id == null) return
      const sev = payload.severity
      if (sev == null || sev === '') return
      const id = String(payload._id)
      const prev = getAllAlerts(store.getState())
      if (!Array.isArray(prev) || prev.length === 0) return
      let touched = false
      const next = prev.map((a) => {
        if (a == null || String(a._id) !== id) return a
        touched = true
        return { ...a, severity: sev }
      })
      if (touched) dispatch(setAlertsData(next))
    }
    window.addEventListener(ALERT_SEVERITY_PATCH_EVENT, mergeSeverityFromEvent)
    window.addEventListener(SELECTED_ALERT_CHANGED_EVENT, mergeSeverityFromEvent)
    return () => {
      window.removeEventListener(ALERT_SEVERITY_PATCH_EVENT, mergeSeverityFromEvent)
      window.removeEventListener(SELECTED_ALERT_CHANGED_EVENT, mergeSeverityFromEvent)
    }
  }, [dispatch, store])

  const handleFilterSelectionChange = (filteredSelection) => {
    setPanelFilterSelection(filteredSelection)
  }

  return (
    <Box sx={styles.root}>
      <Box sx={styles.filterColumn}>
        <FilterPanel filterData={filterOptions} onSelectionChange={handleFilterSelectionChange} selection={panelFilterSelection} />
      </Box>
      <Box sx={styles.mainColumn}>
        {showTopLoader ? <LinearProgress sx={styles.loadingProgress} /> : null}
        <Box sx={styles.mainColumnBody}>
          <Box sx={styles.contentArea}>
            <Box sx={styles.titleContainer}>
              <h1 className="all-alerts__title">All Alerts</h1>
            </Box>
            <p className="all-alerts__subtitle">
              Stay informed about your alerts without being overwhelmed.
            </p>
            <Box sx={styles.searchAndFilterContainer}>
              <SearchBar
                value={searchText}
                onChange={handleSearchChange}
                sx={styles.searchBar}
                textFieldProps={{ fullWidth: true }}
              />
              <TimeDropdown
                dateOptions={datePickerOptions}
                selectedTimeOption={selectedTimeOption}
                setSelectedTimeOption={setSelectedTimeOption}
                customRangeOptionLabel={CUSTOM_DATE_RANGE_LABEL}
                customRangeStart={customRangeStart}
                customRangeEnd={customRangeEnd}
                setCustomRangeStart={setCustomRangeStart}
                setCustomRangeEnd={setCustomRangeEnd}
              />
            </Box>

            <div style={{border: '1px solid #DCDCDC', margin: '24px 0px'}}></div>

            {!showTopLoader && alertsForView.length === 0 ? (
              <div className="all-alerts__empty">
                <div className="all-alerts__emptyMessage">
                  <img
                    src="/icons/no-active-alerts.svg"
                    alt=""
                    aria-hidden
                  />
                  <p className="all-alerts__emptyTitle">No alerts found</p>
                  <p className="all-alerts__emptySub">
                    No alerts have been triggered in your selected time period.
                  </p>
                </div>
              </div>
            ) : (
            <Box>
              {groupedAlerts?.today?.length > 0 && (
                <p className="all-alerts__timeHeading">Today</p>
              )}
              {groupedAlerts?.today?.map((alert, i) => (
                <AlertCard
                  key={alert._id ?? `${alert.name ?? 'alert'}-today-${i}`}
                  alert={alert}
                  user={user}
                  onAlertAckUpdated={handleAlertAckUpdated}
                  latestSparkTsVal={getAlertLatestSparkTsVal(alert)}
                  linkedTicket={findRepresentativeTicketRowForAlert(alert, tickets)}
                  aggregateTicketStatus={aggregateTicketStatusForAlert(alert, tickets)}
                />
              ))}
              {groupedAlerts?.yesterday?.length > 0 && (
                <p className="all-alerts__timeHeading">Yesterday</p>
              )}
              {groupedAlerts?.yesterday?.map((alert, i) => (
                <AlertCard
                  key={alert._id ?? `${alert.name ?? 'alert'}-yesterday-${i}`}
                  alert={alert}
                  user={user}
                  onAlertAckUpdated={handleAlertAckUpdated}
                  latestSparkTsVal={getAlertLatestSparkTsVal(alert)}
                  linkedTicket={findRepresentativeTicketRowForAlert(alert, tickets)}
                  aggregateTicketStatus={aggregateTicketStatusForAlert(alert, tickets)}
                />
              ))}
              {groupedAlerts?.older?.length > 0 && (
                <p className="all-alerts__timeHeading">Older</p>
              )}
              {groupedAlerts?.older?.map((alert, i) => (
                <AlertCard
                  key={alert._id ?? `${alert.name ?? 'alert'}-older-${i}`}
                  alert={alert}
                  user={user}
                  onAlertAckUpdated={handleAlertAckUpdated}
                  latestSparkTsVal={getAlertLatestSparkTsVal(alert)}
                  linkedTicket={findRepresentativeTicketRowForAlert(alert, tickets)}
                  aggregateTicketStatus={aggregateTicketStatusForAlert(alert, tickets)}
                />
              ))}
            </Box>
            )}
          </Box>
          <AIAssistantChat />
        </Box>
      </Box>
    </Box>
  )
}

export default AllAlerts
