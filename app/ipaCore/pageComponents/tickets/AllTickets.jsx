import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  LinearProgress,
  Menu,
  MenuItem,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TablePagination,
  TableRow,
  TableSortLabel,
  Tooltip,
} from '@mui/material'
import MoreVertIcon from '@mui/icons-material/MoreVert'

import './AllTickets.scss'

import AIAssistantChat from '../../components/AIAssistantChat/AIAssistantChat'
import FilterPanel from '../../components/FilterPanel'
import SearchBar from '../../components/misc/SearchBar'
import CreateTicketDialog from './CreateTicketDialog'
import {
  deleteTicket,
  getProjectAssignees,
  isTicketAcknowledgedRow,
  parseCanonicalTicketStatus,
  ticketRowMatchesPlatformItemId,
} from '../../../services/ticketService'
import {
  parseAllTicketsCreatedFilterFromLocationHash,
  parseAllTicketsWatchFilterFromLocationHash,
  parseEditTicketIdFromLocationHash,
  stripTicketQueryFromLocationHash,
} from '../../../services/selectedAlertNavigation'
import { fetchTickets, getTicketsLoading, getTicketsRows } from '../../redux/tickets'

/** @typedef {{ _itemId?: string, ticketId?: string, title: string, description: string, status: string, priority: string, created: string, assignee: string, assigneeUserId?: string, alertId: string, acknowledged?: string }} TicketRow */

const FILTER_LABEL_STATUS = 'Status'
const FILTER_LABEL_PRIORITY = 'Priority'
const FILTER_LABEL_ASSIGNEE = 'Assignee'
const FILTER_LABEL_CREATED = 'Created'
const FILTER_LABEL_WATCH = 'Watch'

/**
 * Created date brackets use age in days since `created`, except **Today** which uses the local calendar day
 * (same rule as Tickets overview). Brackets: Today (calendar), Week 0–7d, 7–30d, 30–90d, 90–180d, 180–365d.
 *
 * @param {TicketRow} row
 * @returns {number}
 */
function ticketCreatedAtMs(row) {
  const raw = row?.created
  if (raw == null || !String(raw).trim()) return NaN
  const t = new Date(raw).getTime()
  return Number.isNaN(t) ? NaN : t
}

/**
 * Age of the ticket in fractional days (now − created). NaN if invalid; negative if created in the future.
 * @param {TicketRow} row
 */
function ticketAgeDays(row) {
  const ms = ticketCreatedAtMs(row)
  if (Number.isNaN(ms)) return NaN
  return (Date.now() - ms) / 86_400_000
}

/**
 * Local-calendar day match for `created` (same rule as Tickets overview).
 * @param {TicketRow} row
 */
function ticketCreatedToday(row) {
  const raw = row?.created
  if (raw == null || !String(raw).trim()) return false
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return false
  const now = new Date()
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  )
}

/**
 * @param {TicketRow} row
 * @param {string} pick - e.g. Today, Last Week, Last Month, … (not All)
 */
function ticketMatchesCreatedBracket(row, pick) {
  if (pick === 'Today') {
    return ticketCreatedToday(row)
  }
  const age = ticketAgeDays(row)
  if (Number.isNaN(age) || age < 0) return false
  switch (pick) {
    case 'Last Week':
      return age <= 7
    case 'Last Month':
      return age > 7 && age <= 30
    case 'Three Months':
      return age > 30 && age <= 90
    case 'Six Months':
      return age > 90 && age <= 180
    case 'One Year':
      return age > 180 && age <= 365
    default:
      return false
  }
}

/**
 * Compact dual-triangle sort glyph (shared by Title + Created headers).
 * MUI passes className onto the sort icon slot; default TableSortLabel rotation is disabled.
 */
const DualCaretSortIcon = React.forwardRef(function DualCaretSortIcon(props, ref) {
  const { className, ...rest } = props
  return (
    <Box
      ref={ref}
      component="span"
      className={['all-tickets-sort-dual', className].filter(Boolean).join(' ')}
      {...rest}
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        lineHeight: 0,
        color: 'rgba(0, 0, 0, 0.45)',
        transform: 'none !important',
        '.MuiTableSortLabel-root.Mui-active &': {
          color: 'rgba(0, 0, 0, 0.65)',
        },
      }}
    >
      <Box
        component="svg"
        width={11}
        height={19}
        viewBox="0 0 14 24"
        fill="currentColor"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden
        sx={{ display: 'block', overflow: 'visible' }}
      >
        <polygon className="all-tickets-sort-dual-up" points="7,3 11.2,10 2.8,10" />
        <polygon className="all-tickets-sort-dual-down" points="7,21 11.2,13.5 2.8,13.5" />
      </Box>
    </Box>
  )
})

/**
 * @param {Record<string, string[]> | undefined} selection
 * @param {string} label
 */
function panelPicksExcludingAll(selection, label) {
  const arr = selection?.[label]
  if (!Array.isArray(arr)) return []
  return arr.filter((x) => x !== 'All')
}

/**
 * OR within Status, Priority, Assignee, Created, and Watch; AND between those groups. "All" alone = no constraint on that group.
 * Assignee checkboxes store user ids (same as create dialog); legacy rows may only have display text.
 * Watch → Watched / Not Watched uses non-empty `acknowledged` (same as Tickets overview "Watching").
 * @param {TicketRow} row
 * @param {Record<string, string[]>} selection
 * @param {Map<string, string>} [assigneeLabelByUserId]
 */

/** Completed and cancelled rows are hidden from the table until explicitly selected under Status. */
function isHiddenClosedTicketStatusByDefault(st) {
  return st === 'Completed' || st === 'Cancelled'
}

function ticketMatchesPanelFilters(row, selection, assigneeLabelByUserId) {
  const st = parseCanonicalTicketStatus(row.status)
  if (!st) return false

  const statusPicks = panelPicksExcludingAll(selection, FILTER_LABEL_STATUS)

  if (statusPicks.length === 0) {
    if (isHiddenClosedTicketStatusByDefault(st)) return false
  } else if (!statusPicks.includes(st)) {
    return false
  }

  const priorityPicks = panelPicksExcludingAll(selection, FILTER_LABEL_PRIORITY)
  const assigneePicks = panelPicksExcludingAll(selection, FILTER_LABEL_ASSIGNEE)
  if (priorityPicks.length > 0) {
    const pr = row.priority != null ? String(row.priority) : ''
    if (!priorityPicks.includes(pr)) return false
  }
  if (assigneePicks.length > 0) {
    const rowUserId = row.assigneeUserId != null ? String(row.assigneeUserId).trim() : ''
    const display = row.assignee != null ? String(row.assignee).trim() : ''
    const matchesPick = assigneePicks.some((pickId) => {
      if (rowUserId && pickId === rowUserId) return true
      const rosterLabel = assigneeLabelByUserId?.get(pickId)
      if (rosterLabel && display && String(rosterLabel).trim() === display) return true
      return false
    })
    if (!matchesPick) return false
  }

  const createdPicks = panelPicksExcludingAll(selection, FILTER_LABEL_CREATED)
  if (createdPicks.length > 0) {
    const matchesBracket = createdPicks.some((pick) => ticketMatchesCreatedBracket(row, pick))
    if (!matchesBracket) return false
  }

  const watchPicks = panelPicksExcludingAll(selection, FILTER_LABEL_WATCH)
  if (watchPicks.length > 0) {
    const isWatched = isTicketAcknowledgedRow(row)
    const wantsWatched = watchPicks.includes('Watched')
    const wantsNotWatched = watchPicks.includes('Not Watched')
    if (wantsWatched && wantsNotWatched) {
      // Both selected — equivalent to "All" for this category.
    } else if (wantsWatched && !isWatched) {
      return false
    } else if (wantsNotWatched && isWatched) {
      return false
    }
  }

  return true
}

const STATUS_FILTER_OPTIONS = ['All', 'To Do', 'In Progress', 'Completed', 'Cancelled']
const PRIORITY_FILTER_OPTIONS = ['All', 'Low', 'Medium', 'Major']
const CREATED_DATE_FILTER_OPTIONS = [
  'All',
  'Today',
  'Last Week',
  'Last Month',
  'Three Months',
  'Six Months',
  'One Year',
]
const WATCHED_FILTER_OPTIONS = ['All', 'Watched', 'Not Watched']

const styles = {
  root: {
    display: 'flex',
    minHeight: '100vh',
    width: '100%',
    backgroundColor: '#F9F9F9',
  },
  filterColumn: { flexShrink: 0 },
  mainColumn: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    minHeight: '100vh',
    minWidth: 0,
    boxSizing: 'border-box',
    overflowX: 'hidden',
  },
  /** Same placement as All Alerts: full-bleed strip along the top of the main column (not inside content max-width). */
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
  mainColumnBody: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    marginTop: { xs: 2, sm: 3, md: '40px' },
    minWidth: 0,
    /* Single gutter between FilterPanel and main content; table uses the rest of the row. */
    pl: '20px',
    pr: { xs: 1, sm: 2, md: 2.5, lg: 3 },
  },
  contentArea: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
    margin: 0,
    width: '100%',
    maxWidth: 'none',
    minWidth: 0,
    boxSizing: 'border-box',
    alignSelf: 'stretch',
    px: 0,
    py: { xs: 2, sm: 2.5, md: 3 },
  },
  titleContainer: { maxWidth: '100%' },
  toolbar: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 2,
    marginTop: { xs: 2, sm: '16px' },
  },
  searchBar: {
    flex: '1 1 240px',
    minWidth: 0,
    maxWidth: { xs: '100%', sm: 480 },
  },
  newTicketBtn: {
    flexShrink: 0,
    borderRadius: 1,
    px: 2.5,
    py: 1,
    fontWeight: 600,
    textTransform: 'none',
    backgroundColor: '#DF158C',
    color: '#fff',
    '&:hover': { backgroundColor: '#c01278' },
  },
  tableOuter: {
    mt: 2,
    border: '1px solid #DCDCDC',
    borderRadius: 1,
    overflow: 'hidden',
    bgcolor: '#fff',
  },
  /** Horizontal scroll when table is wider than the viewport; table `minWidth` drives overflow. */
  tableScroll: {
    width: '100%',
    overflowX: 'auto',
    overflowY: 'hidden',
    /** Keeps the grid from feeling cramped when there are few rows (~header + a few data rows). */
    minHeight: 240,
  },
  table: {
    tableLayout: 'fixed',
    width: '100%',
    minWidth: 1096,
  },
  /** Title / description are primary but slightly narrower; other columns get a bit more room. Percents sum to 100% (excluding actions). */
  colTitle: { minWidth: 200, width: '24%', maxWidth: 'none' },
  colDescription: { minWidth: 240, width: '25%', maxWidth: 'none' },
  colStatus: { minWidth: 100, width: '9%', maxWidth: 'none' },
  colPriority: { minWidth: 100, width: '9%', maxWidth: 'none' },
  colAssignee: { minWidth: 120, width: '11%', maxWidth: 'none' },
  colCreated: { minWidth: 152, width: '12%', maxWidth: 'none' },
  colAlert: { minWidth: 128, width: '10%', maxWidth: 'none' },
  tableHeadRow: {
    height: 48,
    '& th': {
      height: 48,
      maxHeight: 48,
      boxSizing: 'border-box',
      verticalAlign: 'middle',
    },
  },
  tableHeadCell: {
    fontWeight: 700,
    fontSize: 12,
    letterSpacing: '0.04em',
    color: '#5d5d5d',
    textTransform: 'uppercase',
    borderBottom: '1px solid #E8E8E8',
    bgcolor: '#F5F5F5',
    py: 0,
    px: 1.5,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  tableBodyRow: {
    height: 40,
    '& td': {
      height: 40,
      maxHeight: 40,
      boxSizing: 'border-box',
      verticalAlign: 'middle',
    },
  },
  tableBodyCell: {
    fontSize: 14,
    color: '#1d1d1d',
    borderBottom: '1px solid #ECECEC',
    py: 0,
    px: 1.5,
    overflow: 'hidden',
    maxWidth: 0,
  },
  titleCell: { fontWeight: 600 },
  actionsHeadCell: { width: 56, minWidth: 56, maxWidth: 56, overflow: 'visible' },
  actionsBodyCell: {
    width: 56,
    minWidth: 56,
    maxWidth: 56,
    px: 0.5,
    textAlign: 'center',
    overflow: 'visible',
  },
  tableEmptyRow: {
    '& td': {
      height: 'auto',
      maxHeight: 'none',
      py: 3,
    },
  },
  /** Root chrome + actions row; label slots use `slotProps` (see `TABLE_PAGINATION_SLOT_PROPS`). */
  tablePaginationRoot: {
    borderTop: '1px solid #ECECEC',
    '& .MuiTablePagination-actions': {
      display: 'flex',
      alignItems: 'center',
      alignSelf: 'center',
    },
  },
}

/** Applied via `slotProps` so styles hit the `p` / Toolbar slots (nested `sx` on root was not winning in the app shell). */
const TABLE_PAGINATION_SLOT_PROPS = {
  toolbar: {
    sx: {
      alignItems: 'center',
      minHeight: 52,
      py: 1,
      boxSizing: 'border-box',
    },
  },
  selectLabel: {
    sx: {
      m: 0,
      display: 'inline-flex',
      alignItems: 'center',
      alignSelf: 'center',
      minHeight: 40,
      lineHeight: 1,
      boxSizing: 'border-box',
    },
  },
  displayedRows: {
    sx: {
      m: 0,
      display: 'inline-flex',
      alignItems: 'center',
      alignSelf: 'center',
      minHeight: 40,
      pt: 0,
      lineHeight: 1,
      boxSizing: 'border-box',
    },
  },
  select: {
    sx: {
      alignSelf: 'center',
      mt: 0,
      mb: 0,
    },
  },
}

/** Full-width sort header: label ellipsis + dual caret at end; icon stays visible when column is not active. */
const SORT_LABEL_LAYOUT_SX = {
  width: '100%',
  justifyContent: 'space-between',
  gap: 0.5,
  '& .MuiTableSortLabel-icon': {
    opacity: '1 !important',
  },
  '& .MuiTableSortLabel-content': {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
}

/** @param {boolean} isActiveColumn */
function sortLabelPolygonSx(isActiveColumn) {
  if (!isActiveColumn) {
    return {
      '& .all-tickets-sort-dual-up': { fill: 'rgba(0, 0, 0, 0.38) !important' },
      '& .all-tickets-sort-dual-down': { fill: 'rgba(0, 0, 0, 0.38) !important' },
    }
  }
  return {
    '&.MuiTableSortLabel-directionAsc .all-tickets-sort-dual-up': { fill: 'rgba(0, 0, 0, 0.87)' },
    '&.MuiTableSortLabel-directionAsc .all-tickets-sort-dual-down': { fill: 'rgba(0, 0, 0, 0.32)' },
    '&.MuiTableSortLabel-directionDesc .all-tickets-sort-dual-up': { fill: 'rgba(0, 0, 0, 0.32)' },
    '&.MuiTableSortLabel-directionDesc .all-tickets-sort-dual-down': { fill: 'rgba(0, 0, 0, 0.87)' },
  }
}

/**
 * Single-line cell: ellipsis when overflow; hover shows full text in a tooltip.
 * @param {{ title: string, children: React.ReactNode, sx?: object }} props
 */
function EllipsisTooltip({ title, children, sx }) {
  const full = title == null ? '' : String(title)
  const body = (
    <Box
      component="span"
      sx={{
        display: 'block',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        minWidth: 0,
        width: '100%',
        ...sx,
      }}
    >
      {children}
    </Box>
  )
  if (!full) return body
  return (
    <Tooltip title={full} placement="top" enterDelay={400} slotProps={{ popper: { sx: { maxWidth: 480 } } }}>
      {body}
    </Tooltip>
  )
}

/**
 * @param {TicketRow} row
 * @param {string} rawQuery
 */
function ticketMatchesSearch(row, rawQuery) {
  if (rawQuery == null || !String(rawQuery).trim()) return true
  const q = String(rawQuery).trim().toLowerCase()
  const hay = [
    row.title,
    row.description,
    row.status,
    row.priority,
    row.assignee,
    row.created,
    row.alertId,
    row.ticketId,
  ]
  return hay.some((s) => s != null && String(s).toLowerCase().includes(q))
}

/**
 * @param {string} created
 */
function formatCreatedDisplay(created) {
  if (created == null || !String(created).trim()) return '—'
  const d = new Date(created)
  if (Number.isNaN(d.getTime())) return created
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

export default function AllTickets() {
  const dispatch = useDispatch()
  const tickets = useSelector(getTicketsRows)
  const ticketsLoading = useSelector(getTicketsLoading)

  const [searchText, setSearchText] = useState('')
  const [page, setPage] = useState(0)
  const [rowsPerPage, setRowsPerPage] = useState(10)
  const [sortColumn, setSortColumn] = useState(/** @type {'title' | 'created'} */ ('title'))
  const [order, setOrder] = useState(/** @type {'asc' | 'desc'} */ ('asc'))
  const [ticketDialogOpen, setTicketDialogOpen] = useState(false)
  const [ticketDialogMode, setTicketDialogMode] = useState(/** @type {'create' | 'edit'} */ ('create'))
  const [editTicketRow, setEditTicketRow] = useState(/** @type {TicketRow | null} */ (null))
  const [createDefaults, setCreateDefaults] = useState(
    /** @type {{ initialTicketId?: string | null, initialName?: string | null, initialAlertId?: string | null }} */ ({})
  )
  const [rowMenuAnchor, setRowMenuAnchor] = useState(/** @type {null | HTMLElement} */ (null))
  const [rowMenuTicket, setRowMenuTicket] = useState(/** @type {TicketRow | null} */ (null))
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [pendingDeleteTicket, setPendingDeleteTicket] = useState(/** @type {TicketRow | null} */ (null))
  const [deleteInProgress, setDeleteInProgress] = useState(false)
  const [panelFilterSelection, setPanelFilterSelection] = useState(/** @type {Record<string, string[]>} */ ({}))
  const [projectAssignees, setProjectAssignees] = useState(/** @type {{ id: string, label: string }[]} */ ([]))
  const [hashLinkNonce, setHashLinkNonce] = useState(0)

  const assigneeLabelByUserId = useMemo(() => {
    const m = new Map()
    projectAssignees.forEach((a) => {
      if (a.id) m.set(String(a.id), a.label != null ? String(a.label) : '')
    })
    return m
  }, [projectAssignees])

  useEffect(() => {
    dispatch(fetchTickets())
  }, [dispatch])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const rows = await getProjectAssignees()
        if (!cancelled) setProjectAssignees(Array.isArray(rows) ? rows : [])
      } catch (e) {
        console.error(e)
        if (!cancelled) setProjectAssignees([])
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const bump = () => setHashLinkNonce((n) => n + 1)
    window.addEventListener('hashchange', bump)
    return () => window.removeEventListener('hashchange', bump)
  }, [])

  /** `#…?watch=watched` / `#…?created=today`: pre-select panel filters from Tickets overview (or hash changes). */
  useEffect(() => {
    const watchFilter = parseAllTicketsWatchFilterFromLocationHash()
    const createdFilter = parseAllTicketsCreatedFilterFromLocationHash()
    /** @type {Record<string, string[]>} */
    const next = {}
    if (String(watchFilter).toLowerCase() === 'watched') {
      next.Watch = ['Watched']
    }
    if (String(createdFilter).toLowerCase() === 'today') {
      next.Created = ['Today']
    }
    if (Object.keys(next).length > 0) {
      setPanelFilterSelection(next)
    }
  }, [hashLinkNonce])

  /** `#…?editTicket=<displayId>`: open edit-ticket dialog when this page loads with share link or hash changes. */
  useEffect(() => {
    const id = parseEditTicketIdFromLocationHash()
    if (!id) return
    if (ticketsLoading) return

    const row = tickets.find((r) => (
      String(r?.ticketId ?? '').trim() === id ||
      ticketRowMatchesPlatformItemId(r, id)
    ))
    if (row && String(row._itemId ?? '').trim()) {
      setEditTicketRow(row)
      setTicketDialogMode('edit')
      setTicketDialogOpen(true)
    }
  }, [tickets, ticketsLoading, hashLinkNonce])

  const filterPanelData = useMemo(() => {
    const assigneeOptions = [
      'All',
      ...projectAssignees
        .filter((r) => r.id && String(r.id).trim() && r.label && String(r.label).trim())
        .map((r) => ({ value: String(r.id), label: String(r.label) })),
    ]
    return [
      { label: FILTER_LABEL_STATUS, options: STATUS_FILTER_OPTIONS },
      { label: FILTER_LABEL_PRIORITY, options: PRIORITY_FILTER_OPTIONS },
      { label: FILTER_LABEL_ASSIGNEE, options: assigneeOptions },
      { label: FILTER_LABEL_CREATED, options: CREATED_DATE_FILTER_OPTIONS },
      { label: FILTER_LABEL_WATCH, options: WATCHED_FILTER_OPTIONS },
    ]
  }, [projectAssignees])

  const filtered = useMemo(
    () =>
      tickets.filter(
        (t) =>
          ticketMatchesSearch(t, searchText) &&
          ticketMatchesPanelFilters(t, panelFilterSelection, assigneeLabelByUserId)
      ),
    [tickets, searchText, panelFilterSelection, assigneeLabelByUserId]
  )

  const hasActivePanelFilters = useMemo(() => {
    return (
      panelPicksExcludingAll(panelFilterSelection, FILTER_LABEL_STATUS).length > 0 ||
      panelPicksExcludingAll(panelFilterSelection, FILTER_LABEL_PRIORITY).length > 0 ||
      panelPicksExcludingAll(panelFilterSelection, FILTER_LABEL_ASSIGNEE).length > 0 ||
      panelPicksExcludingAll(panelFilterSelection, FILTER_LABEL_CREATED).length > 0 ||
      panelPicksExcludingAll(panelFilterSelection, FILTER_LABEL_WATCH).length > 0
    )
  }, [panelFilterSelection])

  const emptyTableHiddenClosedHint = useMemo(() => {
    if (filtered.length > 0 || tickets.length === 0 || String(searchText).trim()) return null
    if (hasActivePanelFilters) return null
    const statusPicks = panelPicksExcludingAll(panelFilterSelection, FILTER_LABEL_STATUS)
    if (statusPicks.length > 0) return null

    const statuses = tickets.map((t) => parseCanonicalTicketStatus(t.status)).filter(Boolean)
    if (!statuses.every((st) => isHiddenClosedTicketStatusByDefault(st))) return null

    const allCompleted = statuses.every((st) => st === 'Completed')
    const allCancelled = statuses.every((st) => st === 'Cancelled')
    if (allCompleted) return 'completed'
    if (allCancelled) return 'cancelled'
    return 'closed'
  }, [filtered.length, tickets, searchText, hasActivePanelFilters, panelFilterSelection])

  const handlePanelFilterChange = useCallback((next) => {
    setPanelFilterSelection(next)
    setPage(0)
  }, [])

  const toggleSort = useCallback((column) => {
    setSortColumn((prev) => {
      if (prev === column) {
        setOrder((o) => (o === 'asc' ? 'desc' : 'asc'))
        return prev
      }
      setOrder(column === 'created' ? 'desc' : 'asc')
      return column
    })
    setPage(0)
  }, [])

  const sorted = useMemo(() => {
    if (sortColumn === 'created') {
      const dir = order === 'asc' ? 1 : -1
      return [...filtered].sort((a, b) => {
        const ta = ticketCreatedAtMs(a)
        const tb = ticketCreatedAtMs(b)
        const na = Number.isNaN(ta)
        const nb = Number.isNaN(tb)
        if (na && nb) return 0
        if (na) return 1
        if (nb) return -1
        return dir * (ta - tb)
      })
    }
    const dir = order === 'asc' ? 1 : -1
    return [...filtered].sort((a, b) => dir * String(a.title).localeCompare(String(b.title)))
  }, [filtered, order, sortColumn])

  const titleSortLabelSx = useMemo(
    () => ({
      ...SORT_LABEL_LAYOUT_SX,
      maxWidth: '100%',
      ...sortLabelPolygonSx(sortColumn === 'title'),
    }),
    [sortColumn]
  )

  const createdSortLabelSx = useMemo(
    () => ({
      ...SORT_LABEL_LAYOUT_SX,
      maxWidth: '100%',
      ...sortLabelPolygonSx(sortColumn === 'created'),
    }),
    [sortColumn]
  )

  const pageRows = useMemo(
    () => sorted.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage),
    [sorted, page, rowsPerPage]
  )

  const handleChangePage = (_e, next) => {
    setPage(next)
  }

  const handleChangeRowsPerPage = (e) => {
    setRowsPerPage(parseInt(e.target.value, 10))
    setPage(0)
  }

  const handleSearchChange = (e) => {
    setSearchText(e.target.value)
    setPage(0)
  }

  const closeRowMenu = useCallback(() => {
    setRowMenuAnchor(null)
    setRowMenuTicket(null)
  }, [])

  const openRowMenu = useCallback((e, row) => {
    setRowMenuAnchor(e.currentTarget)
    setRowMenuTicket(row)
  }, [])

  const closeTicketDialog = useCallback(() => {
    setTicketDialogOpen(false)
    setTicketDialogMode('create')
    setEditTicketRow(null)
    stripTicketQueryFromLocationHash()
  }, [])

  const openNewTicketDialog = useCallback(() => {
    setCreateDefaults({})
    setTicketDialogMode('create')
    setEditTicketRow(null)
    setTicketDialogOpen(true)
  }, [])

  const openEditTicketDialog = useCallback(() => {
    if (!rowMenuTicket?._itemId) return
    setEditTicketRow(rowMenuTicket)
    setTicketDialogMode('edit')
    setTicketDialogOpen(true)
    closeRowMenu()
  }, [rowMenuTicket, closeRowMenu])

  const closeDeleteDialog = useCallback(() => {
    if (deleteInProgress) return
    setDeleteDialogOpen(false)
    setPendingDeleteTicket(null)
  }, [deleteInProgress])

  const openDeleteTicketConfirm = useCallback(() => {
    if (!rowMenuTicket?._itemId) return
    setPendingDeleteTicket(rowMenuTicket)
    setDeleteDialogOpen(true)
    closeRowMenu()
  }, [rowMenuTicket, closeRowMenu])

  const confirmDeleteTicket = useCallback(async () => {
    if (!pendingDeleteTicket?._itemId) return
    setDeleteInProgress(true)
    try {
      await deleteTicket(pendingDeleteTicket._itemId)
      setDeleteDialogOpen(false)
      setPendingDeleteTicket(null)
    } catch (e) {
      console.error(e)
    } finally {
      setDeleteInProgress(false)
    }
  }, [pendingDeleteTicket])

  const deleteDialogTicketName = useMemo(() => {
    const t = pendingDeleteTicket
    if (!t) return ''
    const title = t.title != null ? String(t.title).trim() : ''
    if (title) return title
    const tid = t.ticketId != null ? String(t.ticketId).trim() : ''
    if (tid) return tid
    return 'this ticket'
  }, [pendingDeleteTicket])

  return (
    <Box sx={styles.root}>
      <Box sx={styles.filterColumn}>
        <FilterPanel
          filterData={filterPanelData}
          selection={panelFilterSelection}
          onSelectionChange={handlePanelFilterChange}
        />
      </Box>
      <Box sx={styles.mainColumn}>
        {ticketsLoading ? <LinearProgress sx={styles.loadingProgress} /> : null}
        <Box sx={styles.mainColumnBody}>
          <Box sx={styles.contentArea}>
            <Box sx={styles.titleContainer}>
              <h1 className="all-tickets__title">All tickets</h1>
            </Box>
            <p className="all-tickets__subtitle">
              Stay informed about your tickets without being overwhelmed.
            </p>

            <Box sx={styles.toolbar}>
              <SearchBar
                value={searchText}
                onChange={handleSearchChange}
                sx={styles.searchBar}
                placeholder="Search tickets"
                textFieldProps={{ fullWidth: true }}
              />
              <Button variant="contained" disableElevation sx={styles.newTicketBtn} onClick={openNewTicketDialog}>
                New ticket
              </Button>
            </Box>

            <Box sx={styles.tableOuter}>
              <Box sx={styles.tableScroll}>
                <Table size="medium" aria-label="Tickets" sx={styles.table}>
                  <TableHead>
                    <TableRow sx={styles.tableHeadRow}>
                      <TableCell sx={{ ...styles.tableHeadCell, ...styles.colTitle }}>
                        <Tooltip title="Sort by title" placement="top" enterDelay={400} slotProps={{ popper: { sx: { maxWidth: 480 } } }}>
                          <TableSortLabel
                            active={sortColumn === 'title'}
                            direction={sortColumn === 'title' ? order : 'asc'}
                            onClick={() => toggleSort('title')}
                            IconComponent={DualCaretSortIcon}
                            sx={titleSortLabelSx}
                          >
                            Title
                          </TableSortLabel>
                        </Tooltip>
                      </TableCell>
                      <TableCell sx={{ ...styles.tableHeadCell, ...styles.colDescription }}>
                        <EllipsisTooltip title="Description">Description</EllipsisTooltip>
                      </TableCell>
                      <TableCell sx={{ ...styles.tableHeadCell, ...styles.colStatus }}>
                        <EllipsisTooltip title="Status">Status</EllipsisTooltip>
                      </TableCell>
                      <TableCell sx={{ ...styles.tableHeadCell, ...styles.colPriority }}>
                        <EllipsisTooltip title="Priority">Priority</EllipsisTooltip>
                      </TableCell>
                      <TableCell sx={{ ...styles.tableHeadCell, ...styles.colAssignee }}>
                        <EllipsisTooltip title="Assignee">Assignee</EllipsisTooltip>
                      </TableCell>
                      <TableCell sx={{ ...styles.tableHeadCell, ...styles.colCreated }}>
                        <Tooltip title="Sort by created" placement="top" enterDelay={400} slotProps={{ popper: { sx: { maxWidth: 480 } } }}>
                          <TableSortLabel
                            active={sortColumn === 'created'}
                            direction={sortColumn === 'created' ? order : 'asc'}
                            onClick={() => toggleSort('created')}
                            IconComponent={DualCaretSortIcon}
                            sx={createdSortLabelSx}
                          >
                            Created
                          </TableSortLabel>
                        </Tooltip>
                      </TableCell>
                      <TableCell sx={{ ...styles.tableHeadCell, ...styles.colAlert }}>
                        <EllipsisTooltip title="Alert ID">Alert ID</EllipsisTooltip>
                      </TableCell>
                      <TableCell sx={{ ...styles.tableHeadCell, ...styles.actionsHeadCell }} align="right" />
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {sorted.length === 0 ? (
                      <TableRow sx={styles.tableEmptyRow}>
                        <TableCell colSpan={8} sx={{ ...styles.tableBodyCell, textAlign: 'center', maxWidth: 'none' }}>
                          {tickets.length === 0
                            ? 'No tickets yet. Use New ticket to add one.'
                            : emptyTableHiddenClosedHint === 'completed'
                              ? 'Completed tickets are hidden by default. Select Completed under Status to show them.'
                              : emptyTableHiddenClosedHint === 'cancelled'
                                ? 'Cancelled tickets are hidden by default. Select Cancelled under Status to show them.'
                                : emptyTableHiddenClosedHint === 'closed'
                                  ? 'Completed and cancelled tickets are hidden by default. Select their status under Status to show them.'
                              : String(searchText).trim() || hasActivePanelFilters
                                ? 'No tickets match your search or filter selection.'
                                : 'No tickets match your search.'}
                        </TableCell>
                      </TableRow>
                    ) : null}
                    {pageRows.map((row, index) => {
                      const createdLabel = formatCreatedDisplay(row.created)
                      const rowKey = row._itemId || `${row.alertId}-${row.title}-${row.created}`
                      return (
                      <TableRow
                        key={rowKey}
                        hover
                        sx={{
                          ...styles.tableBodyRow,
                          bgcolor: (page * rowsPerPage + index) % 2 === 0 ? '#fff' : '#FAFAFA',
                          '&:last-of-type td': { borderBottom: 0 },
                        }}
                      >
                        <TableCell sx={{ ...styles.tableBodyCell, ...styles.titleCell, ...styles.colTitle }}>
                          <EllipsisTooltip title={row.title}>{row.title}</EllipsisTooltip>
                        </TableCell>
                        <TableCell sx={{ ...styles.tableBodyCell, ...styles.colDescription }}>
                          <EllipsisTooltip title={row.description}>{row.description}</EllipsisTooltip>
                        </TableCell>
                        <TableCell sx={{ ...styles.tableBodyCell, ...styles.colStatus }}>
                          <EllipsisTooltip title={row.status}>{row.status}</EllipsisTooltip>
                        </TableCell>
                        <TableCell sx={{ ...styles.tableBodyCell, ...styles.colPriority }}>
                          <EllipsisTooltip title={row.priority}>{row.priority}</EllipsisTooltip>
                        </TableCell>
                        <TableCell sx={{ ...styles.tableBodyCell, ...styles.colAssignee }}>
                          <EllipsisTooltip title={row.assignee}>{row.assignee}</EllipsisTooltip>
                        </TableCell>
                        <TableCell sx={{ ...styles.tableBodyCell, ...styles.colCreated }}>
                          <EllipsisTooltip title={createdLabel}>{createdLabel}</EllipsisTooltip>
                        </TableCell>
                        <TableCell sx={{ ...styles.tableBodyCell, ...styles.colAlert }}>
                          <EllipsisTooltip title={row.alertId} sx={{ fontFamily: 'monospace', fontSize: 13 }}>
                            {row.alertId}
                          </EllipsisTooltip>
                        </TableCell>
                        <TableCell sx={{ ...styles.tableBodyCell, ...styles.actionsBodyCell }} align="right">
                          <Tooltip title="More actions" placement="left" enterDelay={400}>
                            <IconButton
                              size="small"
                              aria-label="Row actions"
                              aria-haspopup="true"
                              aria-expanded={Boolean(
                                rowMenuAnchor &&
                                  rowMenuTicket &&
                                  String(rowMenuTicket._itemId || '') === String(row._itemId || '')
                              )}
                              edge="end"
                              onClick={(e) => openRowMenu(e, row)}
                            >
                              <MoreVertIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </TableCell>
                      </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </Box>
              <TablePagination
                component="div"
                rowsPerPageOptions={[5, 10, 25]}
                count={sorted.length}
                rowsPerPage={rowsPerPage}
                page={page}
                onPageChange={handleChangePage}
                onRowsPerPageChange={handleChangeRowsPerPage}
                sx={styles.tablePaginationRoot}
                slotProps={TABLE_PAGINATION_SLOT_PROPS}
              />
            </Box>
          </Box>
          <AIAssistantChat />
        </Box>
      </Box>

      <Menu anchorEl={rowMenuAnchor} open={Boolean(rowMenuAnchor)} onClose={closeRowMenu} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
        <MenuItem onClick={openEditTicketDialog} disabled={!rowMenuTicket?._itemId}>
          Edit ticket
        </MenuItem>
        <MenuItem onClick={openDeleteTicketConfirm} disabled={!rowMenuTicket?._itemId}>
          Delete ticket
        </MenuItem>
      </Menu>

      <Dialog open={deleteDialogOpen} onClose={closeDeleteDialog} aria-labelledby="delete-ticket-dialog-title">
        <DialogTitle id="delete-ticket-dialog-title">Delete ticket</DialogTitle>
        <DialogContent>
          Are you sure you want to delete ticket <strong>{deleteDialogTicketName}</strong>?
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={closeDeleteDialog} disabled={deleteInProgress}>
            Cancel
          </Button>
          <Button color="error" variant="contained" disableElevation onClick={confirmDeleteTicket} disabled={deleteInProgress}>
            {deleteInProgress ? 'Deleting…' : 'Delete'}
          </Button>
        </DialogActions>
      </Dialog>

      <CreateTicketDialog
        open={ticketDialogOpen}
        mode={ticketDialogMode}
        editingTicket={editTicketRow}
        onClose={closeTicketDialog}
        initialTicketId={createDefaults.initialTicketId}
        initialName={createDefaults.initialName}
        initialAlertId={createDefaults.initialAlertId}
      />
    </Box>
  )
}
