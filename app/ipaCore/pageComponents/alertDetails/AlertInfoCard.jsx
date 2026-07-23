import React, { useCallback, useEffect, useState } from 'react'
import { IafItemSvc } from '@dtplatform/platform-api'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import Divider from '@mui/material/Divider'
import FormControl from '@mui/material/FormControl'
import MenuItem from '@mui/material/MenuItem'
import Select from '@mui/material/Select'
import Typography from '@mui/material/Typography'
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown'
import {
  KG_TICKET_DIALOG_OPENED_EVENT,
  normalizeAlertSeverity,
  notifyAlertSeverityListPatch,
  persistSelectedAlert,
  requestKnowledgeGraphViewTicket,
  selectedAlertDescription,
  selectedAlertDuration,
  selectedAlertPriority,
  selectedAlertTimeTriggered,
} from '../../../services/selectedAlertNavigation'
import { pointLabel } from '../../../services/bmsKnowledgeGraphModel'
import AppToast from '../../components/misc/AppToast'
import CreateTicketDialog from '../tickets/CreateTicketDialog'

/** Haystack ref `{ dis, val, _kind }` on alert or under `meta`. */
function alertRuleRefDis(alert) {
  if (!alert || typeof alert !== 'object') return ''
  const rr = alert.ruleRef ?? alert.meta?.ruleRef
  if (!rr || typeof rr !== 'object') return ''
  const dis = rr.dis
  return dis != null && String(dis).trim() ? String(dis).trim() : ''
}

/** Body/2 Regular — field labels */
const labelSx = {
  fontFamily: 'Inter, system-ui, sans-serif',
  fontWeight: 400,
  fontSize: 12,
  lineHeight: '20px',
  letterSpacing: 0,
  color: 'rgba(0, 0, 0, 0.6)',
  display: 'flex',
  alignItems: 'center',
}

/** Body/1 Regular — field values */
const valueSx = {
  fontFamily: 'Inter, system-ui, sans-serif',
  fontWeight: 400,
  fontSize: 14,
  lineHeight: '22px',
  letterSpacing: 0,
  color: 'rgba(0, 0, 0, 0.87)',
}

const dividerSx = {
  borderColor: '#e8e8e8',
  my: 0,
  mt: '6px',
  mb: '4px',
}

function FieldRow({ label, children }) {
  return (
    <Box>
      <Typography component="div" sx={{ ...labelSx, mb: '2px' }}>
        {label}
      </Typography>
      <Typography component="div" sx={valueSx}>
        {children}
      </Typography>
    </Box>
  )
}

/**
 * Left-column “Alert info” card on the Knowledge Graph page.
 * Title: `ruleRef.dis`. Description: `help` when present, else `meta.dis`.
 *
 * @param {object} [props]
 * @param {boolean} [props.inDialog] — hide severity / Create ticket and relax height for use inside a modal
 * @param {boolean} [props.hideTitleHeader] — omit the in-card “Alert info” title row (parent supplies the section label)
 * @param {() => void} [props.onTicketSaved] — after Create ticket dialog saves successfully (Knowledge Graph refreshes open tickets list)
 * @param {boolean} [props.suppressTicketDialog] — omit embedded CreateTicketDialog (e.g. duplicate Alert info in a modal)
 */
export default function AlertInfoCard({
  selectedAlert = null,
  implicatedPointRows = [],
  inDialog = false,
  hideTitleHeader = false,
  onTicketSaved,
  suppressTicketDialog = false,
}) {
  const [severity, setSeverity] = useState(() => normalizeAlertSeverity(selectedAlert))
  const [severitySaving, setSeveritySaving] = useState(false)
  const [createTicketOpen, setCreateTicketOpen] = useState(false)
  const [toast, setToast] = useState({
    open: false,
    variant: 'success',
    message: '',
    ticketId: '',
  })

  const dismissToast = useCallback(() => {
    setToast((prev) => ({ ...prev, open: false }))
  }, [])

  useEffect(() => {
    setSeverity(normalizeAlertSeverity(selectedAlert))
  }, [selectedAlert?._id, selectedAlert?.severity])

  useEffect(() => {
    const closeCreateTicketDialog = () => setCreateTicketOpen(false)
    window.addEventListener(KG_TICKET_DIALOG_OPENED_EVENT, closeCreateTicketDialog)
    return () => window.removeEventListener(KG_TICKET_DIALOG_OPENED_EVENT, closeCreateTicketDialog)
  }, [])

  const handleSeverityChange = useCallback(
    async (e) => {
      const value = e.target.value
      const prevUi = normalizeAlertSeverity(selectedAlert)
      if (!selectedAlert?._id) {
        setSeverity(value)
        return
      }
      setSeverity(value)
      setSeveritySaving(true)
      try {
        const query = { _userType: 'bms_alert_coll' }
        const alertRes = await IafItemSvc.getNamedUserItems({ query }, {}, {})
        const coll = alertRes._list?.[0]
        if (!coll?._id) throw new Error('Missing bms_alert_coll collection')
        const next = { ...selectedAlert, severity: value }
        await IafItemSvc.updateRelatedItem(String(coll._id), String(selectedAlert._id), next)
        persistSelectedAlert(next, { notifyListeners: false })
        notifyAlertSeverityListPatch(next._id, value)
      } catch (err) {
        console.error('[AlertInfoCard] severity update failed', err)
        setSeverity(prevUi)
      } finally {
        setSeveritySaving(false)
      }
    },
    [selectedAlert]
  )

  const ruleRefDis = alertRuleRefDis(selectedAlert)
  const metaDis =
    selectedAlert?.meta != null &&
    typeof selectedAlert.meta === 'object' &&
    selectedAlert.meta.dis != null &&
    String(selectedAlert.meta.dis).trim()
      ? String(selectedAlert.meta.dis).trim()
      : ''
  const timeTriggered = selectedAlertTimeTriggered(selectedAlert)
  const duration = selectedAlertDuration(selectedAlert)
  const priority = selectedAlertPriority(selectedAlert)
  const hasSelection = Boolean(
    selectedAlert && (ruleRefDis || metaDis || selectedAlert.id != null || selectedAlert._id != null)
  )

  const displayTitle = hasSelection && ruleRefDis ? ruleRefDis : '—'
  const helpText = hasSelection ? selectedAlertDescription(selectedAlert) : ''
  const displayDescription = !hasSelection
    ? 'Select an alert on the All Alerts page, or open an alert from the list.'
    : helpText || metaDis || '—'

  return (
    <Card
      variant="outlined"
      square
      sx={{
        display: 'flex',
        flexDirection: 'column',
        maxHeight: inDialog ? 'none' : { xs: 'min(80vh, 32rem)', sm: 'min(75vh, 40rem)' },
        borderRadius: 0,
        bgcolor: '#fff',
        borderColor: '#e0e0e0',
        boxShadow: 'none',
        minHeight: 0,
      }}
    >
      {!hideTitleHeader && (
        <CardContent
          component="div"
          sx={{ flex: '0 0 auto', py: 1.25, px: 1.5, pb: 0, '&:last-child': { pb: 0 } }}
        >
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1.5,
            }}
          >
            <Typography
              component="h3"
              sx={{
                m: 0,
                fontFamily: 'Inter, system-ui, sans-serif',
                fontWeight: 700,
                fontSize: 16,
                lineHeight: '22px',
                letterSpacing: 0,
                color: '#000',
              }}
            >
              Alert info
            </Typography>
            {!inDialog && (
              <FormControl size="small" sx={{ minWidth: 100, flexShrink: 0 }}>
                <Select
                  value={severity}
                  onChange={handleSeverityChange}
                  disabled={!hasSelection || severitySaving}
                  aria-label="Alert severity"
                  IconComponent={KeyboardArrowDownIcon}
                  sx={{
                    fontFamily: 'Inter, system-ui, sans-serif',
                    fontSize: 13,
                    fontWeight: 500,
                    color: '#fff',
                    bgcolor: '#1976d2',
                    borderRadius: '4px',
                    height: 32,
                    '& .MuiOutlinedInput-notchedOutline': { border: 'none' },
                    '&:hover .MuiOutlinedInput-notchedOutline': { border: 'none' },
                    '&.Mui-focused .MuiOutlinedInput-notchedOutline': { border: 'none' },
                    '& .MuiSelect-icon': { color: '#fff', right: 6 },
                  }}
                  MenuProps={{ disableScrollLock: true }}
                >
                  <MenuItem value="Low">Low</MenuItem>
                  <MenuItem value="Medium">Medium</MenuItem>
                  <MenuItem value="Major">Major</MenuItem>
                </Select>
              </FormControl>
            )}
          </Box>

          <Divider sx={{ ...dividerSx, mt: '8px', mb: 0 }} />
        </CardContent>
      )}

      <Box
        role="region"
        aria-label="Alert details"
        sx={{
          flex: inDialog ? '0 0 auto' : '1 1 auto',
          minHeight: 0,
          overflowY: inDialog ? 'visible' : 'auto',
          WebkitOverflowScrolling: inDialog ? undefined : 'touch',
          px: 1.5,
          py: inDialog && hideTitleHeader ? 1.25 : 0.5,
        }}
      >
        <FieldRow label="Title">{displayTitle}</FieldRow>
        <Divider sx={dividerSx} />
        <FieldRow label="Description">
          <Box
            sx={{
              ...valueSx,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
            }}
          >
            {displayDescription}
          </Box>
        </FieldRow>
        {Array.isArray(implicatedPointRows) && implicatedPointRows.length > 0 && (
          <>
            <Divider sx={dividerSx} />
            <FieldRow label="Point(s) in scope for this alert">
              <Box component="ul" sx={{ m: 0, pl: 2.25, ...valueSx }}>
                {implicatedPointRows.map((row, i) => (
                  <Box component="li" key={row?._id != null ? String(row._id) : `p-${i}`} sx={{ mb: 0.5 }}>
                    {pointLabel(row)}
                  </Box>
                ))}
              </Box>
            </FieldRow>
          </>
        )}
        <Divider sx={dividerSx} />
        <FieldRow label="Time Triggered">
          {hasSelection && timeTriggered ? timeTriggered : '—'}
        </FieldRow>
        <Divider sx={dividerSx} />
        <FieldRow label="Duration">{hasSelection && duration ? duration : '—'}</FieldRow>
        <Divider sx={dividerSx} />
        <FieldRow label="Priority">{hasSelection && priority ? priority : '—'}</FieldRow>
      </Box>

      <Divider sx={{ borderColor: '#e8e8e8', my: 0, flexShrink: 0 }} />

      {!inDialog && (
        <Box sx={{ px: 1.5, py: 1, pb: 1.25, flexShrink: 0 }}>
          <Button
            type="button"
            fullWidth
            disabled={!hasSelection}
            disableElevation
            variant="contained"
            onClick={() => setCreateTicketOpen(true)}
            aria-label="Create or update ticket for this alert"
            sx={{
              borderRadius: 0,
              textTransform: 'none',
              fontFamily: 'Inter, system-ui, sans-serif',
              fontWeight: 400,
              fontSize: 14,
              lineHeight: '20px',
              letterSpacing: 0,
              py: 0.5,
              px: 1.5,
              minHeight: 30,
              bgcolor: '#D81B60',
              color: '#fff',
              boxShadow: 'none',
              '&:hover': { boxShadow: 'none', bgcolor: '#b91550' },
              '&.Mui-disabled': {
                bgcolor: '#e0e0e0',
                color: 'rgba(0,0,0,0.38)',
              },
            }}
          >
            Create Ticket
          </Button>
        </Box>
      )}

      {!suppressTicketDialog ? (
        <CreateTicketDialog
          open={createTicketOpen}
          onClose={() => setCreateTicketOpen(false)}
          onCreated={(detail) => {
            onTicketSaved?.()
            if (!inDialog) {
              setToast({
                open: true,
                variant: 'success',
                message: 'The ticket has been successfully created',
                ticketId: detail?.ticketId != null ? String(detail.ticketId).trim() : '',
              })
            }
          }}
          onCreateFailed={({ message } = {}) => {
            if (!inDialog) {
              setToast({
                open: true,
                variant: 'error',
                message:
                  message && String(message).trim()
                    ? String(message).trim()
                    : 'The ticket could not be created. Please try again.',
                ticketId: '',
              })
            }
          }}
          knowledgeGraphAlert={hasSelection ? selectedAlert : null}
        />
      ) : null}

      {!inDialog ? (
        <AppToast
          open={toast.open}
          variant={toast.variant}
          title={toast.variant === 'error' ? 'Error' : 'Success'}
          message={toast.message}
          actionLabel={toast.variant === 'success' && toast.ticketId ? 'View Ticket' : undefined}
          onAction={
            toast.variant === 'success' && toast.ticketId
              ? () => {
                  dismissToast()
                  setCreateTicketOpen(false)
                  requestKnowledgeGraphViewTicket(toast.ticketId)
                }
              : undefined
          }
          onClose={dismissToast}
        />
      ) : null}
    </Card>
  )
}
