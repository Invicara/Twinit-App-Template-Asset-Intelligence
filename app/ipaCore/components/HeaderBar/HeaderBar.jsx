import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, useContext, useMemo } from "react"
import { makeStyles } from "@material-ui/core";
import { useDispatch, useSelector } from "react-redux"
import { AppContext } from "@invicara/ipa-core/modules/IpaUtils"
import { palette } from "../../../styles/defaultTheme"

import AccountMenu from "./AccountMenu"
import SeparatorIcon from "../../../assets/icons/pipe.svg"
import Logo from "./Logo"
import EmptyStateCard from "../EmptyStateCard"
import NotificationCard from "../misc/NotificationCard"
import {
    DRAWER_NOTIFICATION_DAY_SECTIONS,
    DRAWER_OLDER_PAGE_SIZE,
    DRAWER_OLDER_SECTION,
    formatNotificationBellBadgeCount,
    groupDrawerNotificationsByDay,
    partitionDrawerNotificationsByRecency,
} from "../../../services/notificationService"
import { runNotificationAction } from "../../../services/notificationActionRunner"
import {
    navigateToKnowledgeGraph,
    persistSelectedAlert,
} from "../../../services/selectedAlertNavigation"
import {
    acknowledgeAllNotifications,
    acknowledgeNotification,
    fetchDrawerNotifications,
    getDrawerNotifications as selectDrawerNotifications,
    getDrawerUnreadNotificationCount,
} from "../../redux/notifications"
import { getTicketsRevision } from "../../redux/tickets"
import { useRegisterAppDispatch } from "../../redux/useRegisterAppDispatch"

const useStyles = makeStyles((theme) => ({
    container: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        height: theme.spacing(7),
        paddingLeft: theme.spacing(6),
        paddingRight: theme.spacing(3),
        backgroundColor: 'var(--head-bkg-color)',
        borderBottom: `1px solid ${palette.neutral['200']}`
    },
    logoWrapper: {
        display: 'flex',
        marginTop: 10,
        alignItems: 'center'
    },
    appTitle: {
        fontSize: 15,
        fontWeight: 700,
        marginLeft: 30,
        textWrap: 'nowrap',
        color: 'var(--head-appname-color)'
    },
    separator: {
        marginLeft: `2`,
        filter: 'brightness(0) invert(99%) sepia(0%) saturate(5%) hue-rotate(135deg) brightness(87%) contrast(96%)'
    },
    toolbar: {
        display: 'flex',
        alignItems: 'center',
        gap: theme.spacing(1)
    },
    notificationIconWrapper: {
        position: 'relative',
        width: '24px',
        height: '24px',
        padding: 0,
        border: 'none',
        background: 'transparent',
        cursor: 'pointer',
        marginRight: '10px'
    },
    notificationBadge: {
        position: 'absolute',
        top: '-6px',
        right: '-8px',
        minWidth: '16px',
        height: '16px',
        borderRadius: '8px',
        backgroundColor: '#DF158C',
        color: '#FFFFFF',
        fontSize: '10px',
        fontWeight: 700,
        lineHeight: '16px',
        textAlign: 'center',
        padding: '0 4px'
    },
    notificationDrawer: {
        position: 'fixed',
        zIndex: 1200,
        border: '1px solid #EBEBEB',
        backgroundColor: 'white',
        overflowY: 'auto',
        boxShadow: '0 4px 24px rgba(0, 0, 0, 0.08)',
        boxSizing: 'border-box',
    },
    notificationIconImg: {
        height: 24,
        width: 24,
    },
    drawerBody: {
        margin: 24,
    },
    drawerHeaderRow: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    drawerTitle: {
        fontSize: 24,
        color: '#1D1D1D',
    },
    drawerHeaderActionButton: {
        color: '#DF158C',
        backgroundColor: 'white',
        border: 'none',
        cursor: 'pointer',
        fontSize: '14px',
        fontWeight: 600,
        padding: 0,
        flexShrink: 0,
        '&:disabled': {
            color: '#BDBDBD',
            cursor: 'not-allowed',
        },
    },
    drawerTabsRow: {
        display: 'flex',
        gap: '24px',
        marginTop: '16px',
        borderBottom: '1px solid #EBEBEB',
    },
    drawerTab: {
        background: 'none',
        border: 'none',
        padding: '0 0 10px',
        margin: 0,
        fontSize: '14px',
        fontWeight: 600,
        color: '#5D5D5D',
        cursor: 'pointer',
        borderBottom: '2px solid transparent',
    },
    drawerTabActive: {
        color: '#DF158C',
        borderBottomColor: '#DF158C',
    },
    drawerSectionHeading: {
        fontWeight: 700,
        color: '#5D5D5D',
        marginTop: 16,
        marginBottom: 4,
        fontSize: '14px',
    },
    drawerTabEmptyMessage: {
        margin: 24,
    },
    drawerLoadMoreSentinel: {
        height: 1,
        width: '100%',
        flexShrink: 0,
    },
    drawerLoadMoreHint: {
        textAlign: 'center',
        fontSize: 12,
        color: '#757575',
        padding: '12px 0 4px',
    },
}))

/** No Redux alert hooks — used for template manager projects. */
function HeaderBarWithoutNotifications(props) {
    useRegisterAppDispatch()
    const classes = useStyles()
    const appTitle = props.userConfig?.settings?.appTitle

    return (
        <div className={`HeaderBar__container ${classes.container}`}>
            <div className={classes.logoWrapper}>
                <Logo userGroupId={props?.selectedItems?.selectedUserGroupId} appImageSettings={props?.userConfig?.settings?.appImage} />
                {appTitle &&
                    <span className={classes.appTitle}>{appTitle}</span>
                }
            </div>
            <div className={classes.toolbar}>
                <AccountMenu { ...props } />
            </div>
        </div>
    )
}

/** Ticket notification fetch, bell, and drawer — only mounted when notifications are enabled. */
function HeaderBarWithNotifications(props) {
    useRegisterAppDispatch()
    const dispatch = useDispatch()
    const appTitle = props.userConfig?.settings?.appTitle

    const [isNotificationDrawerOpen, setIsNotificationDrawerOpen] = useState(false)
    const [olderVisibleCount, setOlderVisibleCount] = useState(0)
    const [drawerTab, setDrawerTab] = useState('all')
    const [isBulkAcknowledgedUpdating, setIsBulkAcknowledgedUpdating] = useState(false)

    const allNotifications = useSelector(selectDrawerNotifications)
    const unreadNotificationCount = useSelector(getDrawerUnreadNotificationCount)
    const ticketsRevision = useSelector(getTicketsRevision)

    const classes = useStyles()
    const appCtx = useContext(AppContext)
  
    const allNotificationsRef = useRef(allNotifications)
    const drawerRef = useRef(null)
    const olderLoadSentinelRef = useRef(null)
    const iconRef = useRef(null)
    const [drawerPosition, setDrawerPosition] = useState(null)

    const DRAWER_WIDTH_PX = 540

    const filterNotificationsByTab = useCallback(
      (list) => {
        if (drawerTab === 'unread') {
          return list.filter((n) => !Boolean(n?.acknowledged))
        }
        if (drawerTab === 'read') {
          return list.filter((n) => Boolean(n?.acknowledged))
        }
        return list
      },
      [drawerTab]
    )

    /** Tab-filtered subset of loaded rows — matches what the drawer lists right now. */
    const displayedNotifications = useMemo(() => {
      const filtered = filterNotificationsByTab(allNotifications)
      const { recent, older } = partitionDrawerNotificationsByRecency(filtered)
      return [...recent, ...older.slice(0, olderVisibleCount)]
    }, [allNotifications, olderVisibleCount, filterNotificationsByTab])

    const { recent: recentNotifications, older: olderNotificationsVisible } = useMemo(
      () => partitionDrawerNotificationsByRecency(displayedNotifications),
      [displayedNotifications]
    )

    const filteredOlderPoolLength = useMemo(() => {
      const filtered = filterNotificationsByTab(allNotifications)
      return partitionDrawerNotificationsByRecency(filtered).older.length
    }, [allNotifications, filterNotificationsByTab])

    const hasOlderToLoad = filteredOlderPoolLength > olderVisibleCount

    const groupedRecentNotifications = useMemo(
      () => groupDrawerNotificationsByDay(recentNotifications),
      [recentNotifications]
    )

    const hasRecentNotifications = useMemo(
      () =>
        DRAWER_NOTIFICATION_DAY_SECTIONS.some(
          (section) => (groupedRecentNotifications[section.key]?.length ?? 0) > 0
        ),
      [groupedRecentNotifications]
    )

    const hasDrawerNotifications =
      displayedNotifications.length > 0 || hasOlderToLoad

    const unreadBadgeLabel = formatNotificationBellBadgeCount(unreadNotificationCount)
    const hasAnyUnreadNotifications = unreadNotificationCount > 0

    useEffect(() => {
      allNotificationsRef.current = allNotifications
    }, [allNotifications])

    useEffect(() => {
      if (!props.user) return
      dispatch(fetchDrawerNotifications(props.user))
    }, [dispatch, props.user, ticketsRevision])

    useEffect(() => {
      if (!isNotificationDrawerOpen || !props.user) return
      dispatch(fetchDrawerNotifications(props.user))
    }, [dispatch, isNotificationDrawerOpen, props.user])

    useEffect(() => {
      setOlderVisibleCount(0)
    }, [drawerTab])

    useEffect(() => {
      if (!isNotificationDrawerOpen) return
      if (hasRecentNotifications) return
      if (filteredOlderPoolLength === 0) return
      if (olderVisibleCount > 0) return
      setOlderVisibleCount(Math.min(DRAWER_OLDER_PAGE_SIZE, filteredOlderPoolLength))
    }, [
      isNotificationDrawerOpen,
      hasRecentNotifications,
      filteredOlderPoolLength,
      olderVisibleCount,
    ])
  
    const loadMoreOlderNotifications = useCallback(() => {
      setOlderVisibleCount((prev) => {
        const filtered = filterNotificationsByTab(allNotificationsRef.current)
        const total = partitionDrawerNotificationsByRecency(filtered).older.length
        if (prev >= total) return prev
        return Math.min(prev + DRAWER_OLDER_PAGE_SIZE, total)
      })
    }, [filterNotificationsByTab])

    useEffect(() => {
      if (!isNotificationDrawerOpen || !hasOlderToLoad) return
      const root = drawerRef.current
      const sentinel = olderLoadSentinelRef.current
      if (!root || !sentinel) return

      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            loadMoreOlderNotifications()
          }
        },
        { root, rootMargin: '48px', threshold: 0 }
      )
      observer.observe(sentinel)
      return () => observer.disconnect()
    }, [
      isNotificationDrawerOpen,
      hasOlderToLoad,
      olderVisibleCount,
      filteredOlderPoolLength,
      loadMoreOlderNotifications,
    ])

    const updateDrawerPosition = useCallback(() => {
      const el = iconRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const rightOffset = Math.max(8, window.innerWidth - rect.right)
      const top = rect.bottom + 6
      const maxHeight = Math.min(720, window.innerHeight - top - 12)
      setDrawerPosition({
        top,
        right: rightOffset,
        width: DRAWER_WIDTH_PX,
        maxHeight,
      })
    }, [])

    useLayoutEffect(() => {
      if (!isNotificationDrawerOpen) return
      updateDrawerPosition()
      window.addEventListener('resize', updateDrawerPosition)
      window.addEventListener('scroll', updateDrawerPosition, true)
      return () => {
        window.removeEventListener('resize', updateDrawerPosition)
        window.removeEventListener('scroll', updateDrawerPosition, true)
      }
    }, [isNotificationDrawerOpen, updateDrawerPosition])

    useEffect(() => {
      if (!isNotificationDrawerOpen) return

      const handleClick = (e) => {
        if (
          drawerRef.current &&
          !drawerRef.current.contains(e.target) &&
          !iconRef.current.contains(e.target)
        ) {
          setIsNotificationDrawerOpen(false)
        }
      }
  
      document.addEventListener("mousedown", handleClick)
      return () => document.removeEventListener("mousedown", handleClick)
    }, [isNotificationDrawerOpen])

    const handleNotificationAcknowledgedChange = async (notificationId, acknowledged) => {
      const read = Boolean(acknowledged)
      const notification = allNotificationsRef.current.find(
        (n) => n._id === notificationId
      )
      if (!notification) return

      try {
        await dispatch(
          acknowledgeNotification({ notification, acknowledged: read, user: props.user })
        ).unwrap()
      } catch (error) {
        console.error('Unable to update notification read state', error)
        throw error
      }
    }

    const handleAllNotificationsAcknowledgedChange = async () => {
      if (isBulkAcknowledgedUpdating) return

      const unreadRows = allNotificationsRef.current.filter((n) => !Boolean(n?.acknowledged))
      if (unreadRows.length === 0) return

      setIsBulkAcknowledgedUpdating(true)

      try {
        await dispatch(
          acknowledgeAllNotifications({
            notifications: unreadRows,
            acknowledged: true,
            user: props.user,
          })
        ).unwrap()
      } catch (error) {
        if (props.user) {
          await dispatch(fetchDrawerNotifications(props.user))
        }
        console.error('Unable to update all notification read states', error)
      } finally {
        setIsBulkAcknowledgedUpdating(false)
      }
    }

    const handleOpenAlertFromNotification = async ({ notification, alert }) => {
      setIsNotificationDrawerOpen(false)

      const navigated = await runNotificationAction(notification?.action, {
        notification,
        alert,
        router: appCtx?.router,
      })
      if (!navigated) {
        if (alert && typeof alert === 'object') {
          persistSelectedAlert(alert)
        }
        navigateToKnowledgeGraph(appCtx?.router)
      }

      if (notification?._id != null) {
        void handleNotificationAcknowledgedChange(notification._id, true).catch((error) => {
          console.error('Unable to mark notification read after open', error)
        })
      }
    }

    const drawerInlineStyle =
      drawerPosition != null
        ? {
            top: drawerPosition.top,
            right: drawerPosition.right,
            width: drawerPosition.width,
            maxHeight: drawerPosition.maxHeight,
          }
        : { top: 56, right: 24, width: DRAWER_WIDTH_PX, maxHeight: 720 }

    return (
      <>
        <div className={`HeaderBar__container ${classes.container}`}>
          <div className={classes.logoWrapper}>
            <Logo userGroupId={props?.selectedItems?.selectedUserGroupId} appImageSettings={props?.userConfig?.settings?.appImage} />
            {appTitle &&
                <span className={classes.appTitle}>{appTitle}</span>
            }
          </div>
  
          <div className={classes.toolbar}>
            <button
              ref={iconRef}
              type="button"
              className={classes.notificationIconWrapper}
              onClick={() => {
                setIsNotificationDrawerOpen((open) => {
                  const next = !open
                  if (next) {
                    requestAnimationFrame(() => updateDrawerPosition())
                  }
                  return next
                })
              }}
              aria-label="Open notifications"
              aria-expanded={isNotificationDrawerOpen}
            >
              <img src="/icons/notifications.svg" className={classes.notificationIconImg} alt="" aria-hidden="true" />
              {unreadBadgeLabel ? (
                <span className={classes.notificationBadge}>{unreadBadgeLabel}</span>
              ) : null}
            </button>
            <img className={classes.separator} src={SeparatorIcon} />
            <AccountMenu {...props} />
          </div>
        </div>
  
        {isNotificationDrawerOpen && (
          <div
            ref={drawerRef}
            className={classes.notificationDrawer}
            style={drawerInlineStyle}
          >
            <div className={classes.drawerBody}>
              <div className={classes.drawerHeaderRow}>
                <h2 className={classes.drawerTitle}>Notifications</h2>
                {hasAnyUnreadNotifications ? (
                  <button
                    type="button"
                    className={classes.drawerHeaderActionButton}
                    onClick={handleAllNotificationsAcknowledgedChange}
                    disabled={isBulkAcknowledgedUpdating}
                  >
                    Mark all as read
                  </button>
                ) : null}
              </div>

              <div className={classes.drawerTabsRow} role="tablist" aria-label="Notification filters">
                <button
                  type="button"
                  role="tab"
                  aria-selected={drawerTab === 'all'}
                  className={`${classes.drawerTab} ${drawerTab === 'all' ? classes.drawerTabActive : ''}`}
                  onClick={() => setDrawerTab('all')}
                >
                  All
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={drawerTab === 'unread'}
                  className={`${classes.drawerTab} ${drawerTab === 'unread' ? classes.drawerTabActive : ''}`}
                  onClick={() => setDrawerTab('unread')}
                >
                  Unread
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={drawerTab === 'read'}
                  className={`${classes.drawerTab} ${drawerTab === 'read' ? classes.drawerTabActive : ''}`}
                  onClick={() => setDrawerTab('read')}
                >
                  Read
                </button>
              </div>

              {!hasDrawerNotifications ? (
                <div className={classes.drawerTabEmptyMessage}>
                  <EmptyStateCard
                    title={
                      drawerTab === 'unread'
                        ? 'No unread notifications'
                        : drawerTab === 'read'
                          ? 'No read notifications'
                          : 'No New Notifications'
                    }
                    lines={
                      drawerTab === 'unread'
                        ? ["You're all caught up", 'Switch to All to see every assignment notification.']
                        : drawerTab === 'read'
                          ? [
                              'Notifications you mark as read appear here.',
                              'Switch to Unread or All to see other assignments.',
                            ]
                          : [
                              "You're all caught up",
                              'Recent ticket assignments appear here; scroll down to load older ones.',
                            ]
                    }
                    iconClassName="fas fa-check-circle"
                    iconSx={{ color: '#1A8817' }}
                  />
                </div>
              ) : (
                <>
                  {DRAWER_NOTIFICATION_DAY_SECTIONS.map((section) => {
                    const sectionItems = groupedRecentNotifications[section.key] ?? []
                    if (sectionItems.length === 0) return null
                    return (
                      <React.Fragment key={section.key}>
                        <p className={classes.drawerSectionHeading}>{section.label}</p>
                        {sectionItems.map((n) => (
                          <NotificationCard
                            key={n._id || n.id}
                            notification={n}
                            viewerUser={props.user}
                            onAcknowledgedChange={handleNotificationAcknowledgedChange}
                            onOpenAlert={handleOpenAlertFromNotification}
                          />
                        ))}
                      </React.Fragment>
                    )
                  })}
                  {olderNotificationsVisible.length > 0 ? (
                    <>
                      <p className={classes.drawerSectionHeading}>{DRAWER_OLDER_SECTION.label}</p>
                      {olderNotificationsVisible.map((n) => (
                        <NotificationCard
                          key={n._id || n.id}
                          notification={n}
                          viewerUser={props.user}
                          onAcknowledgedChange={handleNotificationAcknowledgedChange}
                          onOpenAlert={handleOpenAlertFromNotification}
                        />
                      ))}
                    </>
                  ) : null}
                  {hasOlderToLoad ? (
                    <>
                      <div
                        ref={olderLoadSentinelRef}
                        className={classes.drawerLoadMoreSentinel}
                        aria-hidden="true"
                      />
                      <p className={classes.drawerLoadMoreHint}>Scroll for older notifications</p>
                    </>
                  ) : null}
                </>
              )}
            </div>
          </div>
        )}
      </>
    )
  }

const HeaderBar = (props) => {
    const notificationsEnabled = props.userConfig?.settings?.notificationIcon

    if (!notificationsEnabled) {
        return <HeaderBarWithoutNotifications {...props} />
    }

    return <HeaderBarWithNotifications {...props} />
}

export default HeaderBar
