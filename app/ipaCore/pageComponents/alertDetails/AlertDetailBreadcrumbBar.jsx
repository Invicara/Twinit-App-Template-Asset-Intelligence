import React, { useCallback, useContext, useEffect, useState } from 'react'
import { AppContext } from '@invicara/ipa-core/modules/IpaUtils'
import {
  buildingSiteKeyFromTargetRef,
  navigateToAllAlerts,
  readSelectedAlert,
  SELECTED_ALERT_CHANGED_EVENT,
} from '../../../services/selectedAlertNavigation'

/**
 * Hitachi Fleet PoC `PortfolioOverview` secondary header pattern: fixed-height band, horizontal row, #333.
 * No hover “grow” / underline — static presentation only.
 */
const secondaryHeaderClass = 'aia-secondary-breadcrumb-bar'

const secondaryHeaderStyle = {
  backgroundColor: '#333',
  minHeight: 40,
  height: 40,
  width: '100%',
  minWidth: '100%',
  maxWidth: 'none',
  boxSizing: 'border-box',
  padding: '0 14px',
  display: 'flex',
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'flex-start',
  flexShrink: 0,
  position: 'relative',
  zIndex: 10,
}

/** No overflow:auto — horizontal scrollbar on hover looked like the bar was “extending”. */
const breadcrumbsRowStyle = {
  display: 'flex',
  flexDirection: 'row',
  flexWrap: 'nowrap',
  alignItems: 'center',
  justifyContent: 'flex-start',
  width: '100%',
  minWidth: 0,
  height: 40,
  overflow: 'hidden',
  fontSize: 13,
  color: '#fff',
}

const sepStyle = {
  color: '#fff',
  userSelect: 'none',
  margin: '0 10px',
  flexShrink: 0,
}

const crumbStyle = {
  color: '#fff',
  whiteSpace: 'nowrap',
  fontWeight: 500,
  flexShrink: 0,
}

const crumbActiveStyle = {
  ...crumbStyle,
  fontWeight: 700,
  flex: '1 1 auto',
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
}

function HomeIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <polyline points="9 22 9 12 15 12 15 22" />
    </svg>
  )
}

function Separator() {
  return <span style={sepStyle}>/</span>
}

/** Platform rows use `_id`; some payloads use `id`. */
function alertRowKey(alert) {
  if (!alert || typeof alert !== 'object') return ''
  if (alert._id != null && String(alert._id).trim()) return String(alert._id).trim()
  if (alert.id != null && String(alert.id).trim()) return String(alert.id).trim()
  return ''
}

export default function AlertDetailBreadcrumbBar() {
  const appCtx = useContext(AppContext)
  const [selected, setSelected] = useState(() => readSelectedAlert())

  const refresh = useCallback(() => setSelected(readSelectedAlert()), [])

  useEffect(() => {
    window.addEventListener('hashchange', refresh)
    window.addEventListener('storage', refresh)
    window.addEventListener(SELECTED_ALERT_CHANGED_EVENT, refresh)
    return () => {
      window.removeEventListener('hashchange', refresh)
      window.removeEventListener('storage', refresh)
      window.removeEventListener(SELECTED_ALERT_CHANGED_EVENT, refresh)
    }
  }, [refresh])

  const buildingOrLocation = (() => {
    if (selected == null || typeof selected !== 'object') return '—'
    const fromRef = buildingSiteKeyFromTargetRef(selected)
    if (fromRef) return fromRef
    const b = selected.building != null ? String(selected.building).trim() : ''
    if (b) return b
    const loc = selected.location != null ? String(selected.location).trim() : ''
    if (loc) return loc
    return '—'
  })()

  const alertKey = alertRowKey(selected)

  const goHome = () => {
    window.location.hash = '#/'
  }

  const goAllAlerts = () => {
    navigateToAllAlerts(appCtx?.router)
  }

  const homeButtonStyle = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
    margin: 0,
    marginRight: 0,
    border: 'none',
    background: 'transparent',
    color: '#fff',
    cursor: 'pointer',
    lineHeight: 0,
    flexShrink: 0,
  }

  const buildingCrumbStyle = {
    ...crumbStyle,
    border: 'none',
    background: 'transparent',
    padding: 0,
    font: 'inherit',
    cursor: buildingOrLocation && buildingOrLocation !== '—' ? 'pointer' : 'default',
  }

  return (
    <header
      className={secondaryHeaderClass}
      style={secondaryHeaderStyle}
      role="navigation"
      aria-label="Breadcrumb"
    >
      <nav className="aia-secondary-breadcrumb-nav" style={breadcrumbsRowStyle} aria-label="Breadcrumb trail">
        <button type="button" onClick={goHome} aria-label="Home" style={homeButtonStyle}>
          <HomeIcon />
        </button>
        <Separator />
        <span style={crumbStyle}>Asset Twin</span>
        <Separator />
        <span style={crumbStyle}>Navigator</span>
        <Separator />
        {buildingOrLocation && buildingOrLocation !== '—' ? (
          <button type="button" onClick={goAllAlerts} style={buildingCrumbStyle} title="All Alerts">
            {buildingOrLocation}
          </button>
        ) : (
          <span style={crumbStyle}>—</span>
        )}
        <Separator />
        <span style={crumbActiveStyle} title={alertKey || undefined}>
          {alertKey || 'Select an alert'}
        </span>
      </nav>
    </header>
  )
}
