import React, { useEffect, useMemo, useState } from 'react'
import { Box } from '@mui/material'

import { SimpleTextReducer } from '@invicara/ipa-core/modules/IpaControls'

import {
  formatNotificationRelativeTime,
  normalizeNotificationForCard,
} from '../../../services/notificationService'
import './NotificationCard.scss'

const FOOTER_HEIGHT_PX = 22
const SUBTITLE_BLOCK_HEIGHT_PX = 32
const HEADLINE_BLOCK_HEIGHT_PX = 36

const styles = {
  container: {
    width: '100%',
    boxSizing: 'border-box',
    border: '1px solid #EBEBEB',
    borderRadius: '4px',
    padding: '10px 14px',
    margin: '4px 0px',
    display: 'flex',
    flexDirection: 'column',
    backgroundColor: '#FFFFFF',
    minHeight: 138,
  },
  clickableContainer: {
    cursor: 'pointer',
  },
  unreadContainer: {
    backgroundColor: '#FFF7FC',
    borderColor: '#F3B6D9',
  },
  tagContainer: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-end',
    width: '100%',
  },
  readIndicatorButton: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 0,
    border: 'none',
    background: 'transparent',
    cursor: 'pointer',
    width: 14,
    height: 14,
    flexShrink: 0,
  },
  readIndicatorImg: {
    width: 10,
    height: 10,
    objectFit: 'contain',
    display: 'block',
  },
  headerRow: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: '8px',
    width: '100%',
    marginTop: '2px',
    minHeight: `${HEADLINE_BLOCK_HEIGHT_PX}px`,
  },
  headline: {
    flex: 1,
    minWidth: 0,
    fontSize: '14px',
    lineHeight: '18px',
    minHeight: `${HEADLINE_BLOCK_HEIGHT_PX}px`,
    maxHeight: `${HEADLINE_BLOCK_HEIGHT_PX}px`,
    color: '#5D5D5D',
    margin: 0,
    fontWeight: 600,
    overflow: 'hidden',
    display: '-webkit-box',
    WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical',
  },
  relativeTime: {
    flexShrink: 0,
    fontSize: '12px',
    lineHeight: '18px',
    color: '#757575',
    whiteSpace: 'nowrap',
  },
  subtitleSlot: {
    marginTop: '4px',
    minHeight: `${SUBTITLE_BLOCK_HEIGHT_PX}px`,
    maxHeight: `${SUBTITLE_BLOCK_HEIGHT_PX}px`,
    overflow: 'hidden',
  },
  subtitle: {
    fontSize: '13px',
    fontWeight: 600,
    color: '#5D5D5D',
    lineHeight: '16px',
    minHeight: `${SUBTITLE_BLOCK_HEIGHT_PX}px`,
    maxHeight: `${SUBTITLE_BLOCK_HEIGHT_PX}px`,
    wordBreak: 'break-word',
    overflow: 'hidden',
    display: '-webkit-box',
    WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical',
  },
  footerContainer: {
    flexShrink: 0,
    marginTop: 'auto',
    paddingTop: '6px',
    minHeight: `${FOOTER_HEIGHT_PX}px`,
    display: 'flex',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  openActionButton: {
    color: '#DF158C',
    cursor: 'pointer',
    fontSize: '14px',
    fontWeight: 600,
    lineHeight: `${FOOTER_HEIGHT_PX}px`,
  },
  footerPlaceholder: {
    display: 'block',
    width: '100%',
    height: `${FOOTER_HEIGHT_PX}px`,
    visibility: 'hidden',
    pointerEvents: 'none',
  },
  unreadTitle: {
    fontWeight: 700,
    color: '#1D1D1D',
  },
  readTitle: {
    fontWeight: 600,
    color: '#5D5D5D',
  },
}

function ReadIndicator({ isAcknowledged, isUpdating, onToggle }) {
  return (
    <Box
      component="button"
      type="button"
      sx={styles.readIndicatorButton}
      onClick={onToggle}
      disabled={isUpdating}
      aria-label={isAcknowledged ? 'Mark notification as unread' : 'Mark notification as read'}
    >
      <Box
        component="img"
        src={isAcknowledged ? '/icons/circle-half.svg' : '/icons/circle-blue.svg'}
        alt=""
        sx={styles.readIndicatorImg}
      />
    </Box>
  )
}

/**
 * @param {object} props
 * @param {object} props.notification - Normalised drawer notification row
 * @param {object | string} [props.viewerUser] - Signed-in user (resolves per-user read state)
 * @param {object} [props.containerStyle]
 * @param {(notificationID: string, acknowledged: boolean) => void | Promise<void>} [props.onAcknowledgedChange]
 * @param {(payload: { notification: object, alert: object | null }) => void | Promise<void>} [props.onOpenAlert]
 */
const NotificationCard = ({
  notification: notificationProp,
  viewerUser,
  containerStyle,
  onAcknowledgedChange,
  onOpenAlert,
}) => {
  const notification = useMemo(
    () => normalizeNotificationForCard(notificationProp, viewerUser),
    [notificationProp, viewerUser]
  )

  const [isAcknowledged, setIsAcknowledged] = useState(() =>
    Boolean(notificationProp?.acknowledged ?? notification?.acknowledged)
  )
  const [isAcknowledgedUpdating, setIsAcknowledgedUpdating] = useState(false)

  useEffect(() => {
    if (isAcknowledgedUpdating) return
    setIsAcknowledged(Boolean(notificationProp?.acknowledged ?? notification?.acknowledged))
  }, [notificationProp?.acknowledged, notification?.acknowledged, isAcknowledgedUpdating])

  if (notification == null) return null

  const {
    _id: notificationId,
    navAlert,
    message,
    subtitle,
    displayTimestamp,
    openActionLabel,
    togglesReadOnCardClick,
    cardAriaLabel,
  } = notification

  const isUnread = !isAcknowledged
  const relativeTimeDisplay = formatNotificationRelativeTime(displayTimestamp)
  const isCardInteractive = togglesReadOnCardClick && Boolean(onAcknowledgedChange)

  const cardSx = containerStyle
    ? [
        styles.container,
        isCardInteractive ? styles.clickableContainer : null,
        isUnread && styles.unreadContainer,
        containerStyle,
      ]
    : [
        styles.container,
        isCardInteractive ? styles.clickableContainer : null,
        isUnread && styles.unreadContainer,
      ]

  const setAcknowledged = async (nextAcknowledged) => {
    if (isAcknowledgedUpdating || notificationId == null) return
    setIsAcknowledged(nextAcknowledged)
    setIsAcknowledgedUpdating(true)
    try {
      if (onAcknowledgedChange) {
        await onAcknowledgedChange(notificationId, nextAcknowledged)
      }
    } catch (error) {
      setIsAcknowledged(isAcknowledged)
      console.error('Unable to update notification read state', error)
    } finally {
      setIsAcknowledgedUpdating(false)
    }
  }

  const handleReadIndicatorClick = (e) => {
    e.stopPropagation()
    setAcknowledged(!isAcknowledged)
  }

  const handleOpen = () => {
    if (onOpenAlert) {
      onOpenAlert({ notification, alert: navAlert })
    }
  }

  const handleCardClick = () => {
    if (!togglesReadOnCardClick) return
    setAcknowledged(!isAcknowledged)
  }

  const handleCardKeyDown = (e) => {
    if (!togglesReadOnCardClick) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      setAcknowledged(!isAcknowledged)
    }
  }

  return (
    <Box
      sx={cardSx}
      onClick={isCardInteractive ? handleCardClick : undefined}
      onKeyDown={isCardInteractive ? handleCardKeyDown : undefined}
      role={isCardInteractive ? 'button' : undefined}
      tabIndex={isCardInteractive ? 0 : undefined}
      aria-label={
        isCardInteractive
          ? `${isUnread ? 'Mark notification as read' : 'Mark notification as unread'}. ${cardAriaLabel}`
          : undefined
      }
    >
      <Box sx={styles.tagContainer}>
        <ReadIndicator
          isAcknowledged={isAcknowledged}
          isUpdating={isAcknowledgedUpdating}
          onToggle={handleReadIndicatorClick}
        />
      </Box>

      <Box sx={styles.headerRow}>
        <p
          className="notification-card__headline"
          style={{
            ...styles.headline,
            ...(isUnread ? styles.unreadTitle : styles.readTitle),
          }}
        >
          {message}
        </p>
        {relativeTimeDisplay ? (
          <span className="notification-card__relativeTime" style={styles.relativeTime}>
            {relativeTimeDisplay}
          </span>
        ) : null}
      </Box>

      <Box sx={styles.subtitleSlot}>
        {subtitle ? (
          <div className="notification-card__subtitle" style={styles.subtitle}>
            <SimpleTextReducer text={subtitle} limit={120} />
          </div>
        ) : null}
      </Box>

      <Box sx={styles.footerContainer}>
        {openActionLabel ? (
          <div
            style={styles.openActionButton}
            onClick={(e) => {
              e.stopPropagation()
              handleOpen()
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                e.stopPropagation()
                handleOpen()
              }
            }}
            role="button"
            tabIndex={0}
          >
            {openActionLabel}
          </div>
        ) : (
          <span style={styles.footerPlaceholder} aria-hidden="true">
            Open
          </span>
        )}
      </Box>
    </Box>
  )
}

export default NotificationCard
