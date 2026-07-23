import React from 'react'
import Box from '@mui/material/Box'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import CircularProgress from '@mui/material/CircularProgress'
import Divider from '@mui/material/Divider'
import Typography from '@mui/material/Typography'

import { parseCanonicalTicketStatus } from '../../../services/ticketService'

const bodyTextSx = {
  fontFamily: 'Inter, system-ui, sans-serif',
  fontWeight: 500,
  fontSize: 13,
  lineHeight: '20px',
  color: 'rgba(0, 0, 0, 0.87)',
}

const metaTextSx = {
  ...bodyTextSx,
  fontSize: 12,
  lineHeight: '18px',
  color: 'rgba(0, 0, 0, 0.55)',
}

/** Matches {@link AllTickets} short created column. */
function formatCreatedDisplay(created) {
  if (created == null || !String(created).trim()) return '—'
  const d = new Date(created)
  if (Number.isNaN(d.getTime())) return created
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

function displayStatus(raw) {
  return parseCanonicalTicketStatus(raw) || '—'
}

/** Same mapping as {@link AlertCard} severity dots: Major / Medium / Low → red / green / blue. */
function ticketPriorityIconSrc(rawPriority) {
  const p = rawPriority != null ? String(rawPriority).trim() : ''
  if (p === 'Major') return '/icons/red.svg'
  if (p === 'Medium') return '/icons/green.svg'
  return '/icons/blue.svg'
}

const statusTagSx = {
  padding: '2px 6px',
  margin: '0',
  backgroundColor: '#DCDCDC',
  color: '#1D1D1D',
  textAlign: 'center',
  fontSize: '12px',
  fontWeight: 700,
  borderRadius: '2px',
  fontFamily: 'Inter, system-ui, sans-serif',
  lineHeight: 1.25,
}

const iconWrapSx = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 28,
  height: 28,
  marginLeft: '8px',
  flexShrink: 0,
}

/**
 * Scrollable ticket cards for the Knowledge Graph readings strip — matches {@link ReadingsInfoPanel} chrome.
 *
 * @param {object} props
 * @param {boolean} props.loading
 * @param {Array<{ _itemId?: string, title?: string, ticketId?: string, priority?: string, status?: string, created?: string, assignee?: string }>} props.tickets
 * @param {(row: object) => void} props.onViewTicket
 */
export default function KgOpenTicketsPanel({ loading = false, tickets = [], onViewTicket }) {
  if (!loading && (!Array.isArray(tickets) || tickets.length === 0)) return null

  return (
    <Card
      variant="outlined"
      square
      sx={{
        borderRadius: 0,
        bgcolor: '#fff',
        borderColor: '#e0e0e0',
        boxShadow: 'none',
        height: '100%',
      }}
    >
      <CardContent sx={{ py: 1.25, px: 1.5, '&:last-child': { pb: 1.25 } }}>
        <Typography
          component="h3"
          sx={{
            m: 0,
            fontFamily: 'Inter, system-ui, sans-serif',
            fontWeight: 700,
            fontSize: 16,
            lineHeight: '22px',
            color: '#000',
          }}
        >
          Open tickets
        </Typography>
        <Divider sx={{ borderColor: '#eeeeee', mt: '8px', mb: '10px' }} />
        {loading && (!tickets || tickets.length === 0) ? (
          <Box
            sx={{
              minHeight: 160,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 1.25,
              py: 2,
            }}
          >
            <CircularProgress size={36} thickness={5} sx={{ color: '#c71784' }} />
            <Typography sx={{ fontSize: 13, color: 'rgba(0,0,0,0.55)', textAlign: 'center' }}>
              Loading tickets…
            </Typography>
          </Box>
        ) : (
          <Box sx={{ maxHeight: 'min(52vh, 420px)', overflowY: 'auto', pr: 0.25 }}>
            {tickets.map((row, i) => {
              const title =
                row?.title != null && String(row.title).trim()
                  ? String(row.title).trim()
                  : row?.ticketId != null && String(row.ticketId).trim()
                    ? String(row.ticketId).trim()
                    : 'Ticket'
              const assignee = row?.assignee != null && String(row.assignee).trim() ? String(row.assignee).trim() : '—'
              const statusLabel = displayStatus(row?.status)
              const iconSrc = ticketPriorityIconSrc(row?.priority)

              return (
                <Box key={row?._itemId || row?.ticketId || i} sx={{ mb: i < tickets.length - 1 ? 1 : 0 }}>
                  {i > 0 ? <Divider sx={{ borderColor: '#eeeeee', mb: 1 }} /> : null}
                  <Box
                    sx={{
                      border: '1px solid #EBEBEB',
                      borderRadius: '4px',
                      bgcolor: '#FFFFFF',
                      overflow: 'hidden',
                    }}
                  >
                    <Box
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        px: 1.5,
                        py: 1,
                        borderBottom: '1px solid #EBEBEB',
                        bgcolor: '#fafafa',
                      }}
                    >
                      <Typography component="span" sx={statusTagSx}>
                        {statusLabel}
                      </Typography>
                      <Box sx={iconWrapSx} aria-hidden>
                        <img src={iconSrc} alt="" width={17} height={17} />
                      </Box>
                    </Box>
                    <Box sx={{ px: 1.5, py: 1.25 }}>
                      <Typography sx={{ ...bodyTextSx, fontWeight: 600, mb: 0.5 }}>{title}</Typography>
                      <Typography sx={{ ...metaTextSx, mb: 0.25 }}>
                        {formatCreatedDisplay(row?.created)}
                      </Typography>
                      <Typography sx={{ ...metaTextSx, mb: 1 }}>{assignee}</Typography>
                      <Typography
                        component="button"
                        type="button"
                        onClick={() => onViewTicket?.(row)}
                        sx={{
                          m: 0,
                          p: 0,
                          border: 'none',
                          background: 'none',
                          cursor: 'pointer',
                          fontFamily: 'Inter, system-ui, sans-serif',
                          fontWeight: 600,
                          fontSize: 13,
                          lineHeight: '20px',
                          color: '#DF158C',
                          textAlign: 'left',
                          '&:hover': { color: '#c01278', textDecoration: 'underline' },
                        }}
                      >
                        View ticket
                      </Typography>
                    </Box>
                  </Box>
                </Box>
              )
            })}
          </Box>
        )}
      </CardContent>
    </Card>
  )
}
