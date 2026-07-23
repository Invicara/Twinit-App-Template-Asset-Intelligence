import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react'
import CloseIcon from '@mui/icons-material/Close'
import {
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  OutlinedInput,
  Select,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material'
import { AppContext } from '@invicara/ipa-core/modules/IpaUtils'

import { getAlerts } from '../utils/AIServices/AlertService'
import {
  createTicket,
  formatProjectUserDisplayName,
  generateNewTicketDisplayId,
  getAlertItemIdCandidates,
  getAlertItemIdForTicket,
  getProjectAssignees,
  parseCanonicalTicketStatus,
  TICKET_STATUS_OPTIONS,
  updateTicket,
} from '../../../services/ticketService'
import {
  buildAllTicketsTicketEditShareUrl,
  getAlertTriggeredDate,
  selectedAlertDescription,
  selectedAlertTitle,
} from '../../../services/selectedAlertNavigation'

const ACCENT = '#DF158C'

/** Returns a supported status for the form, or null when the stored value is legacy/unknown. */
function normalizeTicketStatusForForm(raw) {
  return parseCanonicalTicketStatus(raw)
}

function alertDisplayName(alert) {
  if (!alert || typeof alert !== 'object') return ''
  const t = selectedAlertTitle(alert)
  if (t) return t
  const pid = getAlertItemIdForTicket(alert)
  if (pid) return pid
  return 'Alert'
}

/** Ticket description is filled from the alert `help` field. */
function alertHelpText(alert) {
  if (!alert || typeof alert !== 'object' || alert.help == null) return ''
  return String(alert.help).trim()
}

function alertMatchesId(alert, id) {
  if (!alert || typeof alert !== 'object') return false
  const sid = id != null ? String(id).trim() : ''
  if (!sid) return false
  return getAlertItemIdCandidates(alert).includes(sid) || getAlertItemIdForTicket(alert) === sid
}

function findAlertInList(list, id) {
  const sid = id != null ? String(id).trim() : ''
  if (!sid || !Array.isArray(list)) return null
  return list.find((x) => alertMatchesId(x, sid)) ?? null
}

/** Ensure the ticket's current assignee appears in the dropdown (even if not in project user list). */
function mergeAssigneeOptionsFromTicket(assigneeRows, ticketRow) {
  const rows = Array.isArray(assigneeRows) ? [...assigneeRows] : []
  const uid = ticketRow?.assigneeUserId != null ? String(ticketRow.assigneeUserId).trim() : ''
  if (!uid) return rows
  if (rows.some((r) => r?.id === uid)) return rows
  const label =
    ticketRow?.assignee != null && String(ticketRow.assignee).trim()
      ? String(ticketRow.assignee).trim()
      : uid
  return [...rows, { id: uid, label }]
}

/** Alert tied to this dialog when it may not appear in `getAlerts()` (KG, pre-selected, or stale edit link). */
function resolveContextAlert({
  fromKnowledgeGraph,
  knowledgeGraphAlert,
  isEditMode,
  editingTicket,
  initialAlertId,
  alertsList,
}) {
  if (fromKnowledgeGraph && knowledgeGraphAlert) return knowledgeGraphAlert

  if (isEditMode && editingTicket?.alertId) {
    const aid = String(editingTicket.alertId).trim()
    if (!aid) return null
    return (
      findAlertInList(alertsList, aid) ?? {
        alertId: aid,
        title: editingTicket.title != null ? String(editingTicket.title) : '',
        help: editingTicket.description != null ? String(editingTicket.description) : '',
      }
    )
  }

  if (initialAlertId != null && String(initialAlertId).trim() !== '') {
    return findAlertInList(alertsList, initialAlertId)
  }

  return null
}

function resolveSelectedAlert(list, contextAlert, id) {
  return findAlertInList(list, id) ?? (contextAlert && alertMatchesId(contextAlert, id) ? contextAlert : null)
}

/** Default ticket title when creating from KG: `ruleRef.dis`, else alert display name / id. */
function ticketTitleFromKgAlert(alert) {
  if (!alert || typeof alert !== 'object') return ''
  const rr = alert.ruleRef ?? alert.meta?.ruleRef
  if (rr && typeof rr === 'object' && rr.dis != null && String(rr.dis).trim()) return String(rr.dis).trim()
  return alertDisplayName(alert)
}

/** Default description: Alert info text (`help` / description / body), else `meta.dis`. */
function ticketDescriptionFromKgAlert(alert) {
  if (!alert || typeof alert !== 'object') return ''
  const h = selectedAlertDescription(alert)
  if (h) return h
  const meta = alert.meta
  if (meta && typeof meta === 'object' && meta.dis != null && String(meta.dis).trim()) return String(meta.dis).trim()
  return ''
}

/** Millis for sorting: spark trigger time, else item creation time. */
function alertSortTimeMs(alert) {
  if (!alert || typeof alert !== 'object') return 0
  const triggered = getAlertTriggeredDate(alert)
  if (triggered && !Number.isNaN(triggered.getTime())) return triggered.getTime()
  const c = alert._createdAt != null ? new Date(alert._createdAt).getTime() : 0
  return Number.isNaN(c) ? 0 : c
}

function formatAlertDropdownDateTime(alert) {
  if (!alert || typeof alert !== 'object') return '—'
  const triggered = getAlertTriggeredDate(alert)
  const d =
    triggered && !Number.isNaN(triggered.getTime())
      ? triggered
      : alert._createdAt != null
        ? new Date(alert._createdAt)
        : null
  if (!d || Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })
}

function AlertSelectRow({ alert }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1.25, width: '100%', minWidth: 0 }}>
      <Typography
        component="span"
        variant="body2"
        sx={{
          flexShrink: 0,
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
          fontSize: 12,
          color: 'rgba(0,0,0,0.55)',
          minWidth: '10.5em',
        }}
      >
        {formatAlertDropdownDateTime(alert)}
      </Typography>
      <Typography
        component="span"
        variant="body2"
        sx={{
          flex: 1,
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          color: 'rgba(0,0,0,0.87)',
        }}
      >
        {alertDisplayName(alert)}
      </Typography>
    </Box>
  )
}

/**
 * @param {{
 *   open: boolean,
 *   onClose: () => void,
 *   onCreated?: (detail?: { ticketId?: string, title?: string }) => void,
 *   onCreateFailed?: (detail?: { message?: string }) => void,
 *   mode?: 'create' | 'edit',
 *   editingTicket?: { _itemId?: string, ticketId?: string, title: string, description?: string, status: string, priority: string, assignee?: string, assigneeUserId?: string, alertId: string, acknowledged?: string } | null,
 *   initialTicketId?: string | null,
 *   initialName?: string | null,
 *   initialAlertId?: string | null,
 *   knowledgeGraphAlert?: object | null — locks the Alert field; defaults name/description from this alert (new ticket each time).
 * }} props
 */
export default function CreateTicketDialog({
  open,
  onClose,
  onCreated,
  onCreateFailed,
  mode = 'create',
  editingTicket = null,
  initialTicketId,
  initialName,
  initialAlertId,
  knowledgeGraphAlert = null,
}) {
  const appCtx = useContext(AppContext)
  const router = appCtx?.router
  const currentUserAckName = useMemo(() => {
    const u = appCtx?.user
    const fromFmt = formatProjectUserDisplayName(u)
    if (fromFmt && String(fromFmt).trim()) return String(fromFmt).trim()
    const full = u?._fullname != null ? String(u._fullname).trim() : ''
    return full || ''
  }, [appCtx?.user])

  const [ticketId, setTicketId] = useState('')
  const [name, setName] = useState('')
  const [status, setStatus] = useState('To Do')
  const [priority, setPriority] = useState('')
  const [assigneeUserId, setAssigneeUserId] = useState('')
  const [alertId, setAlertId] = useState('')
  const [description, setDescription] = useState('')
  /** Stored ticket field `acknowledged` (viewer display name); edit dialog only. */
  const [acknowledgedBy, setAcknowledgedBy] = useState('')
  const [ackSaving, setAckSaving] = useState(false)

  const [alerts, setAlerts] = useState(/** @type {any[]} */ ([]))
  const [assignees, setAssignees] = useState(/** @type {{ id: string, label: string }[]} */ ([]))
  const [optionsLoading, setOptionsLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(/** @type {string | null} */ (null))
  const knowledgeGraphAlertContext =
    knowledgeGraphAlert != null && typeof knowledgeGraphAlert === 'object' ? knowledgeGraphAlert : null
  const fromKnowledgeGraphCreate = Boolean(knowledgeGraphAlertContext) && mode === 'create'

  const isEditMode = mode === 'edit' && editingTicket != null && String(editingTicket._itemId ?? '').trim() !== ''

  useEffect(() => {
    if (!open) return

    const isKgCreate = fromKnowledgeGraphCreate
    const isEdit = isEditMode

    if (!isKgCreate) {
      if (isEdit) {
        const et = editingTicket
        setTicketId(et.ticketId != null ? String(et.ticketId).trim() : '')
        setName(et.title != null ? String(et.title).trim() : '')
        setStatus(normalizeTicketStatusForForm(et.status) ?? 'To Do')
        setPriority(et.priority != null ? String(et.priority).trim() : '')
        setAssigneeUserId(et.assigneeUserId != null ? String(et.assigneeUserId).trim() : '')
        setAlertId(et.alertId != null ? String(et.alertId).trim() : '')
        setDescription(et.description != null ? String(et.description) : '')
        setAcknowledgedBy(et.acknowledged != null ? String(et.acknowledged).trim() : '')
      } else {
        const tid =
          initialTicketId != null && String(initialTicketId).trim() !== ''
            ? String(initialTicketId).trim()
            : generateNewTicketDisplayId()
        setTicketId(tid)
        setName(initialName != null && String(initialName).trim() !== '' ? String(initialName).trim() : '')
        setStatus('To Do')
        setPriority('')
        setAssigneeUserId('')
        setAlertId(
          initialAlertId != null && String(initialAlertId).trim() !== '' ? String(initialAlertId).trim() : ''
        )
        setDescription('')
        setAcknowledgedBy('')
      }
    } else {
      const kg = knowledgeGraphAlertContext
      setTicketId(generateNewTicketDisplayId())
      setName(ticketTitleFromKgAlert(kg))
      setDescription(ticketDescriptionFromKgAlert(kg))
      setStatus('To Do')
      setPriority('')
      setAssigneeUserId('')
      setAlertId(getAlertItemIdForTicket(kg) || '')
      setAcknowledgedBy('')
    }

    setError(null)
    setSubmitting(false)
    setAckSaving(false)

    let cancelled = false
    ;(async () => {
      setOptionsLoading(true)
      setError(null)

      let alertsList = []
      let assigneeRows = []
      let alertsFailed = false
      let assigneesFailed = false

      try {
        const loaded = await getAlerts()
        alertsList = Array.isArray(loaded) ? loaded : []
      } catch (e) {
        console.error('[CreateTicketDialog] getAlerts failed', e)
        alertsFailed = true
      }

      try {
        const loaded = await getProjectAssignees()
        assigneeRows = Array.isArray(loaded) ? loaded : []
      } catch (e) {
        console.error('[CreateTicketDialog] getProjectAssignees failed', e)
        assigneesFailed = true
      }

      if (cancelled) return

      if (isEdit && editingTicket) {
        assigneeRows = mergeAssigneeOptionsFromTicket(assigneeRows, editingTicket)
      }

      setAlerts(alertsList)
      setAssignees(assigneeRows)

      if (!isKgCreate && !isEdit) {
        const aid =
          initialAlertId != null && String(initialAlertId).trim() !== '' ? String(initialAlertId).trim() : ''
        if (aid) {
          const found = findAlertInList(alertsList, aid)
          if (found) {
            const hasInitialName = initialName != null && String(initialName).trim() !== ''
            if (!hasInitialName) setName(alertDisplayName(found))
            setDescription(alertHelpText(found))
          }
        }
      }

      const hasAlertContext =
        Boolean(knowledgeGraphAlertContext) ||
        (isEdit && editingTicket?.alertId != null && String(editingTicket.alertId).trim() !== '')

      if (!cancelled) {
        if (alertsFailed && assigneesFailed) {
          setError('Could not load alerts or assignees.')
        } else if (alertsFailed && !hasAlertContext) {
          setError('Could not load alerts.')
        } else if (assigneesFailed && assigneeRows.length === 0) {
          setError('Could not load assignees.')
        }
      }
    })()
      .catch((e) => {
        console.error('[CreateTicketDialog] options load failed', e)
        if (!cancelled) setError('Could not load alerts or assignees.')
      })
      .finally(() => {
        if (!cancelled) setOptionsLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [open, mode, editingTicket, initialTicketId, initialName, initialAlertId, knowledgeGraphAlert])

  const assigneeLabelById = useMemo(() => {
    const m = new Map()
    assignees.forEach((a) => m.set(a.id, a.label))
    return m
  }, [assignees])

  const alertsSortedNewestFirst = useMemo(() => {
    const list = Array.isArray(alerts) ? [...alerts] : []
    list.sort((a, b) => {
      const dt = alertSortTimeMs(b) - alertSortTimeMs(a)
      if (dt !== 0) return dt
      const ida = getAlertItemIdForTicket(a)
      const idb = getAlertItemIdForTicket(b)
      return idb.localeCompare(ida)
    })
    return list
  }, [alerts])

  const alertsForSelect = alertsSortedNewestFirst

  const contextAlert = useMemo(
    () =>
      resolveContextAlert({
        fromKnowledgeGraph: Boolean(knowledgeGraphAlertContext),
        knowledgeGraphAlert: knowledgeGraphAlertContext,
        isEditMode,
        editingTicket,
        initialAlertId: mode === 'create' ? initialAlertId : null,
        alertsList: alertsSortedNewestFirst,
      }),
    [
      fromKnowledgeGraphCreate,
      knowledgeGraphAlertContext,
      isEditMode,
      editingTicket,
      mode,
      initialAlertId,
      alertsSortedNewestFirst,
    ]
  )

  useEffect(() => {
    if (!open || optionsLoading || fromKnowledgeGraphCreate || Boolean(knowledgeGraphAlertContext)) return
    const id = String(alertId).trim()
    if (!id) return
    if (contextAlert && alertMatchesId(contextAlert, id)) return
    if (findAlertInList(alertsForSelect, id)) return
    setAlertId('')
  }, [open, optionsLoading, alertId, alertsForSelect, fromKnowledgeGraphCreate, knowledgeGraphAlertContext, contextAlert])

  const formValid = useMemo(() => {
    if (optionsLoading) return false
    if (!String(name).trim()) return false
    if (!status) return false
    if (!priority) return false
    if (fromKnowledgeGraphCreate && contextAlert) {
      const aid = getAlertItemIdForTicket(contextAlert) || String(alertId).trim()
      return Boolean(aid)
    }
    const id = String(alertId).trim()
    if (!id) return false
    if (contextAlert && alertMatchesId(contextAlert, id)) return true
    return Boolean(findAlertInList(alertsForSelect, id))
  }, [
    optionsLoading,
    name,
    status,
    priority,
    alertId,
    alertsForSelect,
    fromKnowledgeGraphCreate,
    knowledgeGraphAlertContext,
    contextAlert,
  ])

  const handleCopyTicketLink = useCallback(() => {
    const url = buildAllTicketsTicketEditShareUrl(ticketId, router)
    const text = url || String(ticketId || '').trim()
    if (!text) return
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {})
    }
  }, [ticketId, router])

  const handleTicketAckToggle = useCallback(async () => {
    if (!isEditMode || fromKnowledgeGraphCreate || submitting || ackSaving || optionsLoading || !formValid) return
    const editItemIdTrimmed = String(editingTicket?._itemId ?? '').trim()
    if (!editItemIdTrimmed) return

    const hadAck = Boolean(String(acknowledgedBy).trim())
    const nextAck = hadAck ? '' : (currentUserAckName.trim() || 'User')

    setAckSaving(true)
    setError(null)
    try {
      const assigneeDisplay =
        assigneeUserId && assigneeLabelById.has(assigneeUserId)
          ? assigneeLabelById.get(assigneeUserId)
          : ''
      const idStr = String(alertId).trim()
      const selectedAlert = resolveSelectedAlert(alertsForSelect, contextAlert, idStr)
      const persistedAlertId = getAlertItemIdForTicket(selectedAlert) || idStr

      const payloadBase = {
        ticketId,
        title: String(name).trim(),
        description,
        status,
        priority,
        alertId: persistedAlertId,
        ...(selectedAlert ? { alert: selectedAlert } : {}),
        assignee: assigneeDisplay || '',
        assigneeUserId: assigneeUserId || '',
        acknowledged: nextAck,
      }

      await updateTicket(editItemIdTrimmed, payloadBase)
      setAcknowledgedBy(nextAck)
      onCreated?.()
    } catch (e) {
      console.error(e)
      setError(e?.message || 'Could not update acknowledgement.')
    } finally {
      setAckSaving(false)
    }
  }, [
    isEditMode,
    fromKnowledgeGraphCreate,
    submitting,
    ackSaving,
    optionsLoading,
    formValid,
    editingTicket,
    acknowledgedBy,
    currentUserAckName,
    assigneeUserId,
    assigneeLabelById,
    alertsForSelect,
    contextAlert,
    ticketId,
    name,
    description,
    status,
    priority,
    alertId,
    onCreated,
  ])

  const handleSave = async () => {
    if (!formValid || submitting || ackSaving) return
    const editItemIdTrimmed =
      mode === 'edit' ? String(editingTicket?._itemId ?? '').trim() : ''
    setSubmitting(true)
    setError(null)
    try {
      const assigneeDisplay =
        assigneeUserId && assigneeLabelById.has(assigneeUserId)
          ? assigneeLabelById.get(assigneeUserId)
          : ''
      const idStr = String(alertId).trim()
      const selectedAlert = resolveSelectedAlert(alertsForSelect, contextAlert, idStr)
      const persistedAlertId = getAlertItemIdForTicket(selectedAlert) || idStr

      const payloadBase = {
        ticketId,
        title: String(name).trim(),
        description,
        status,
        priority,
        alertId: persistedAlertId,
        ...(selectedAlert ? { alert: selectedAlert } : {}),
        assignee: assigneeDisplay || '',
        assigneeUserId: assigneeUserId || '',
        acknowledged: acknowledgedBy,
        ...(appCtx?.router ? { router: appCtx.router } : {}),
        ...(appCtx?.user
          ? {
              creator: {
                name: formatProjectUserDisplayName(appCtx.user),
                email: String(appCtx.user.email ?? appCtx.user._email ?? '').trim(),
                userId: String(appCtx.user._id ?? '').trim(),
              },
            }
          : {}),
      }

      if (fromKnowledgeGraphCreate) {
        await createTicket(payloadBase)
        onCreated?.({
          ticketId: payloadBase.ticketId,
          title: payloadBase.title,
        })
        onClose()
      } else if (editItemIdTrimmed) {
        await updateTicket(editItemIdTrimmed, payloadBase)
        onCreated?.()
        onClose()
      } else {
        await createTicket(payloadBase)
        onCreated?.()
        onClose()
      }
    } catch (e) {
      console.error(e)
      const savingEdit = Boolean(editItemIdTrimmed)
      const message = e?.message || (savingEdit ? 'Could not save ticket.' : 'Could not create ticket.')
      if (fromKnowledgeGraphCreate && onCreateFailed) {
        onCreateFailed({ message })
      }
      setError(message)
    } finally {
      setSubmitting(false)
    }
  }

  const fieldLabelSx = {
    fontSize: 12,
    fontWeight: 700,
    color: 'rgba(0,0,0,0.65)',
    mb: 0.5,
  }

  const fieldPlaceholderSx = {
    fontSize: 14,
    fontWeight: 400,
    color: 'rgba(0,0,0,0.42)',
  }

  /** Outlined selects aligned with `TextField` size="small" / variant="outlined" (no floating label / notch). */
  const outlinedSelectSx = {
    width: '100%',
    borderRadius: 1,
    '& .MuiOutlinedInput-notchedOutline': {
      borderColor: 'rgba(0, 0, 0, 0.23)',
    },
    '&:hover .MuiOutlinedInput-notchedOutline': {
      borderColor: 'rgba(0, 0, 0, 0.87)',
    },
    '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
      borderWidth: 1,
    },
  }

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!submitting && !ackSaving) onClose()
      }}
      maxWidth={false}
      scroll="paper"
      PaperProps={{
        sx: {
          width: 'min(440px, 94vw)',
          maxHeight: 'min(720px, 90vh)',
          borderRadius: 2,
        },
      }}
    >
      <DialogTitle
        sx={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          pr: 1,
          py: 2,
          borderBottom: '1px solid #eee',
        }}
      >
        <Typography component="span" sx={{ fontWeight: 700, fontSize: '1.1rem' }}>
          {mode === 'edit' ? 'Ticket' : 'Create ticket'}
        </Typography>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
          {isEditMode ? (
            <Tooltip
              title={
                String(acknowledgedBy).trim() ? (
                  <Box sx={{ py: 0.25 }}>
                    <Typography variant="body2" component="div">
                      <strong>Acknowledged:</strong> {String(acknowledgedBy).trim()}
                    </Typography>
                    <Typography variant="caption" component="div" sx={{ mt: 0.5, display: 'block', opacity: 0.9 }}>
                      Click to clear acknowledgement
                    </Typography>
                  </Box>
                ) : (
                  'Mark this ticket as acknowledged (saved immediately)'
                )
              }
              placement="left"
              arrow
              enterDelay={200}
              disableHoverListener={ackSaving}
            >
              <Box
                component="span"
                onClick={() => handleTicketAckToggle()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    handleTicketAckToggle()
                  }
                }}
                role="button"
                tabIndex={0}
                aria-label={
                  String(acknowledgedBy).trim()
                    ? 'Ticket acknowledged — click to clear'
                    : 'Mark ticket as acknowledged'
                }
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: ackSaving || submitting || optionsLoading ? 'not-allowed' : 'pointer',
                  opacity: ackSaving || submitting || optionsLoading ? 0.55 : 1,
                  pointerEvents: ackSaving || submitting || optionsLoading ? 'none' : 'auto',
                  mr: 0.5,
                  p: 0.5,
                  color: '#1d1d1d',
                }}
              >
                <i
                  className={String(acknowledgedBy).trim() ? 'fas fa-eye' : 'fas fa-eye-slash'}
                  style={{ fontSize: 18 }}
                />
              </Box>
            </Tooltip>
          ) : null}
          <IconButton onClick={onClose} size="small" aria-label="Close" disabled={submitting || ackSaving}>
            <CloseIcon />
          </IconButton>
        </Box>
      </DialogTitle>
      <DialogContent
        dividers
        sx={{
          pt: '20px !important',
          pb: 2,
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
        }}
      >
        {optionsLoading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 2 }}>
            <CircularProgress size={28} sx={{ color: ACCENT }} />
          </Box>
        ) : null}

        {error ? (
          <Typography variant="body2" color="error">
            {error}
          </Typography>
        ) : null}

        <Box>
          <Typography sx={fieldLabelSx}>Ticket id</Typography>
          <TextField value={ticketId} fullWidth size="small" variant="outlined" InputProps={{ readOnly: true }} />
        </Box>

        <Box>
          <Typography sx={fieldLabelSx}>Alert</Typography>
          <Select
            size="small"
            variant="outlined"
            fullWidth
            displayEmpty
            value={alertId}
            disabled={
              fromKnowledgeGraphCreate ||
              Boolean(knowledgeGraphAlertContext) ||
              (!optionsLoading && alertsForSelect.length === 0)
            }
            onChange={(e) => {
              const nextId = e.target.value
              setAlertId(nextId)
              const a = findAlertInList(alertsForSelect, nextId)
              if (a) {
                setName(alertDisplayName(a))
                setDescription(alertHelpText(a))
              }
            }}
            input={<OutlinedInput notched={false} />}
            inputProps={{ 'aria-label': 'Alert' }}
            renderValue={(selected) => {
              if (!selected) {
                return (
                  <Typography component="span" sx={fieldPlaceholderSx}>
                    Select alert
                  </Typography>
                )
              }
              const a = resolveSelectedAlert(alertsForSelect, contextAlert, selected)
              if (!a) {
                return (
                  <Typography component="span" sx={{ fontSize: 14, fontWeight: 400, color: 'rgba(0,0,0,0.87)' }}>
                    {selected}
                  </Typography>
                )
              }
              return <AlertSelectRow alert={a} />
            }}
            sx={outlinedSelectSx}
          >
            {alertsForSelect.map((a) => {
              const rowId = getAlertItemIdForTicket(a)
              return (
                <MenuItem key={rowId || JSON.stringify(a)} value={rowId} sx={{ py: 1 }} disabled={!rowId}>
                  <AlertSelectRow alert={a} />
                </MenuItem>
              )
            })}
          </Select>
          {!optionsLoading && alerts.length > 0 && alertsForSelect.length === 0 ? (
            <Typography variant="caption" sx={{ display: 'block', mt: 0.75, color: 'rgba(0,0,0,0.55)' }}>
              No alerts match the current selection.
            </Typography>
          ) : null}
          {!optionsLoading && alerts.length === 0 ? (
            <Typography variant="caption" sx={{ display: 'block', mt: 0.75, color: 'rgba(0,0,0,0.55)' }}>
              No alerts are available yet.
            </Typography>
          ) : null}
        </Box>

        <Box>
          <Typography sx={fieldLabelSx}>Name</Typography>
          <TextField
            value={name}
            onChange={(e) => setName(e.target.value)}
            fullWidth
            size="small"
            variant="outlined"
            placeholder="Ticket title"
          />
        </Box>

        <Box>
          <Typography sx={fieldLabelSx}>Status</Typography>
          <Select
            size="small"
            variant="outlined"
            fullWidth
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            input={<OutlinedInput notched={false} />}
            inputProps={{ 'aria-label': 'Status' }}
            renderValue={(selected) => (
              <Typography component="span" sx={{ fontSize: 14, fontWeight: 400, color: 'rgba(0,0,0,0.87)' }}>
                {selected}
              </Typography>
            )}
            sx={outlinedSelectSx}
          >
            {TICKET_STATUS_OPTIONS.map((s) => (
              <MenuItem key={s} value={s}>
                {s}
              </MenuItem>
            ))}
          </Select>
        </Box>

        <Box>
          <Typography sx={fieldLabelSx}>Priority</Typography>
          <Select
            size="small"
            variant="outlined"
            fullWidth
            displayEmpty
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
            input={<OutlinedInput notched={false} />}
            inputProps={{ 'aria-label': 'Priority' }}
            renderValue={(selected) =>
              selected ? (
                <Typography component="span" sx={{ fontSize: 14, fontWeight: 400, color: 'rgba(0,0,0,0.87)' }}>
                  {selected}
                </Typography>
              ) : (
                <Typography component="span" sx={fieldPlaceholderSx}>
                  Select priority
                </Typography>
              )
            }
            sx={outlinedSelectSx}
          >
            <MenuItem value="Low">Low</MenuItem>
            <MenuItem value="Medium">Medium</MenuItem>
            <MenuItem value="Major">Major</MenuItem>
          </Select>
        </Box>

        <Box>
          <Typography sx={fieldLabelSx}>Assignee</Typography>
          <Select
            size="small"
            variant="outlined"
            fullWidth
            displayEmpty
            value={assigneeUserId}
            onChange={(e) => setAssigneeUserId(e.target.value)}
            input={<OutlinedInput notched={false} />}
            inputProps={{ 'aria-label': 'Assignee' }}
            renderValue={(selected) => {
              if (!selected) {
                return (
                  <Typography component="span" sx={fieldPlaceholderSx}>
                    Select assignee (optional)
                  </Typography>
                )
              }
              const label = assigneeLabelById.get(selected)
              return (
                <Typography component="span" sx={{ fontSize: 14, fontWeight: 400, color: 'rgba(0,0,0,0.87)' }}>
                  {label || selected}
                </Typography>
              )
            }}
            sx={outlinedSelectSx}
          >
            <MenuItem value="">
              <Typography sx={{ fontSize: 14, color: 'rgba(0,0,0,0.42)' }}>None</Typography>
            </MenuItem>
            {assignees.map((u) => (
              <MenuItem key={u.id} value={u.id}>
                {u.label}
              </MenuItem>
            ))}
          </Select>
        </Box>

        <Box>
          <Typography sx={fieldLabelSx}>Description</Typography>
          <TextField
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            fullWidth
            multiline
            minRows={4}
            size="small"
            variant="outlined"
            placeholder="Add details (optional)"
          />
        </Box>
      </DialogContent>

      <DialogActions
        sx={{
          flexDirection: 'column',
          alignItems: 'stretch',
          px: 2,
          py: 2,
          gap: 1.5,
        }}
      >
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: isEditMode ? 'space-between' : 'flex-end',
            width: '100%',
          }}
        >
          {isEditMode ? (
            <Tooltip
              title="Copy link — paste in the browser to open All Tickets with this ticket’s edit dialog"
              placement="top"
              arrow
            >
              <Button
                type="button"
                onClick={handleCopyTicketLink}
                startIcon={
                  <Box
                    component="img"
                    src="/icons/links-fill%201.svg"
                    alt=""
                    aria-hidden
                    sx={{ width: 20, height: 20, display: 'block', flexShrink: 0 }}
                  />
                }
                sx={{
                  color: ACCENT,
                  textTransform: 'none',
                  fontWeight: 600,
                  p: 0,
                  minWidth: 0,
                  '&:hover': { backgroundColor: 'transparent', textDecoration: 'underline' },
                }}
              >
                Ticket link
              </Button>
            </Tooltip>
          ) : null}
          <Box sx={{ display: 'flex', gap: 1 }}>
            <Button onClick={onClose} disabled={submitting || ackSaving} sx={{ textTransform: 'none', color: '#444' }}>
              Cancel
            </Button>
            <Button
              variant="contained"
              disableElevation
              disabled={!formValid || submitting || ackSaving}
              onClick={handleSave}
              sx={{
                textTransform: 'none',
                fontWeight: 600,
                backgroundColor: ACCENT,
                '&:hover': { backgroundColor: '#c01278' },
              }}
            >
              {submitting ? (
                <CircularProgress size={20} color="inherit" />
              ) : mode === 'edit' ? (
                'Save'
              ) : (
                'Create'
              )}
            </Button>
          </Box>
        </Box>
      </DialogActions>
    </Dialog>
  )
}
