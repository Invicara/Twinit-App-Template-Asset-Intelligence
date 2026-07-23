import React, { useContext } from 'react'
import { Box, Tooltip } from '@mui/material'
import { AppContext } from '@invicara/ipa-core/modules/IpaUtils'
import { useDispatch, useSelector } from 'react-redux'

import { IafItemSvc } from '@dtplatform/platform-api'
import { parseCanonicalTicketStatus } from '../../../services/ticketService'
import {
  ALERT_OPERATIONAL_TAG_COLORS,
  navigateToKnowledgeGraph,
  normalizeAlertOperationalCategory,
  normalizeAlertSeverity,
  persistSelectedAlert,
} from '../../../services/selectedAlertNavigation'

import { setAckUpdatingAlertId, getAckUpdatingAlertId, updateAlertAck } from '../../redux/alerts'

import './AlertCard.scss'

const styles = {
    container: {
        width: '100%',
        minHeight: '160px',
        height: 'auto',
        maxHeight: 'none',
        boxSizing: 'border-box',
        border: '1px solid #EBEBEB',
        borderRadius: '4px',
        padding: '16px',
        margin: '8px 0px',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: '#FFFFFF',
    },
    tagContainer: {
        display: 'flex',
        alignItems: 'center',
        width: '100%',
    },
    tag: {
        padding: '2px 6px',
        backgroundColor: '#F9A825',
        color: '#FFFFFF',
        textAlign: 'center',
        fontSize: '12px',
        fontWeight: 700,
        borderRadius: '2px'
    },
    statusTag: {
        padding: '2px 6px',
        margin: '0px 4px',
        backgroundColor: '#DCDCDC',
        color: '#1D1D1D',
        textAlign: 'center',
        fontSize: '12px',
        fontWeight: 700,
        borderRadius: '2px'
    },
    priorityIconWrap: {
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 24,
        height: 24,
        margin: '0px 4px',
        flexShrink: 0,
    },
    footerContainer: {
        flexShrink: 0,
        paddingTop: '16px',
        display: 'flex',
        justifyContent: 'space-between',
    },
    openAlertButton: {
        color: '#DF158C',
        cursor: 'pointer'
    },
    eyeIconWrap: {
        marginLeft: 'auto',
        display: 'inline-flex',
        alignItems: 'center',
        cursor: 'pointer',
    },
    eyeIcon: {
        cursor: 'pointer',
    },
    eyeIconLoading: {
        color: '#BDBDBD',
        cursor: 'not-allowed',
    },
    eyeIconWrapLoading: {
        opacity: 0.55,
        pointerEvents: 'none',
        cursor: 'not-allowed',
    },
    containerHomeCarousel: {
        height: '100%',
        minHeight: '200px',
        maxHeight: '200px',
        overflow: 'hidden',
        margin: 0,
    },
    tagContainerHomeCarousel: {
        flexShrink: 0,
        gap: '4px',
    },
    bodyHomeCarousel: {
        flex: '1 1 auto',
        minHeight: 0,
        overflow: 'hidden',
    },
    carouselBottomHomeCarousel: {
        flexShrink: 0,
        marginTop: 'auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 0,
    },
    footerHomeCarousel: {
        flexShrink: 0,
        paddingTop: 0,
    },
}

/** Public SVGs in `app/public/icons`. Blue = Low; green = Medium; red = Major (alert severity from KG). */
function severityIconSrc(severityNorm) {
  if (severityNorm === 'Major') return '/icons/red.svg'
  if (severityNorm === 'Medium') return '/icons/green.svg'
  return '/icons/blue.svg'
}

const AlertCard = ({
    alert,
    user,
    latestSparkTsVal,
    onAlertAckUpdated,
    containerStyle,
    linkedTicket = null,
    aggregateTicketStatus = null,
    homeCarousel = false,
}) => {
    const appCtx = useContext(AppContext)
    const dispatch = useDispatch()
    const ackUpdatingAlertId = useSelector(getAckUpdatingAlertId)

    const isAckBusy = ackUpdatingAlertId != null && alert?._id === ackUpdatingAlertId

    /**
     * Formats the stored instant in UTC (same wall-clock as ISO Z / offset-normalized instant), not browser local time.
     * @param {string | Date | null | undefined} timestamp - e.g. "2026-04-07T10:50:00+01:00" or "2026-01-07T07:40:00Z"
     * @returns {string} e.g. "Tue 16 Dec 2025 - 14:32 (GMT/UTC)"
     */
    function timeStampFormat(timestamp) {
        if (timestamp == null || timestamp === '') return ''

        const d = timestamp instanceof Date ? timestamp : new Date(timestamp)
        if (Number.isNaN(d.getTime())) return typeof timestamp === 'string' ? timestamp : ''

        const utc = { timeZone: 'UTC' }
        const weekday = d.toLocaleDateString('en-GB', { weekday: 'short', ...utc })
        const day = d.getUTCDate()
        const month = d.toLocaleDateString('en-GB', { month: 'short', ...utc })
        const year = d.getUTCFullYear()
        const hh = String(d.getUTCHours()).padStart(2, '0')
        const mm = String(d.getUTCMinutes()).padStart(2, '0')

        return `${weekday} ${day} ${month} ${year} - ${hh}:${mm} (GMT/UTC)`
    }

    const handleMarkedAsRead = async (alertRow) => {
        if (isAckBusy || alertRow?._id == null) return

        const nextRead = !alertRow?.acknowledged?.read
        const acknowledged = {
            read: nextRead,
            readAt: new Date().toISOString(),
            readBy: user?._fullname,
        }

        try {
            dispatch(setAckUpdatingAlertId(alertRow._id))
            const query = { _userType: 'bms_alert_coll' }

            const alertRes = await IafItemSvc.getNamedUserItems({ query }, {}, {})
            const alertCollectionId = alertRes._list[0]._id
            const relatedItemUpdate = { ...alertRow, acknowledged }

            await IafItemSvc.updateRelatedItem(alertCollectionId, alertRow._id, relatedItemUpdate)
            dispatch(updateAlertAck({ alertId: alertRow._id, acknowledged }))
            onAlertAckUpdated?.()
        } catch (error) {
            console.error('error', error)
        } finally {
            dispatch(setAckUpdatingAlertId(null))
        }
    }

    const handleOpenAlert = () => {
        if (!alert || typeof alert !== 'object') return
        persistSelectedAlert(alert)
        navigateToKnowledgeGraph(appCtx?.router)
    }

    const ack = alert?.acknowledged
    const readAtDisplay =
        ack?.readAt != null && ack.readAt !== ''
            ? timeStampFormat(ack.readAt instanceof Date ? ack.readAt.toISOString() : ack.readAt)
            : '—'

    const eyeIconStyle = isAckBusy
        ? { ...styles.eyeIcon, ...styles.eyeIconLoading }
        : styles.eyeIcon

    const eyeWrapSx = isAckBusy
        ? { ...styles.eyeIconWrap, ...styles.eyeIconWrapLoading }
        : styles.eyeIconWrap

    const helpTextDisplay =
        alert?.help == null
            ? ''
            : String(alert.help)
                  .replace(/\r\n/g, '\n')
                  .replace(/\n{2,}/g, '\n')

    const hasLinkedTickets =
      linkedTicket != null ||
      (aggregateTicketStatus != null && String(aggregateTicketStatus).trim() !== '')

    const statusFromLinkedTicket = (() => {
      if (linkedTicket == null || linkedTicket.status == null) return null
      return parseCanonicalTicketStatus(linkedTicket.status)
    })()

    const statusLabel =
      aggregateTicketStatus != null && String(aggregateTicketStatus).trim() !== ''
        ? String(aggregateTicketStatus).trim()
        : statusFromLinkedTicket ?? 'To Do'

    const severityNorm = normalizeAlertSeverity(alert)
    const severityIcon = severityIconSrc(severityNorm)
    const severityAriaLabel = `Severity ${severityNorm}`

    const readStatusTooltip = (
        <div className="alert-card__readPanel">
            <div className="alert-card__readRow">
                <span className="alert-card__readLabel">read:</span>
                {ack?.read != null ? String(ack.read) : '—'}
            </div>
            <div className="alert-card__readRow">
                <span className="alert-card__readLabel">readBy:</span>
                {ack?.readBy ?? '—'}
            </div>
            <div className="alert-card__readRow">
                <span className="alert-card__readLabel">readAt:</span>
                {readAtDisplay}
            </div>
        </div>
    )

    const operationalCategory = normalizeAlertOperationalCategory(alert)
    const operationalTagColor =
      ALERT_OPERATIONAL_TAG_COLORS[operationalCategory] ??
      ALERT_OPERATIONAL_TAG_COLORS.Update

    const containerSx = homeCarousel
        ? [styles.container, styles.containerHomeCarousel, containerStyle]
        : containerStyle
          ? [styles.container, containerStyle]
          : styles.container

    return (
        <Box
            className={homeCarousel ? 'alert-card alert-card--homeCarousel' : 'alert-card'}
            sx={containerSx}
        >
            <Box sx={homeCarousel ? [styles.tagContainer, styles.tagContainerHomeCarousel] : styles.tagContainer}>
                <Box sx={styles.tag} style={{ backgroundColor: operationalTagColor }}>
                  {operationalCategory}
                </Box>
                {hasLinkedTickets ? (
                    <Box sx={styles.statusTag} aria-label="Ticket status">
                        {statusLabel}
                    </Box>
                ) : (
                    <span className="alert-card__noLinkedTicket" role="status">
                        No linked ticket
                    </span>
                )}
                <Box
                    component="img"
                    src={severityIcon}
                    alt=""
                    aria-label={severityAriaLabel}
                    sx={{ ...styles.priorityIconWrap, objectFit: 'contain' }}
                />
                {alert?.acknowledged?.read ? (
                    <Tooltip
                        title={readStatusTooltip}
                        placement="left"
                        arrow
                        enterDelay={200}
                        disableHoverListener={isAckBusy}
                        componentsProps={{
                            tooltip: {
                                sx: {
                                    bgcolor: 'rgba(29, 29, 29, 0.95)',
                                    maxWidth: 320,
                                },
                            },
                            arrow: {
                                sx: {
                                    color: 'rgba(29, 29, 29, 0.95)',
                                },
                            },
                        }}
                    >
                        <Box
                            component="span"
                            sx={eyeWrapSx}
                            onClick={() => handleMarkedAsRead(alert)}
                            role="button"
                            tabIndex={0}
                            aria-label="Mark alert as unwatched"
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault()
                                    handleMarkedAsRead(alert)
                                }
                            }}
                        >
                            <i className="fas fa-eye" style={eyeIconStyle} />
                        </Box>
                    </Tooltip>
                ) : (
                    <Box
                        component="span"
                        sx={eyeWrapSx}
                        onClick={() => handleMarkedAsRead(alert)}
                        role="button"
                        tabIndex={0}
                        aria-label="Mark alert as watched"
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault()
                                handleMarkedAsRead(alert)
                            }
                        }}
                    >
                        <i className="fas fa-eye-slash" style={eyeIconStyle} />
                    </Box>
                )}
            </Box>

            <h3
                className={
                    homeCarousel
                        ? 'alert-card__title alert-card__title--homeCarousel'
                        : 'alert-card__title'
                }
            >
                {alert?.meta?.dis}
            </h3>
            {homeCarousel ? (
                <div
                    className="alert-card__body alert-card__body--homeCarousel"
                    style={styles.bodyHomeCarousel}
                >
                    <div className="alert-card__bodyText--homeCarousel">
                        {helpTextDisplay}
                    </div>
                </div>
            ) : (
                <div className="alert-card__body">{helpTextDisplay}</div>
            )}

            {homeCarousel ? (
                <Box sx={styles.carouselBottomHomeCarousel}>
                    <Box sx={[styles.footerContainer, styles.footerHomeCarousel]}>
                        <div className="alert-card__timestamp">
                            {timeStampFormat(
                                latestSparkTsVal ?? alert?.sparkDetail?.ts?.val
                            )}
                        </div>
                        <div
                            style={styles.openAlertButton}
                            onClick={handleOpenAlert}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault()
                                    handleOpenAlert()
                                }
                            }}
                            role="button"
                            tabIndex={0}
                        >
                            Open Alert
                        </div>
                    </Box>
                </Box>
            ) : (
                <>
                    {alert?.totalDurationHours != null ? (
                        <div className="alert-card__duration">
                            Duration: {alert.totalDurationHours} hours
                        </div>
                    ) : null}
                    <Box sx={styles.footerContainer}>
                        <div className="alert-card__timestamp">
                            {timeStampFormat(
                                latestSparkTsVal ?? alert?.sparkDetail?.ts?.val
                            )}
                        </div>
                        <div
                            style={styles.openAlertButton}
                            onClick={handleOpenAlert}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault()
                                    handleOpenAlert()
                                }
                            }}
                            role="button"
                            tabIndex={0}
                        >
                            Open Alert
                        </div>
                    </Box>
                </>
            )}
        </Box>
    )
}

export default AlertCard;