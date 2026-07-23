import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import LinearProgress from '@mui/material/LinearProgress'
import CircularProgress from '@mui/material/CircularProgress'
import FormControl from '@mui/material/FormControl'
import Select from '@mui/material/Select'
import MenuItem from '@mui/material/MenuItem'
import { AppContext } from '@invicara/ipa-core/modules/IpaUtils'

import './TicketsOverview.scss'

import WidgetChartRenderer from '../../components/WidgetChartRenderer'
import {
  getTicketRecordRows,
  getTickets,
  isActiveTicketRow,
  isTicketAcknowledgedRow,
} from '../../../services/ticketService'
import { navigateToAllTickets } from '../../../services/selectedAlertNavigation'
import {
  buildTicketStatusBarChartData,
  TICKET_CHART_RANGES,
} from '../../../services/ticketChartData'

const ACCENT = '#c71784'

const styles = {
  root: {
    display: 'flex',
    flexDirection: 'column',
    minHeight: '100vh',
    width: '100%',
    backgroundColor: '#f9f9f9',
    boxSizing: 'border-box',
    '--tickets-overview-accent': ACCENT,
  },
  mainColumnBody: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    marginTop: { xs: 2, sm: 3, md: '40px' },
    minWidth: 0,
    /* ~50px from sidebar edge to overview content (matches AllTickets full-bleed column + fixed gutter). */
    pl: { xs: 2, sm: '50px' },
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
}

/**
 * Local-calendar day match for ticket `created` (ISO or parseable string).
 * @param {string | undefined} created
 */
function isCreatedToday(created) {
  if (created == null || !String(created).trim()) return false
  const d = new Date(created)
  if (Number.isNaN(d.getTime())) return false
  const now = new Date()
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  )
}

/**
 * @param {object} props
 * @param {string} props.iconSrc
 * @param {string} props.title
 * @param {number} props.value
 * @param {boolean} props.loading
 * @param {() => void} props.onViewAll
 */
function OverviewStatCard({ iconSrc, title, value, loading, onViewAll }) {
  const display = loading ? '—' : String(value)
  return (
    <div className="tickets-overview__card">
      <button type="button" className="tickets-overview__view-all" onClick={onViewAll}>
        View All
      </button>
      <div className="tickets-overview__card-main">
        <div className="tickets-overview__icon-wrap">
          <img src={iconSrc} alt="" aria-hidden />
        </div>
        <div>
          <p className="tickets-overview__card-title">{title}</p>
          <div className="tickets-overview__card-value">{display}</div>
        </div>
      </div>
    </div>
  )
}

export default function TicketsOverview() {
  const appCtx = useContext(AppContext)
  const router = appCtx?.router

  const [chartRange, setChartRange] = useState(/** @type {'week' | 'month' | 'quarter'} */ ('week'))

  const [ticketsLoading, setTicketsLoading] = useState(true)
  const [tickets, setTickets] = useState([])
  const [ticketRecords, setTicketRecords] = useState([])

  const loadTickets = useCallback(async () => {
    setTicketsLoading(true)
    try {
      const [rows, archived] = await Promise.all([getTickets(), getTicketRecordRows()])
      setTickets(Array.isArray(rows) ? rows : [])
      setTicketRecords(Array.isArray(archived) ? archived : [])
    } catch (e) {
      console.error(e)
      setTickets([])
      setTicketRecords([])
    } finally {
      setTicketsLoading(false)
    }
  }, [])

  useEffect(() => {
    loadTickets()
  }, [loadTickets])

  const activeTicketCount = useMemo(() => {
    if (!Array.isArray(tickets)) return 0
    return tickets.filter((r) => isActiveTicketRow(r)).length
  }, [tickets])

  const todayTicketCount = useMemo(() => {
    if (!Array.isArray(tickets)) return 0
    return tickets.filter((r) => isCreatedToday(r.created)).length
  }, [tickets])

  const watchingCount = useMemo(() => {
    if (!Array.isArray(tickets)) return 0
    return tickets.filter((t) => isTicketAcknowledgedRow(t)).length
  }, [tickets])

  const loading = ticketsLoading

  const goAllTickets = useCallback(() => {
    navigateToAllTickets(router)
  }, [router])

  const goWatchingTickets = useCallback(() => {
    navigateToAllTickets(router, { watch: 'watched' })
  }, [router])

  const goTodaysTickets = useCallback(() => {
    navigateToAllTickets(router, { created: 'today' })
  }, [router])

  const statusBarChartData = useMemo(
    () => buildTicketStatusBarChartData(tickets, chartRange, ticketRecords),
    [tickets, ticketRecords, chartRange]
  )

  return (
    <Box sx={styles.root}>
      {loading ? (
        <LinearProgress className="tickets-overview__loading" aria-busy="true" />
      ) : null}
      <Box sx={styles.mainColumnBody}>
        <Box sx={styles.contentArea}>
          <Typography
            component="h1"
            sx={{
              m: 0,
              fontFamily: '"Inter", system-ui, sans-serif',
              fontWeight: 500,
              fontSize: '24px',
              lineHeight: '32px',
              letterSpacing: 0,
              color: '#1d1d1d',
            }}
          >
            Tickets overview
          </Typography>
          <div className="tickets-overview__cardsRow">
            <OverviewStatCard
              iconSrc="/icons/ticket-coin.svg"
              title="All tickets"
              value={activeTicketCount}
              loading={ticketsLoading}
              onViewAll={goAllTickets}
            />
            <OverviewStatCard
              iconSrc="/icons/calendar.svg"
              title="Today's tickets"
              value={todayTicketCount}
              loading={ticketsLoading}
              onViewAll={goTodaysTickets}
            />
            <OverviewStatCard
              iconSrc="/icons/eye.svg"
              title="Watching tickets"
              value={watchingCount}
              loading={ticketsLoading}
              onViewAll={goWatchingTickets}
            />
          </div>

          <div className="tickets-overview__chart-panel">
            <div className="tickets-overview__chart-head">
              <div>
                <p className="tickets-overview__chart-title">Status tickets</p>
                <p className="tickets-overview__chart-subtitle">
                  {TICKET_CHART_RANGES[chartRange].subtitle}
                </p>
              </div>
              <FormControl size="small" sx={{ minWidth: 170 }}>
                <Select
                  value={chartRange}
                  onChange={(e) => setChartRange(e.target.value)}
                  displayEmpty
                  sx={{
                    fontSize: 14,
                    borderRadius: '8px',
                    '& .MuiOutlinedInput-notchedOutline': { borderColor: '#e0e0e0' },
                  }}
                >
                  <MenuItem value="week">{TICKET_CHART_RANGES.week.menuLabel}</MenuItem>
                  <MenuItem value="month">{TICKET_CHART_RANGES.month.menuLabel}</MenuItem>
                  <MenuItem value="quarter">{TICKET_CHART_RANGES.quarter.menuLabel}</MenuItem>
                </Select>
              </FormControl>
            </div>
            <div className="tickets-overview__chart-body">
              {ticketsLoading ? (
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: 340,
                  }}
                >
                  <CircularProgress sx={{ color: ACCENT }} size={36} />
                </Box>
              ) : (
                <WidgetChartRenderer chartData={statusBarChartData} height={340} showTitle={false} />
              )}
            </div>
          </div>
        </Box>
      </Box>
    </Box>
  )
}
