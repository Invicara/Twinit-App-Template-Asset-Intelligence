import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { Box, Button, Typography, Paper, CircularProgress, Tooltip } from '@mui/material'
import { IconButton, Menu, MenuItem } from '@material-ui/core'
import MoreVertIcon from '@material-ui/icons/MoreVert'
import AutoGraphIcon from '@mui/icons-material/AutoGraph'
import GridLayout, { useContainerWidth } from 'react-grid-layout'
import 'react-grid-layout/css/styles.css'
import 'react-resizable/css/styles.css'

import DashboardPanel from "./DashboardPanel"
import AiaDialog from "../../components/AiaDialog"
import WidgetChartRenderer from "../../components/WidgetChartRenderer"
import { getUserDashboards, updateDashboard } from './dashboardService'
import { getWidgets, refreshWidget } from './widgetService'
import { IafProj } from '@dtplatform/platform-api'
import {
    BMS_ASSETS_USER_TYPE,
    LIVE_EQUIP_USER_TYPE,
    loadNamedUserCollectionRelated,
    normalizeCtxNamespaces,
} from './bmsEquipmentData'
import { isPredictable } from './widgetChartService'
import _ from "lodash";


const LAYOUT_SAVE_DEBOUNCE_MS = 1000

const DEFAULT_GRID = { cols: 12, rowHeight: 80, margin: [16, 16] }

function getDefaultLayout(widgets) {
    return widgets.map((widget, i) => ({
        i: widget._id || `widget-${i}`,
        x: (i % 2) * 6,
        y: Math.floor(i / 2) * 3,
        w: 6,
        h: 4,
        minW: 2,
        minH: 2,
    }))
}

function getEffectiveLayout(widgets, layout) {
    if (widgets.length > 0 && layout.length === widgets.length) return layout
    return getDefaultLayout(widgets)
}

/** Merge saved layout with current widgets: use saved position/size when item id matches, else default. */
function mergeSavedLayout(widgets, savedLayout) {
    if (!_.isArray(savedLayout) || savedLayout.length === 0) return getDefaultLayout(widgets)
    const savedById = Object.fromEntries((savedLayout || []).map((item) => [item.i, item]))
    return widgets.map((widget, i) => {
        const id = widget._id || `widget-${i}`
        const saved = savedById[id]
        if (saved) {
            const minW = saved.minW === 6 ? 2 : (saved.minW ?? 2)
            return {
                i: id,
                x: saved.x ?? (i % 2) * 6,
                y: saved.y ?? Math.floor(i / 2) * 4,
                w: saved.w ?? 6,
                h: saved.h ?? 4,
                minW,
                minH: saved.minH ?? 2,
            }
        }
        return {
            i: id,
            x: (i % 2) * 6,
            y: Math.floor(i / 2) * 4,
            w: 6,
            h: 4,
            minW: 2,
            minH: 2,
        }
    })
}

const styles = {
    container: { 
        display: 'flex',
        flexDirection: { xs: 'column', md: 'row' },
        minHeight: '100vh',
        width: '100%',
    },
    sidePanel: {
        width: { xs: '100%', sm: '100%', md: '280px', lg: '320px' },
        minWidth: { md: '250px' },
        display: 'flex',
        flexDirection: 'column',
        borderRight: { xs: 'none', md: '1px solid #DCDCDC' },
        borderBottom: { xs: '1px solid #DCDCDC', md: 'none' },
        paddingLeft: 6,
        marginTop: 0,
        overflow: 'auto',
        backgroundColor: '#FFF',
        flexShrink: 0,
        alignSelf: { md: 'stretch' },
        minHeight: { md: '100%' },
        maxHeight: { xs: '40vh', md: 'none' },
    },
    mainContent: { 
        flex: 1, 
        display: 'flex', 
        flexDirection: 'column',
        overflow: 'hidden',
        backgroundColor: '#F9F9F9',
        minHeight: { md: '100%' },
    },
    headerRow: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: { xs: 2, sm: 3 },
        marginTop: '24px',
        flexWrap: 'wrap',
        gap: 2,
    },
    headerTitle: { 
        color: '#1D1D1D', 
        fontSize: { xs: '18px', sm: '20px', md: '24px' },
        fontWeight: 600,
        margin: 0
    },
    primaryActionButton: {
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        border: 'none',
        borderRadius: 1,
        cursor: 'pointer',
        textTransform: 'none',
        fontWeight: 500,
        fontFamily: 'inherit',
        lineHeight: 1.75,
        padding: { xs: '6px 12px', sm: '8px 16px' },
        fontSize: { xs: '13px', sm: '14px' },
        backgroundColor: '#DF158C',
        color: '#fff',
        '&:hover': { backgroundColor: '#c41279' },
    },
    emptyStateContainer: {
        position: 'fixed',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        zIndex: 1,
        textAlign: 'center',
        padding: { xs: 2, sm: 0 },
        width: { xs: 'calc(100% - 32px)', sm: 'auto' }
    },
    widgetEmptyStateContainer: {
        flex: 1,
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        textAlign: 'center',
        padding: { xs: 2, sm: 0 },
        minHeight: '100vh'
    },
    emptyStateCard: {
        padding: { xs: 4, sm: 6 },
        maxWidth: '400px',
        width: '100%'
    },
    emptyStateTitle: { 
        color: '#5D5D5D', 
        fontSize: { xs: '16px', sm: '18px' },
        fontWeight: 700,
        marginBottom: 1
    },
    emptyStateText: { 
        color: '#5D5D5D', 
        fontWeight: 400,
        fontSize: { xs: '13px', sm: '14px' },
        marginBottom: 3
    },
    gridLayoutOuter: {
        flex: 1,
        minHeight: 0,
        minWidth: 0,
        width: '100%',
        alignSelf: 'stretch',
        // overflow: 'auto',
        overflow: 'hidden',
        padding: 2,
        display: 'flex',
        flexDirection: 'column',
        boxSizing: 'border-box'
    },
    gridLayoutMeasureTarget: {
        flex: 1,
        minHeight: 0,
        minWidth: 0,
        width: '100%',
        position: 'relative'
    },
    widgetCard: {
        position: 'relative',
        height: '100%',
        overflow: 'hidden',
        padding: 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        userSelect: 'text',
        '& .svg-widget-container': {
            width: '100%',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
        },
        '& .svg-widget-container svg': {
            maxWidth: '100%',
            maxHeight: '100%',
            objectFit: 'contain'
        }
    },
    widgetDragHandle: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: 28,
        cursor: 'grab',
        display: 'flex',
        justifyContent: 'flex-end',
        alignItems: 'center',
        gap: '2px',
        paddingRight: 4,
        zIndex: 2,
        '&:active': { cursor: 'grabbing' }
    },
    kebabButton: {
        padding: 4,
        color: '#999999'
    },
    widgetsLoadingOverlay: {
        flex: 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: 200
    }
}

const DRAG_HANDLE_HEIGHT = 28
const WIDGET_VERTICAL_PADDING = 8

// Parses timestamps that may arrive as epoch-ms (ItemService `_metadata`),
// numeric strings, or ISO strings (user-written `createdAt` / `refreshMetadata`).
// Returns a Date or null so callers can cleanly skip absent values.
const pickTime = (raw) => {
    if (raw == null || raw === '') return null
    if (raw instanceof Date) return isNaN(raw.getTime()) ? null : raw
    if (typeof raw === 'number') {
        const d = new Date(raw)
        return isNaN(d.getTime()) ? null : d
    }
    if (typeof raw === 'string') {
        if (/^\d+$/.test(raw)) {
            const d = new Date(parseInt(raw, 10))
            return isNaN(d.getTime()) ? null : d
        }
        const d = new Date(raw)
        return isNaN(d.getTime()) ? null : d
    }
    return null
}

const resolveWidgetTimes = (widget) => {
    const createdAt = pickTime(widget?._metadata?._createdAt) || pickTime(widget?.createdAt)
    const updatedAt = pickTime(widget?._metadata?._modifiedAt)
        || pickTime(widget?.refreshMetadata?.lastRefreshTime)
        || createdAt
    return { createdAt, updatedAt }
}

const MIN_CHART_HEIGHT = 160

const WidgetRenderer = ({ widget }) => {
    const containerRef = useRef(null)
    const [chartHeight, setChartHeight] = useState(MIN_CHART_HEIGHT)

    useEffect(() => {
        const el = containerRef.current
        if (!el) return
        const observer = new ResizeObserver(([entry]) => {
            const available = Math.floor(entry.contentRect.height) - DRAG_HANDLE_HEIGHT - WIDGET_VERTICAL_PADDING
            // First paint can yield 0 before the GridLayout sizing pass lands;
            // a sensible minimum keeps the chart visible instead of blanking
            // out (regression: saved widgets appeared empty until manual resize).
            setChartHeight(available > 0 ? available : MIN_CHART_HEIGHT)
        })
        observer.observe(el)
        return () => observer.disconnect()
    }, [])

    if (widget.chartData) {
        return (
            <Box ref={containerRef} sx={{ width: '100%', height: '100%' }}>
                <WidgetChartRenderer chartData={widget.chartData} height={chartHeight} />
            </Box>
        )
    }
    if (widget.svgData) {
        return (
            <div
                className="svg-widget-container"
                dangerouslySetInnerHTML={{ __html: widget.svgData }}
            />
        )
    }
    return null
}

const PrimaryActionButton = ({ children, onClick }) => (
    <Box
        component="button"
        type="button"
        onClick={onClick}
        sx={styles.primaryActionButton}
    >
        {children}
    </Box>
)

/** Shared empty-state layout for dashboard and widget zero states. */
const EmptyStateSection = ({ outerSx, title, description, action, adornment })  =>{
    return (
        <Box sx={outerSx}>
            <Box sx={styles.emptyStateCard}>
                {adornment}
                <Typography variant="h6" sx={styles.emptyStateTitle}>
                    {title}
                </Typography>
                <Typography sx={styles.emptyStateText}>{description}</Typography>
                {action}
            </Box>
        </Box>
    )
}

const AiaDashboardView = () => {
    const [dialogState, setDialogState] = useState({ open: false, dialogType: '', data: null })
    const [dashboards, setDashboards] = useState([])
    const [selectedDashboard, setSelectedDashboard] = useState(null)
    const [widgets, setWidgets] = useState([])
    const [widgetsLoading, setWidgetsLoading] = useState(false)
    const [layout, setLayout] = useState([])
    const [menuAnchor, setMenuAnchor] = useState(null)
    const [menuWidget, setMenuWidget] = useState(null)
    const [refreshingWidgetId, setRefreshingWidgetId] = useState(null)

    const selectedDashboardRef = useRef(null)
    const saveLayoutTimeoutRef = useRef(null)
    /** Bumps when a new widget load starts; stale async completions ignore apply + loading flag. */
    const widgetLoadGenerationRef = useRef(0)
    /** Latest live BMS equipment (`bms_equip_coll`) and assets (`bms_assets`); widgets can read via refs without extra renders. */
    const bmsEquipCollRef = useRef(null)
    const bmsAssetsCollRef = useRef(null)

    const { width, mounted, containerRef, measureWidth } = useContainerWidth({
        initialWidth: 1280,
        measureBeforeMount: false
    })

    // Re-measure when dashboard/widgets change or window resizes so GridLayout width matches the main pane (fixes drag bounds / ghost clipping).
    useEffect(() => {
        measureWidth()
    }, [measureWidth, selectedDashboard?.[0]?._id, widgets.length])

    useEffect(() => {
        const onResize = () => measureWidth()
        window.addEventListener('resize', onResize)
        return () => window.removeEventListener('resize', onResize)
    }, [measureWidth])
    
    // Keep ref in sync during render so debounced layout saves see the current selection.
    selectedDashboardRef.current = selectedDashboard?.[0]?._id

    const loadDashboards = async () => {
        try {
            const result = await getUserDashboards()
            const dashboardList = result || []
            setDashboards(dashboardList)
            
            // Get the currently selected dashboard ID from the ref (always current)
            const currentSelectedId = selectedDashboardRef.current
            
            // Find the currently selected dashboard in the fresh list
            const updatedSelectedDashboard = dashboardList.find(d => d._id === currentSelectedId)
            
            if (updatedSelectedDashboard) {
                setSelectedDashboard([updatedSelectedDashboard])
            } else if (dashboardList.length > 0) {
                setSelectedDashboard([dashboardList[0]])
            } else {
                setSelectedDashboard(null)
            }
        } catch (error) {
            console.error('Error loading dashboards:', error)
            setDashboards([])
            setSelectedDashboard(null)
        }
    }

    useEffect(() => {
        loadDashboards()
    }, [])

    useEffect(() => {
        let cancelled = false
        ;(async () => {
            try {
                const project = await IafProj.getCurrent()
                if (cancelled) return
                if (!project?._namespaces?.length) {
                    bmsEquipCollRef.current = null
                    bmsAssetsCollRef.current = null
                    return
                }
                const ctx = normalizeCtxNamespaces(project)
                const pageSize = 200
                const [equipSummary, assetsSummary] = await Promise.all([
                    loadNamedUserCollectionRelated(ctx, LIVE_EQUIP_USER_TYPE, pageSize),
                    loadNamedUserCollectionRelated(ctx, BMS_ASSETS_USER_TYPE, pageSize),
                ])
                if (cancelled) return
                bmsEquipCollRef.current = equipSummary
                bmsAssetsCollRef.current = assetsSummary
                console.log(
                    '[AiaDashboard] bms_equip_coll:',
                    equipSummary.related ?? equipSummary.collRes,
                    'items:',
                    equipSummary.total
                )
                console.log(
                    '[AiaDashboard] bms_assets:',
                    assetsSummary.related ?? assetsSummary.collRes,
                    'items:',
                    assetsSummary.total
                )
            } catch (err) {
                console.warn('[AiaDashboard] BMS equip/assets load failed:', err)
                if (!cancelled) {
                    bmsEquipCollRef.current = null
                    bmsAssetsCollRef.current = null
                }
            }
        })()
        return () => {
            cancelled = true
        }
    }, [])

    const applyWidgetsAndLayout = useCallback((loadedWidgets, dashboard) => {
        const savedLayout = dashboard?.layout
        const nextLayout =
            _.isArray(savedLayout) && savedLayout.length > 0
                ? mergeSavedLayout(loadedWidgets, savedLayout)
                : getDefaultLayout(loadedWidgets)
        setWidgets(loadedWidgets)
        setLayout(nextLayout)
    }, [])

    /**
     * Loads widgets for a dashboard. `clearBeforeFetch` clears grid state before fetch (dashboard switch);
     * refresh keeps existing widgets visible until the new list arrives.
     */
    const fetchWidgetsForDashboard = useCallback(
        async (dashboard, { clearBeforeFetch } = {}) => {
            const dashboardId = dashboard?._id
            if (!dashboardId) return

            const generation = ++widgetLoadGenerationRef.current
            setWidgetsLoading(true)
            if (clearBeforeFetch) {
                setWidgets([])
                setLayout([])
            }
            try {
                const loadedWidgets = await getWidgets(dashboardId)
                if (generation !== widgetLoadGenerationRef.current) return
                applyWidgetsAndLayout(loadedWidgets, dashboard)
            } catch (err) {
                if (generation !== widgetLoadGenerationRef.current) return
                console.error('Error loading widgets:', err)
                if (clearBeforeFetch) {
                    setWidgets([])
                    setLayout([])
                }
            } finally {
                if (generation === widgetLoadGenerationRef.current) {
                    setWidgetsLoading(false)
                }
            }
        },
        [applyWidgetsAndLayout]
    )

    const refreshWidgets = useCallback(() => {
        const dashboard = selectedDashboard?.[0]
        if (!dashboard?._id) return
        fetchWidgetsForDashboard(dashboard, { clearBeforeFetch: false })
    }, [selectedDashboard, fetchWidgetsForDashboard])

    useEffect(() => {
        const dashboard = selectedDashboard?.[0]
        const dashboardId = dashboard?._id
        if (!dashboardId) {
            widgetLoadGenerationRef.current += 1
            setWidgets([])
            setLayout([])
            setWidgetsLoading(false)
            return
        }
        fetchWidgetsForDashboard(dashboard, { clearBeforeFetch: true })
    }, [selectedDashboard?.[0]?._id, fetchWidgetsForDashboard])

    const showWidgetAreaSpinner = widgetsLoading && widgets.length === 0

    const refreshIntervalRef = useRef(null)

    useEffect(() => {
        if (refreshIntervalRef.current) {
            clearInterval(refreshIntervalRef.current)
            refreshIntervalRef.current = null
        }

        if (widgets.length === 0) return

        const widgetsWithInterval = widgets.filter(
            (w) => w.refreshMetadata?.refreshInterval && w.refreshMetadata.refreshInterval > 0
        )
        if (widgetsWithInterval.length === 0) return

        const minInterval = Math.min(...widgetsWithInterval.map((w) => w.refreshMetadata.refreshInterval))
        const intervalMs = minInterval * 60 * 1000

        refreshIntervalRef.current = setInterval(async () => {
            for (const widget of widgetsWithInterval) {
                try {
                    await refreshWidget(widget)
                } catch (err) {
                    console.error('Widget refresh failed:', widget._id, err)
                }
            }
            refreshWidgets()
        }, intervalMs)

        return () => {
            if (refreshIntervalRef.current) {
                clearInterval(refreshIntervalRef.current)
                refreshIntervalRef.current = null
            }
        }
    }, [widgets, refreshWidgets])

    const effectiveLayout = useMemo(
        () => getEffectiveLayout(widgets, layout),
        [widgets, layout]
    )

    // Must always sync layout from the grid.
    const handleLayoutChange = (newLayout) => {
        setLayout(newLayout)
    }

    const handleDragStop = (newLayout) => {
        setLayout(newLayout)
        saveLayoutToDashboard(newLayout)
    }

    const handleResizeStop = (newLayout) => {
        setLayout(newLayout)
        saveLayoutToDashboard(newLayout)
    }

    const saveLayoutToDashboard = (layoutToSave) => {
        const dashboard = selectedDashboard?.[0]
        if (!dashboard?._id) return

        if (saveLayoutTimeoutRef.current) clearTimeout(saveLayoutTimeoutRef.current)
        saveLayoutTimeoutRef.current = setTimeout(() => {
            saveLayoutTimeoutRef.current = null
            const payload = { ...dashboard, layout: layoutToSave }
            updateDashboard(payload)
                .then((updated) => {
                    setDashboards((prev) =>
                        prev.map((d) => (d._id === updated._id ? updated : d))
                    )
                    // Debounced save can finish after the user switched dashboards; do not reset selection.
                    if (selectedDashboardRef.current === updated._id) {
                        setSelectedDashboard([updated])
                    }
                })
                .catch((err) =>
                    console.error('Failed to save dashboard layout', err)
                )
        }, LAYOUT_SAVE_DEBOUNCE_MS)
    }

    const handleMenuOpen = (event, widget) => {
        event.stopPropagation()
        setMenuAnchor(event.currentTarget)
        setMenuWidget(widget)
    }
    const handleMenuClose = () => {
        setMenuAnchor(null)
        setMenuWidget(null)
    }

    const handleEdit = () => {
        if (!menuWidget) return
        setDialogState({ open: true, dialogType: 'edit-widget', data: menuWidget })
        handleMenuClose()
    }

    const handleViewHistory = () => {
        if (!menuWidget) return
        setDialogState({ open: true, dialogType: 'widget-history', data: menuWidget })
        handleMenuClose()
    }

    const handleRefresh = async () => {
        if (!menuWidget) return
        const widgetToRefresh = menuWidget
        handleMenuClose()
        setRefreshingWidgetId(widgetToRefresh._id)
        try {
            await refreshWidget(widgetToRefresh)
            refreshWidgets()
        } catch (err) {
            console.error('Manual widget refresh failed:', err)
        } finally {
            setRefreshingWidgetId(null)
        }
    }

    const handlePredict = () => {
        if (!menuWidget) return
        setDialogState({ open: true, dialogType: 'predict-widget', data: menuWidget })
        handleMenuClose()
    }

    const handleDelete = () => {
        if (!menuWidget) return
        setDialogState({
            open: true,
            dialogType: 'delete',
            data: {
                ...menuWidget,
                entityType: 'Widget',
            },
        })
        handleMenuClose()
    }

    return (
        <Box sx={styles.container}>
            <Box component="section" sx={styles.sidePanel}>
                <DashboardPanel
                    setDialogState={setDialogState} 
                    dashboards={dashboards}
                    setSelectedDashboard={setSelectedDashboard} />
            </Box>

            <Box sx={styles.mainContent}>
                <AiaDialog 
                    dialogState={dialogState} 
                    onClose={setDialogState} 
                    onApply={loadDashboards}
                    onWidgetsChange={refreshWidgets}
                    selectedDashboard={selectedDashboard}
                />

                {dashboards.length === 0 ? (
                <EmptyStateSection
                    outerSx={styles.emptyStateContainer}
                    title="No Dashboards Yet"
                    description="No Dashboards have been created yet. Get started by adding your first dashboard."
                    action={
                        <PrimaryActionButton
                            onClick={() => setDialogState({ open: true, dialogType: 'create-dashboard', data: null })}
                        >
                            Add Dashboard
                        </PrimaryActionButton>
                    }
                />
                ) : (
                <>
                    <Box sx={styles.headerRow}>
                        <Typography variant="h5" sx={styles.headerTitle}>
                            {selectedDashboard?.[0]?.name}
                        </Typography>
                        <PrimaryActionButton
                            onClick={() => setDialogState({ open: true, dialogType: 'add-widget', data: null })}
                        >
                            Add Widget
                        </PrimaryActionButton>
                    </Box>

                    {showWidgetAreaSpinner ? (
                        <Box sx={styles.widgetsLoadingOverlay}>
                            <CircularProgress sx={{ color: '#C71784' }} />
                        </Box>
                    ) : widgets.length === 0 ? (
                        <EmptyStateSection
                            outerSx={styles.widgetEmptyStateContainer}
                            title="No widgets yet"
                            description='Click "Add Widget" to get started.'
                            adornment={
                                <img
                                    src="/icons/widget-icon.svg"
                                    alt=""
                                    style={{ color: 'white', height: '24px', width: '24px' }}
                                />
                            }
                            action={
                                <PrimaryActionButton
                                    onClick={() => setDialogState({ open: true, dialogType: 'add-widget', data: null })}
                                >
                                    Add Widget
                                </PrimaryActionButton>
                            }
                        />
                    ) : (
                    <Box sx={styles.gridLayoutOuter}>
                        <Box ref={containerRef} sx={styles.gridLayoutMeasureTarget}>
                            {mounted && width > 0 && (
                                <GridLayout
                                    width={width}
                                    layout={effectiveLayout}
                                    onLayoutChange={handleLayoutChange}
                                    onDragStop={handleDragStop}
                                    onResizeStop={handleResizeStop}
                                    // RGL sets inline `height` from layout rows; `minHeight` keeps the canvas at least one viewport tall when few widgets (does not replace height when content is taller).
                                    style={{ minHeight: '100vh' }}
                                    gridConfig={{
                                        cols: DEFAULT_GRID.cols,
                                        rowHeight: DEFAULT_GRID.rowHeight,
                                        margin: DEFAULT_GRID.margin
                                    }}
                                    dragConfig={{ enabled: true, handle: '.widget-drag-handle' }}
                                    resizeConfig={{
                                        enabled: true,
                                        handles: ['s', 'e', 'se', 'sw', 'w', 'n', 'nw', 'ne']
                                    }}
                                >
                                    {widgets.map((widget, i) => {
                                        const { createdAt, updatedAt } = resolveWidgetTimes(widget)
                                        const tooltipContent = (createdAt || updatedAt) ? (
                                            <Box sx={{ p: 0.25, lineHeight: 1.4 }}>
                                                {createdAt && <div>Created {createdAt.toLocaleString()}</div>}
                                                {updatedAt && (!createdAt || updatedAt.getTime() !== createdAt.getTime()) && (
                                                    <div>Updated {updatedAt.toLocaleString()}</div>
                                                )}
                                            </Box>
                                        ) : ''
                                        return (
                                        <Tooltip
                                            key={widget._id || `widget-${i}`}
                                            title={tooltipContent}
                                            placement="top"
                                            arrow
                                            enterDelay={400}
                                            disableInteractive
                                        >
                                            <Paper
                                                elevation={1}
                                                sx={styles.widgetCard}
                                            >
                                                <Box className="widget-drag-handle" sx={styles.widgetDragHandle}>
                                                    {isPredictable(widget.chartData) && (
                                                        <Button
                                                            size="small"
                                                            startIcon={<AutoGraphIcon sx={{ fontSize: 14 }} />}
                                                            onClick={(e) => { e.stopPropagation(); setDialogState({ open: true, dialogType: 'predict-widget', data: widget }) }}
                                                            sx={{
                                                                textTransform: 'none', fontSize: '11px', fontWeight: 600,
                                                                color: '#DF158C', padding: '2px 8px', minWidth: 0,
                                                                borderRadius: '4px', lineHeight: 1.4,
                                                                '&:hover': { backgroundColor: '#FDF2F8' },
                                                            }}
                                                        >
                                                            AI Predictive Analysis
                                                        </Button>
                                                    )}
                                                    <IconButton
                                                        sx={styles.kebabButton}
                                                        onClick={(e) => handleMenuOpen(e, widget)}
                                                        size="small"
                                                    >
                                                        <MoreVertIcon style={{ fontSize: 22 }} />
                                                    </IconButton>
                                                </Box>
                                                <WidgetRenderer widget={widget} />
                                                {refreshingWidgetId === (widget._id || `widget-${i}`) && (
                                                    <Box sx={{
                                                        position: 'absolute', inset: 0, zIndex: 3,
                                                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                        backgroundColor: 'rgba(255,255,255,0.75)', borderRadius: 'inherit'
                                                    }}>
                                                        <CircularProgress size={28} sx={{ color: '#DF158C' }} />
                                                    </Box>
                                                )}
                                            </Paper>
                                        </Tooltip>
                                        )
                                    })}
                                </GridLayout>
                            )}
                            <Menu
                                anchorEl={menuAnchor}
                                open={Boolean(menuAnchor)}
                                onClose={handleMenuClose}
                                anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                                transformOrigin={{ vertical: 'top', horizontal: 'right' }}
                            >
                                <MenuItem onClick={handleEdit}>Edit</MenuItem>
                                <MenuItem
                                    onClick={handleRefresh}
                                    disabled={!menuWidget?.prompt}
                                >
                                    Refresh Data
                                </MenuItem>
                                <MenuItem
                                    onClick={handleViewHistory}
                                    disabled={!menuWidget?.conversationId}
                                >
                                    View History
                                </MenuItem>
                                <MenuItem onClick={handleDelete}>Delete</MenuItem>
                            </Menu>
                        </Box>
                    </Box>
                    )}
                </>
                )}
            </Box>
        </Box>
    )
}

export default AiaDashboardView;