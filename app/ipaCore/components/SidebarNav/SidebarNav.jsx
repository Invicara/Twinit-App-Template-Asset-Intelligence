import React, { useState, useEffect, useRef, useCallback } from "react"
import { makeStyles } from "@material-ui/core"
import classNames from "classnames"

import { palette } from "../../../styles/defaultTheme"
import BurgerIcon from "../../../assets/icons/Burger"
import XmarkIcon from "../../../assets/icons/XMark"
import { groupNameToIconMap } from "./SidebarNav.utils"

const NAV_TRANSITION_MS = 220
const NAV_EASE = 'cubic-bezier(0.4, 0, 0.2, 1)'
const HOVER_CLOSE_DELAY_MS = 100

const useStyles = makeStyles((theme) => {
    const railWidth = theme.spacing(6)
    const expandedWidth = theme.spacing(32)
    const labelFade = `${NAV_TRANSITION_MS * 0.55}ms ${NAV_EASE}`

    return {
        expanded: {},
        sideBarContainer: {
            display: 'flex',
            flexDirection: 'column',
            position: 'absolute',
            top: `-${theme.spacing(7)}px`,
            zIndex: 11,
            width: railWidth,
            height: '100vh',
            background: 'var(--nav-bkg-color)',
            '& button': {
                background: 'none'
            }
        },
        toggle: {
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            minHeight: theme.spacing(7),
            height: theme.spacing(7),
            border: 0
        },
        menu: {
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            overflow: 'hidden',
            width: railWidth,
            height: '100vh',
            background: 'var(--nav-bkg-color)',
            marginTop: -1,
            transition: `width ${NAV_TRANSITION_MS}ms ${NAV_EASE}`,
            contain: 'layout style',
            '& $navLabelText': {
                flex: '0 0 auto',
                maxWidth: 0,
                opacity: 0,
                paddingLeft: 0,
                transition: `opacity ${labelFade}`,
            },
            '& $chevronExpandable': {
                marginLeft: 0,
                marginRight: 0,
                width: 0,
                maxWidth: 0,
                opacity: 0,
                transition: `opacity ${labelFade}, max-width ${NAV_TRANSITION_MS}ms ${NAV_EASE}, width ${NAV_TRANSITION_MS}ms ${NAV_EASE}, margin ${NAV_TRANSITION_MS}ms ${NAV_EASE}`,
            },
            '&$expanded': {
                width: expandedWidth,
                overflowY: 'auto',
                overflowX: 'hidden',
                '& $navLabelText': {
                    flex: 1,
                    maxWidth: '100%',
                    opacity: 1,
                    paddingLeft: theme.spacing(2.5),
                    transitionDelay: '70ms',
                },
                '& $chevronExpandable': {
                    marginLeft: 'auto',
                    marginRight: theme.spacing(1),
                    width: 24,
                    maxWidth: 24,
                    opacity: 1,
                    transitionDelay: '70ms',
                },
            },
        },
        innerMenu: {
            width: expandedWidth,
            minWidth: expandedWidth,
            boxSizing: 'border-box',
            flexShrink: 0,
        },
        iconSlot: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            width: railWidth,
            minWidth: railWidth,
            height: railWidth,
            minHeight: railWidth,
            '& img, & svg': {
                display: 'block',
                width: 24,
                height: 24,
                flexShrink: 0,
            },
            '& i.fas': {
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 24,
                height: 24,
                fontSize: 16,
                lineHeight: 1,
                flexShrink: 0,
            },
        },
        navRow: {
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'flex-start',
            minHeight: railWidth,
            width: '100%',
            minWidth: 0,
            boxSizing: 'border-box',
        },
        navLabelText: {
            minWidth: 0,
            overflow: 'hidden',
            whiteSpace: 'nowrap',
            textAlign: 'left',
        },
        chevronExpandable: {
            fontSize: 12,
            height: 24,
            overflow: 'hidden',
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transform: 'none',
            color: 'var(--nav-icon-color)',
        },
        group: {
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'stretch',
            '&:hover': {
                color: palette.neutral['50'],
                textDecoration: 'none',
                backgroundColor: 'var(--nav-hover-color)',
            }
        },
        navSingleItem: {
            textDecoration: 'none',
            fontSize: 14,
            fontWeight: 400,
            color: palette.neutral['50'],
            overflow: 'hidden',
            '&:hover': {
                color: palette.neutral['50'],
                textDecoration: 'none',
                backgroundColor: 'var(--nav-hover-color)',
            },
        },
        sublinkRow: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-start',
            width: '100%',
            minHeight: railWidth,
            marginLeft: 0,
            boxSizing: 'border-box',
            paddingLeft: theme.spacing(8.5),
        },
        linkSublink: {
            display: 'flex',
            alignItems: 'center',
            width: '100%',
            minHeight: railWidth,
            marginLeft: 0,
            fontSize: 13,
            fontWeight: 400,
            color: palette.neutral['50'],
            textAlign: 'left',
            '&:hover': {
                color: palette.neutral['50']
            },
        },
        groupDropdown: {
            position: 'relative',
            width: '100%'
        },
        dropdownLabel: {
            display: 'flex',
            alignItems: 'center',
            width: '100%',
            minHeight: railWidth,
            cursor: 'pointer',
            fontSize: 14,
            fontWeight: 500,
            color: palette.neutral['50'],
            userSelect: 'none',
            boxSizing: 'border-box',
        },
        chevronOpen: {
            transform: 'rotate(180deg)',
        },
        dropdownMenu: {
            display: 'flex',
            flexDirection: 'column',
            width: '100%',
            paddingBottom: theme.spacing(0.5)
        },
    }
})

function itemQs(groupConfig, item) {
    const itemConfig = groupConfig?.pages?.find((page) => page.handler === item.name)
    return itemConfig?.qs ? '?' + itemConfig.qs : ''
}

function MultiPageGroupNav({ group, groupConfig, hash, classes, expanded }) {
    const [isOpen, setIsOpen] = useState(false)
    const wrapRef = useRef(null)

    const hashPath = hash.split('?')[0]
    const hasActiveChild = group.items.some((item) => {
        const qs = itemQs(groupConfig, item)
        const href = `#${item.path}${qs}`
        return hash === href || (!qs && hashPath === `#${item.path}`)
    })

    useEffect(() => {
        setIsOpen(hasActiveChild)
    }, [hash, hasActiveChild])

    useEffect(() => {
        const closeIfOutside = (event) => {
            if (wrapRef.current && !wrapRef.current.contains(event.target)) {
                setIsOpen(false)
            }
        }
        document.addEventListener('mousedown', closeIfOutside)
        return () => document.removeEventListener('mousedown', closeIfOutside)
    }, [])

    const toggle = () => setIsOpen((o) => !o)

    return (
        <div ref={wrapRef} className={classes.groupDropdown}>
            <div className={classes.dropdownLabel} onClick={toggle} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && toggle()}>
                <div className={classes.navRow}>
                    <div className={classes.iconSlot}>{groupNameToIconMap[group.groupName]}</div>
                    <span className={classes.navLabelText}>{group.groupName}</span>
                    <i className={classNames('fas fa-chevron-down', classes.chevronExpandable, isOpen && classes.chevronOpen)} aria-hidden />
                </div>
            </div>
            {isOpen && expanded && (
                <div className={classes.dropdownMenu}>
                    {group.items.map((item) => {
                        const qs = itemQs(groupConfig, item)
                        return (
                            <div key={item.name || item.path} className={classes.sublinkRow}>
                                <a
                                    className={classNames(classes.linkSublink, hash === `#${item.path}${qs}` && 'selected')}
                                    href={`#${item.path}${qs}`}
                                >
                                    {item.title}
                                </a>
                            </div>
                        )
                    })}
                </div>
            )}
        </div>
    )
}

const SidebarNav = ({ router, userConfig }) => {
    const [menuStayOpen, setMenuStayOpen] = useState(false)
    const [menuOpen, setMenuOpen] = useState(false)
    const [hash, setHash] = useState(() => (typeof window !== 'undefined' ? window.location.hash : ''))
    const closeTimerRef = useRef(null)

    const expanded = menuOpen || menuStayOpen
    const classes = useStyles()

    useEffect(() => {
        const onHashChange = () => setHash(window.location.hash)
        window.addEventListener('hashchange', onHashChange)
        return () => window.removeEventListener('hashchange', onHashChange)
    }, [])

    useEffect(() => () => {
        if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
    }, [])

    const openMenu = useCallback(() => {
        if (menuStayOpen) return
        if (closeTimerRef.current) {
            clearTimeout(closeTimerRef.current)
            closeTimerRef.current = null
        }
        setMenuOpen(true)
    }, [menuStayOpen])

    const closeMenu = useCallback(() => {
        if (menuStayOpen) return
        if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
        closeTimerRef.current = setTimeout(() => {
            closeTimerRef.current = null
            setMenuOpen(false)
        }, HOVER_CLOSE_DELAY_MS)
    }, [menuStayOpen])

    return (
        <div className={classes.sideBarContainer}>
            <button type="button" className={classes.toggle} onClick={() => setMenuStayOpen((prev) => !prev)}>
                {menuStayOpen ? <XmarkIcon color="var(--nav-icon-color)" /> : <BurgerIcon color="var(--nav-icon-color)" />}
            </button>
            <div
                className={classNames(classes.menu, expanded && classes.expanded)}
                onMouseEnter={openMenu}
                onMouseLeave={closeMenu}
                onFocusCapture={openMenu}
                onBlurCapture={(e) => {
                    if (menuStayOpen) return
                    if (e.currentTarget.contains(e.relatedTarget)) return
                    closeMenu()
                }}
            >
                <div className={classes.innerMenu}>
                    {router?.pageGroups?.length > 0 && router.pageGroups.filter(group => !userConfig?.groupedPages?.[group.groupName]?.disabled).map((group) => {
                        const groupConfig = userConfig?.groupedPages?.[group.groupName]
                        const pagesLen = groupConfig?.pages?.length ?? 0
                        const isMulti = pagesLen > 1 || group.items.length > 1
                        const hashPath = hash.split('?')[0]
                        const isGroupSelected = group.items.some(item => `#${item.path}` === hashPath)

                        return (
                        <div key={group.groupName} className={classNames(classes.group, isGroupSelected && 'selected')}>
                            {group.items.length > 0 && (isMulti ? (
                                <MultiPageGroupNav
                                    group={group}
                                    groupConfig={groupConfig}
                                    hash={hash}
                                    classes={classes}
                                    expanded={expanded}
                                />
                            ) : group.items.map((item) => {
                                const qs = itemQs(groupConfig, item)
                                return (
                                    <a
                                        key={item.name || item.path}
                                        className={classNames(classes.navRow, classes.navSingleItem, hash === `#${item.path}${qs}` && 'selected')}
                                        href={`#${item.path}${qs}`}
                                    >
                                        <div className={classes.iconSlot}>
                                            {groupNameToIconMap[group.groupName]}
                                        </div>
                                        <span className={classes.navLabelText}>{item.title}</span>
                                    </a>
                                )
                            }))}
                        </div>
                    )})}
                </div>
            </div>
        </div>
    )
}

export default SidebarNav
