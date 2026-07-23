/*
 * LiveSeedDataViewerComponent.jsx
 *
 * Dynamically fetches and displays all Item Service collections, items,
 * and telemetry readings for the current Twinit project. Renders summary
 * cards, searchable/filterable tables, Nivo charts (bar/pie/line), and
 * a schema & relationships overview — all driven by live data via useItemServiceData.
 *
 */

import React, { useState, useMemo, useEffect } from 'react'
import {
  Box, Typography, TextField, InputAdornment, Tabs, Tab,
  Table, TableHead, TableBody, TableRow, TableCell, IconButton,
  Collapse, Tooltip, CircularProgress
} from '@mui/material'
import SearchIcon from '@mui/icons-material/Search'
import StorageIcon from '@mui/icons-material/Storage'
import RefreshIcon from '@mui/icons-material/Refresh'
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown'
import ArrowForwardIcon from '@mui/icons-material/ArrowForward'
import SearchOffIcon from '@mui/icons-material/SearchOff'
import WarningAmberIcon from '@mui/icons-material/WarningAmber'
import DataObjectIcon from '@mui/icons-material/DataObject'
import SensorsIcon from '@mui/icons-material/Sensors'
import { ResponsiveBar } from '@nivo/bar'
import { ResponsivePie } from '@nivo/pie'
import { ResponsiveLine } from '@nivo/line'
import useItemServiceData from './useItemServiceData'
import './LiveSeedDataViewerComponent.scss'

// CHART_THEME: Shared Nivo theme for axis labels, gridlines, and tooltip styling across all viewer charts
const CHART_THEME = {
  axis: {
    ticks: { text: { fontSize: 10, fill: '#666' } },
    legend: { text: { fontSize: 12, fill: '#444' } },
  },
  grid: { line: { stroke: '#eee', strokeWidth: 1 } },
  labels: { text: { fontSize: 12, fill: '#333' } },
  tooltip: {
    container: {
      background: '#fff', fontSize: 12, borderRadius: 6,
      boxShadow: '0 2px 8px rgba(0,0,0,0.12)', padding: '8px 12px',
    },
  },
}

// PIE_COLORS / BAR_COLORS / LINE_COLORS: Chart palettes — accent-first ordering matching the app design system
const PIE_COLORS = ['#C71784', '#2196F3', '#4CAF50', '#FF9800', '#9C27B0', '#00BCD4', '#FF5722', '#607D8B', '#795548', '#E91E63']
const BAR_COLORS = ['#C71784']
const LINE_COLORS = ['#C71784', '#2196F3', '#4CAF50', '#FF9800']

// statusClass: Converts a status string (e.g. "Under Maintenance") into a BEM-style CSS class for chip colouring
const statusClass = (status) => {
  const s = (status || '').toLowerCase().replace(/\s+/g, '-')
  return `sdv__chip sdv__chip--${s}`
}

// matchesSearch: Tests whether any non-internal property of an item contains the search query (case-insensitive)
const matchesSearch = (obj, query) => {
  if (!query) return true
  const q = query.toLowerCase()
  return Object.entries(obj).some(([key, v]) => {
    if (key.startsWith('_')) return false
    return v != null && String(v).toLowerCase().includes(q)
  })
}

// isStatusLike: Detects properties named "status" or "priority" so their cell values render as coloured chips
const isStatusLike = (key) => {
  const k = key.toLowerCase()
  return k === 'status' || k.endsWith('status') || k === 'priority'
}

// formatCellValue: Safely stringifies a cell value for table display, showing "—" for null/undefined
const formatCellValue = (value) => {
  if (value == null) return '—'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

// TabPanel: Conditional wrapper that only renders children when the active tab matches the given index
const TabPanel = ({ children, value, index }) => (
  value === index ? <Box className="sdv__tab-content">{children}</Box> : null
)


// ExpandableRow: Table row that shows the first 7 properties inline and collapses the rest into an expandable detail section
const ExpandableRow = ({ item, properties, expandedProps }) => {
  const [open, setOpen] = useState(false)
  const mainProps = properties.slice(0, 7)
  const hasMore = expandedProps && expandedProps.length > 0

  return (
    <>
      <TableRow>
        <TableCell sx={{ width: 40, p: '4px 8px' }}>
          {hasMore && (
            <IconButton
              size="small"
              className={`sdv__expand-btn ${open ? 'sdv__expand-btn--open' : ''}`}
              onClick={() => setOpen(!open)}
            >
              <KeyboardArrowDownIcon fontSize="small" />
            </IconButton>
          )}
        </TableCell>
        {mainProps.map(prop => (
          <TableCell key={prop} sx={isStatusLike(prop) ? {} : (prop === 'name' ? { fontWeight: 500 } : {})}>
            {isStatusLike(prop)
              ? <span className={statusClass(item[prop])}>{formatCellValue(item[prop])}</span>
              : formatCellValue(item[prop])}
          </TableCell>
        ))}
      </TableRow>
      {hasMore && (
        <TableRow>
          <TableCell colSpan={mainProps.length + 1} sx={{ p: 0, borderBottom: open ? undefined : 'none' }}>
            <Collapse in={open} timeout="auto" unmountOnExit>
              <Box className="sdv__expand-content">
                {expandedProps.map(prop => (
                  <span key={prop} className="sdv__sensor-chip">
                    <strong>{prop}:</strong>&nbsp;{formatCellValue(item[prop])}
                  </span>
                ))}
              </Box>
            </Collapse>
          </TableCell>
        </TableRow>
      )}
    </>
  )
}


// LiveSeedDataViewer: Main viewer component — fetches data via useItemServiceData, renders summary/collection/schema tabs
const LiveSeedDataViewer = () => {
  const {
    loading, error, schemas, relationships,
    getCollectionSummary, reload,
  } = useItemServiceData()

  const [activeTab, setActiveTab] = useState(0)
  const [searchQuery, setSearchQuery] = useState('')

  // summaries: Enriched list of all collections with item counts, properties, charts, and telemetry readings
  const summaries = useMemo(() => getCollectionSummary(), [getCollectionSummary])

  // Tab indexing: Summary is tab 0, each collection occupies tabs 1..N, Schema & Relationships is the last tab
  const TAB_SUMMARY = 0
  const TAB_SCHEMA = summaries.length + 1
  const collectionTabIndex = (idx) => idx + 1

  // filteredSummaries: Applies the global search query to each collection's items for cross-collection filtering
  const filteredSummaries = useMemo(() => {
    if (!searchQuery.trim()) return summaries
    return summaries.map(s => ({
      ...s,
      filteredItems: s.items.filter(item => matchesSearch(item, searchQuery)),
    }))
  }, [summaries, searchQuery])

  // totalResults: Aggregate count of search-matching items across all collections, shown in the search bar endAdornment
  const totalResults = useMemo(() => {
    if (!searchQuery.trim()) return null
    return filteredSummaries.reduce((sum, s) => sum + (s.filteredItems || s.items).length, 0)
  }, [searchQuery, filteredSummaries])

  // tabCounts: Per-tab result counts displayed in tab labels when a search is active
  const tabCounts = useMemo(() => {
    if (!searchQuery.trim()) return null
    const counts = {}
    counts[TAB_SUMMARY] = filteredSummaries.reduce((sum, s) => sum + (s.filteredItems || s.items).length, 0)
    filteredSummaries.forEach((s, idx) => {
      counts[collectionTabIndex(idx)] = (s.filteredItems || s.items).length
    })
    counts[TAB_SCHEMA] = null
    return counts
  }, [searchQuery, filteredSummaries, summaries.length])

  // Effect — Auto-tab switch: When the current tab has zero search results, jumps to the tab with the most matches
  useEffect(() => {
    if (!searchQuery.trim() || !tabCounts) return
    const currentCount = tabCounts[activeTab]
    if (currentCount !== null && currentCount !== undefined && currentCount > 0) return
    let bestTab = -1
    let bestCount = 0
    Object.entries(tabCounts).forEach(([tabStr, count]) => {
      const tab = Number(tabStr)
      if (count !== null && count !== undefined && count > bestCount) {
        bestCount = count
        bestTab = tab
      }
    })
    if (bestTab >= 0 && bestTab !== activeTab) setActiveTab(bestTab)
  }, [tabCounts, searchQuery, activeTab])

  // totalItems / totalReadings: Aggregate counters for the summary tab stat cards
  const totalItems = useMemo(
    () => summaries.reduce((sum, s) => sum + s.itemCount, 0),
    [summaries]
  )

  const totalReadings = useMemo(
    () => summaries.reduce((sum, s) => sum + s.readingCount, 0),
    [summaries]
  )

  // NoResults: Empty-state placeholder shown when a search query matches zero items in a tab
  const NoResults = () => (
    <Box className="sdv__no-results">
      <SearchOffIcon />
      <Typography className="sdv__no-results-text">
        No results for &ldquo;{searchQuery}&rdquo;
      </Typography>
    </Box>
  )

  if (loading) {
    return (
      <Box className="sdv" sx={{ textAlign: 'center', py: 10 }}>
        <CircularProgress sx={{ color: '#C71784', mb: 2 }} />
        <Typography sx={{ color: '#999', fontSize: 14 }}>
          Loading data from Item Service...
        </Typography>
      </Box>
    )
  }

  if (error) {
    return (
      <Box className="sdv" sx={{ textAlign: 'center', py: 10 }}>
        <WarningAmberIcon sx={{ fontSize: 48, color: '#e65100', mb: 1 }} />
        <Typography sx={{ fontSize: 16, fontWeight: 600, color: '#1D1D1D', mb: 1 }}>
          Failed to load data
        </Typography>
        <Typography sx={{ fontSize: 13, color: '#999', mb: 2, maxWidth: 400, mx: 'auto' }}>
          {error}
        </Typography>
        <Box
          component="button"
          onClick={reload}
          sx={{
            background: '#C71784', color: '#fff', border: 'none', borderRadius: '8px',
            padding: '8px 20px', fontSize: 13, fontWeight: 600, cursor: 'pointer',
            '&:hover': { background: '#a91370' },
          }}
        >
          Retry
        </Box>
      </Box>
    )
  }

  if (summaries.length === 0) {
    return (
      <Box className="sdv" sx={{ textAlign: 'center', py: 10 }}>
        <StorageIcon sx={{ fontSize: 48, color: '#E5E5E5', mb: 1 }} />
        <Typography sx={{ fontSize: 16, fontWeight: 600, color: '#1D1D1D', mb: 1 }}>
          No data collections found
        </Typography>
        <Typography sx={{ fontSize: 13, color: '#999', maxWidth: 420, mx: 'auto' }}>
          This project has no data collections. Run the seed data scripts
          (seedBMSData, seedGeneralData, seedSchemas) to populate sample data,
          or create collections via the Item Service.
        </Typography>
      </Box>
    )
  }

  // renderCollectionChart: Renders a Nivo pie or bar chart for a single categorical property distribution
  const renderCollectionChart = (chart, idx) => {
    if (chart.type === 'pie') {
      return (
        <Box key={idx} className="sdv__chart-card">
          <Typography className="sdv__chart-title">{chart.title}</Typography>
          <Box className="sdv__chart-wrap">
            <ResponsivePie
              data={chart.data}
              theme={CHART_THEME}
              colors={PIE_COLORS}
              margin={{ top: 20, right: 100, bottom: 20, left: 20 }}
              innerRadius={0.45}
              padAngle={1.5}
              cornerRadius={3}
              activeOuterRadiusOffset={6}
              arcLinkLabelsSkipAngle={10}
              arcLinkLabelsTextColor="#555"
              arcLinkLabelsThickness={1.5}
              arcLinkLabelsColor={{ from: 'color' }}
              arcLabelsSkipAngle={10}
              legends={[{
                anchor: 'right', direction: 'column', translateX: 90,
                itemWidth: 80, itemHeight: 18, symbolSize: 10, symbolShape: 'circle',
                itemTextColor: '#666',
              }]}
            />
          </Box>
        </Box>
      )
    }

    return (
      <Box key={idx} className="sdv__chart-card">
        <Typography className="sdv__chart-title">{chart.title}</Typography>
        <Box className="sdv__chart-wrap--tall">
          <ResponsiveBar
            data={chart.data}
            keys={['count']}
            indexBy="label"
            theme={CHART_THEME}
            colors={BAR_COLORS}
            layout={chart.data.length > 6 ? 'horizontal' : 'vertical'}
            margin={chart.data.length > 6
              ? { top: 10, right: 20, bottom: 30, left: 130 }
              : { top: 10, right: 20, bottom: 80, left: 40 }}
            padding={0.35}
            borderRadius={4}
            axisBottom={chart.data.length > 6
              ? { tickSize: 4, legend: 'Count', legendOffset: 24, legendPosition: 'middle' }
              : { tickRotation: -35, tickSize: 4, tickPadding: 6 }}
            axisLeft={chart.data.length > 6
              ? { tickSize: 0, tickPadding: 8 }
              : { tickSize: 4, legend: 'Count', legendOffset: -32, legendPosition: 'middle' }}
            labelSkipWidth={16}
            labelSkipHeight={16}
          />
        </Box>
      </Box>
    )
  }

  // renderTelemetryChart: Groups readings by _sourceId and plots the last 48 points per source as a Nivo line chart
  const renderTelemetryChart = (summary) => {
    if (!summary.isTelemetry || summary.readings.length === 0) return null

    const grouped = {}
    summary.readings.forEach(r => {
      const sourceId = r._tsMetadata?._sourceId || 'unknown'
      if (!grouped[sourceId]) grouped[sourceId] = []
      grouped[sourceId].push(r)
    })

    const series = Object.entries(grouped).slice(0, 4).map(([sourceId, readings], idx) => {
      const sorted = [...readings].sort((a, b) => new Date(a._ts) - new Date(b._ts))
      const recent = sorted.slice(-48)
      return {
        id: sourceId,
        color: LINE_COLORS[idx % LINE_COLORS.length],
        data: recent.map(r => ({
          x: new Date(r._ts).toLocaleString(undefined, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
          y: typeof r.val === 'number' ? Math.round(r.val * 100) / 100 : r.val,
        })),
      }
    })

    if (series.every(s => s.data.length === 0)) return null

    return (
      <Box className="sdv__chart-card" sx={{ mt: 2 }}>
        <Typography className="sdv__chart-title">Recent Telemetry Readings</Typography>
        <Box sx={{ height: 260 }}>
          <ResponsiveLine
            data={series}
            theme={CHART_THEME}
            colors={LINE_COLORS}
            margin={{ top: 10, right: 20, bottom: 50, left: 55 }}
            xScale={{ type: 'point' }}
            yScale={{ type: 'linear', min: 'auto', max: 'auto' }}
            axisBottom={{ tickRotation: -45, tickSize: 4, legend: 'Time', legendOffset: 42, legendPosition: 'middle' }}
            axisLeft={{ tickSize: 4, legend: 'Value', legendOffset: -45, legendPosition: 'middle' }}
            pointSize={0}
            useMesh
            curve="monotoneX"
            legends={series.length > 1 ? [{
              anchor: 'top-right', direction: 'column',
              itemWidth: 120, itemHeight: 16, symbolSize: 10,
              itemTextColor: '#666',
            }] : undefined}
          />
        </Box>
      </Box>
    )
  }

  // renderCollectionTable: Renders a searchable, paginated item table with expandable rows for overflow properties
  const renderCollectionTable = (summary) => {
    const items = searchQuery.trim() ? (summary.filteredItems || summary.items) : summary.items
    const props = summary.properties

    if (items.length === 0) return <NoResults />

    const mainProps = props.slice(0, 7)
    const expandedProps = props.slice(7)

    return (
      <Box className="sdv__table-card">
        <Box className="sdv__table-header">
          <Typography className="sdv__table-title">{summary.name}</Typography>
          <Typography className="sdv__table-count">
            {items.length} item{items.length !== 1 ? 's' : ''}
            {summary.isTelemetry && summary.readingCount > 0 && (
              <> &middot; {summary.readingCount.toLocaleString()} readings</>
            )}
          </Typography>
        </Box>
        <Table className="sdv__table" size="small">
          <TableHead>
            <TableRow>
              {expandedProps.length > 0 && <TableCell sx={{ width: 40 }} />}
              {mainProps.map(prop => (
                <TableCell key={prop}>{prop}</TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {items.slice(0, 100).map((item, i) => (
              expandedProps.length > 0
                ? <ExpandableRow key={i} item={item} properties={props} expandedProps={expandedProps} />
                : (
                  <TableRow key={i}>
                    {mainProps.map(prop => (
                      <TableCell key={prop} sx={isStatusLike(prop) ? {} : (prop === 'name' ? { fontWeight: 500 } : {})}>
                        {isStatusLike(prop)
                          ? <span className={statusClass(item[prop])}>{formatCellValue(item[prop])}</span>
                          : formatCellValue(item[prop])}
                      </TableCell>
                    ))}
                  </TableRow>
                )
            ))}
          </TableBody>
        </Table>
        {items.length > 100 && (
          <Box sx={{ p: 1.5, textAlign: 'center', borderTop: '1px solid #E5E5E5' }}>
            <Typography sx={{ fontSize: 12, color: '#999' }}>
              Showing 100 of {items.length} items
            </Typography>
          </Box>
        )}
      </Box>
    )
  }


  // renderSummaryTab: Displays stat cards, bar/pie overview charts, and a clickable collection listing table
  const renderSummaryTab = () => (
    <>
      <Box className="sdv__cards">
        <Box className="sdv__card">
          <Box className="sdv__card-icon"><StorageIcon /></Box>
          <Box>
            <Typography className="sdv__card-count">{summaries.length}</Typography>
            <Typography className="sdv__card-label">Collections</Typography>
          </Box>
        </Box>
        <Box className="sdv__card">
          <Box className="sdv__card-icon"><DataObjectIcon /></Box>
          <Box>
            <Typography className="sdv__card-count">{totalItems.toLocaleString()}</Typography>
            <Typography className="sdv__card-label">Total Items</Typography>
          </Box>
        </Box>
        {totalReadings > 0 && (
          <Box className="sdv__card">
            <Box className="sdv__card-icon"><SensorsIcon /></Box>
            <Box>
              <Typography className="sdv__card-count">{totalReadings.toLocaleString()}</Typography>
              <Typography className="sdv__card-label">Readings</Typography>
            </Box>
          </Box>
        )}
        <Box className="sdv__card">
          <Box className="sdv__card-icon"><DataObjectIcon /></Box>
          <Box>
            <Typography className="sdv__card-count">{schemas.itemTypes.length}</Typography>
            <Typography className="sdv__card-label">Item Types</Typography>
          </Box>
        </Box>
        {schemas.readingTypes.length > 0 && (
          <Box className="sdv__card">
            <Box className="sdv__card-icon"><SensorsIcon /></Box>
            <Box>
              <Typography className="sdv__card-count">{schemas.readingTypes.length}</Typography>
              <Typography className="sdv__card-label">Reading Types</Typography>
            </Box>
          </Box>
        )}
      </Box>

      <Box className="sdv__chart-row">
        <Box className="sdv__chart-card">
          <Typography className="sdv__chart-title">Items per Collection</Typography>
          <Box className="sdv__chart-wrap--tall">
            <ResponsiveBar
              data={summaries.map(s => ({ collection: s.shortName || s.name, count: s.itemCount }))}
              keys={['count']}
              indexBy="collection"
              theme={CHART_THEME}
              colors={BAR_COLORS}
              layout={summaries.length > 4 ? 'horizontal' : 'vertical'}
              margin={summaries.length > 4
                ? { top: 10, right: 20, bottom: 30, left: 160 }
                : { top: 10, right: 20, bottom: 80, left: 40 }}
              padding={0.35}
              borderRadius={4}
              axisBottom={summaries.length > 4
                ? { tickSize: 4, legend: 'Items', legendOffset: 24, legendPosition: 'middle' }
                : { tickRotation: -35, tickSize: 4, tickPadding: 6 }}
              axisLeft={summaries.length > 4
                ? { tickSize: 0, tickPadding: 8 }
                : { tickSize: 4, legend: 'Items', legendOffset: -32, legendPosition: 'middle' }}
              labelSkipWidth={16}
              labelSkipHeight={16}
            />
          </Box>
        </Box>

        {summaries.length > 1 && (
          <Box className="sdv__chart-card">
            <Typography className="sdv__chart-title">Collection Distribution</Typography>
            <Box className="sdv__chart-wrap">
              <ResponsivePie
                data={summaries.filter(s => s.itemCount > 0).map(s => ({
                  id: s.shortName || s.name,
                  value: s.itemCount,
                  label: s.shortName || s.name,
                }))}
                theme={CHART_THEME}
                colors={PIE_COLORS}
                margin={{ top: 20, right: 100, bottom: 20, left: 20 }}
                innerRadius={0.45}
                padAngle={1.5}
                cornerRadius={3}
                activeOuterRadiusOffset={6}
                arcLinkLabelsSkipAngle={10}
                arcLinkLabelsTextColor="#555"
                arcLinkLabelsThickness={1.5}
                arcLinkLabelsColor={{ from: 'color' }}
                arcLabelsSkipAngle={10}
                legends={[{
                  anchor: 'right', direction: 'column', translateX: 90,
                  itemWidth: 80, itemHeight: 18, symbolSize: 10, symbolShape: 'circle',
                  itemTextColor: '#666',
                }]}
              />
            </Box>
          </Box>
        )}
      </Box>

      <Box className="sdv__table-card">
        <Box className="sdv__table-header">
          <Typography className="sdv__table-title">All Collections</Typography>
          <Typography className="sdv__table-count">{summaries.length} collections</Typography>
        </Box>
        <Table className="sdv__table" size="small">
          <TableHead>
            <TableRow>
              <TableCell>Name</TableCell>
              <TableCell>Short Name</TableCell>
              <TableCell>User Type</TableCell>
              <TableCell>Items</TableCell>
              <TableCell>Item Types</TableCell>
              <TableCell>Telemetry</TableCell>
              <TableCell>Properties</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {summaries.map((s, i) => (
              <TableRow key={i} sx={{ cursor: 'pointer', '&:hover': { background: '#F5F5F5' } }}
                onClick={() => setActiveTab(collectionTabIndex(i))}>
                <TableCell sx={{ fontWeight: 600 }}>{s.name}</TableCell>
                <TableCell sx={{ fontFamily: 'monospace', fontSize: 12 }}>{s.shortName || '—'}</TableCell>
                <TableCell sx={{ fontFamily: 'monospace', fontSize: 12 }}>{s.userType || '—'}</TableCell>
                <TableCell>{s.itemCount}</TableCell>
                <TableCell>
                  {s.itemTypes.map(t => (
                    <span key={t} className="sdv__chip sdv__chip--active" style={{ marginRight: 4 }}>{t}</span>
                  ))}
                  {s.itemTypes.length === 0 && '—'}
                </TableCell>
                <TableCell>
                  {s.isTelemetry
                    ? <span className="sdv__chip sdv__chip--active">{s.readingCount.toLocaleString()} readings</span>
                    : '—'}
                </TableCell>
                <TableCell sx={{ fontSize: 12, color: '#999' }}>
                  {s.properties.slice(0, 5).join(', ')}
                  {s.properties.length > 5 && ` +${s.properties.length - 5} more`}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
    </>
  )

  // renderCollectionTab: Per-collection detail tab with stat cards, property charts, telemetry line chart, and item table
  const renderCollectionTab = (summary) => (
    <>
      <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mb: 2 }}>
        <Box className="sdv__readings-stat">
          <Typography className="sdv__readings-stat-value">{summary.itemCount}</Typography>
          <Typography className="sdv__readings-stat-label">Items</Typography>
        </Box>
        <Box className="sdv__readings-stat">
          <Typography className="sdv__readings-stat-value">{summary.properties.length}</Typography>
          <Typography className="sdv__readings-stat-label">Properties</Typography>
        </Box>
        {summary.isTelemetry && (
          <Box className="sdv__readings-stat">
            <Typography className="sdv__readings-stat-value">{summary.readingCount.toLocaleString()}</Typography>
            <Typography className="sdv__readings-stat-label">Readings</Typography>
          </Box>
        )}
        {summary.itemTypes.length > 0 && (
          <Box className="sdv__readings-stat">
            <Typography className="sdv__readings-stat-value">{summary.itemTypes.join(', ')}</Typography>
            <Typography className="sdv__readings-stat-label">Item Type</Typography>
          </Box>
        )}
      </Box>

      {summary.charts.length > 0 && (
        <Box className="sdv__chart-row">
          {summary.charts.map((chart, idx) => renderCollectionChart(chart, idx))}
        </Box>
      )}

      {renderTelemetryChart(summary)}
      {renderCollectionTable(summary)}
    </>
  )

  // renderSchemaTab: Displays derived item types, reading types, and inferred inter-collection relationships
  const renderSchemaTab = () => (
    <>
      {schemas.itemTypes.length > 0 && (
        <>
          <Typography className="sdv__section-title">Item Types ({schemas.itemTypes.length})</Typography>
          <Box className="sdv__schema-grid">
            {schemas.itemTypes.map(it => (
              <Box key={it.name} className="sdv__schema-card sdv__schema-card--item">
                <Typography className="sdv__schema-name">{it.name}</Typography>
                <Typography className="sdv__schema-desc">Collection: {it.collectionName}</Typography>
                <Box className="sdv__schema-props">
                  {it.properties.map(p => (
                    <span key={p} className="sdv__schema-prop">{p}</span>
                  ))}
                  <span className="sdv__schema-prop sdv__schema-prop--type">{it.collection}</span>
                </Box>
              </Box>
            ))}
          </Box>
        </>
      )}

      {schemas.readingTypes.length > 0 && (
        <>
          <Typography className="sdv__section-title">Reading Types ({schemas.readingTypes.length})</Typography>
          <Box className="sdv__reading-grid">
            {schemas.readingTypes.map(rt => (
              <Box key={rt.name} className="sdv__reading-card">
                <Box className="sdv__reading-icon"><SensorsIcon /></Box>
                <Typography className="sdv__reading-name">{rt.name}</Typography>
              </Box>
            ))}
          </Box>
        </>
      )}

      {relationships.length > 0 && (
        <>
          <Typography className="sdv__section-title">Inferred Relationships</Typography>
          <Box sx={{ overflowX: 'auto' }}>
            {relationships.map((rel, i) => (
              <Box key={i} className="sdv__rel-diagram" sx={{ mb: 2, justifyContent: 'flex-start', pl: 2 }}>
                <Box className="sdv__rel-node">
                  <Box className="sdv__rel-box">
                    <Typography className="sdv__rel-box-title">{rel.from}</Typography>
                  </Box>
                </Box>
                <Box className="sdv__rel-arrow">
                  <Typography className="sdv__rel-arrow-label">{rel.label}</Typography>
                  <ArrowForwardIcon />
                </Box>
                <Box className="sdv__rel-node">
                  <Box className="sdv__rel-box sdv__rel-box--secondary">
                    <Typography className="sdv__rel-box-title">{rel.to}</Typography>
                  </Box>
                </Box>
              </Box>
            ))}
          </Box>
        </>
      )}

      {schemas.itemTypes.length === 0 && schemas.readingTypes.length === 0 && relationships.length === 0 && (
        <Box className="sdv__no-results">
          <DataObjectIcon sx={{ fontSize: 40, color: '#E5E5E5' }} />
          <Typography className="sdv__no-results-text">
            No schema information available. Run the seedSchemas script to create type definitions.
          </Typography>
        </Box>
      )}
    </>
  )

  // getTabLabel: Appends the search result count to a tab label when a search is active (e.g. "Assets (3)")
  const getTabLabel = (label, tabIdx) => {
    if (!tabCounts || tabCounts[tabIdx] === null || tabCounts[tabIdx] === undefined) return label
    return `${label} (${tabCounts[tabIdx]})`
  }

  return (
    <Box className="sdv">
      <Box className="sdv__header" sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Box>
          <Typography className="sdv__title">Live Data Viewer</Typography>
          <Typography className="sdv__subtitle">Live data from Twinit Item Service</Typography>
        </Box>
        <Tooltip title="Refresh data">
          <IconButton onClick={reload} sx={{ color: '#C71784' }}>
            <RefreshIcon />
          </IconButton>
        </Tooltip>
      </Box>

      <TextField
        fullWidth
        size="small"
        placeholder="Search across all data..."
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        className="sdv__search"
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <SearchIcon sx={{ color: '#999' }} />
            </InputAdornment>
          ),
          endAdornment: totalResults !== null ? (
            <InputAdornment position="end">
              <Typography className="sdv__search-count">
                {totalResults} result{totalResults !== 1 ? 's' : ''}
              </Typography>
            </InputAdornment>
          ) : null,
        }}
      />

      <Tabs
        value={activeTab}
        onChange={(_, val) => setActiveTab(val)}
        className="sdv__tabs"
        variant="scrollable"
        scrollButtons="auto"
      >
        <Tab label={getTabLabel('Summary', TAB_SUMMARY)} />
        {summaries.map((s, idx) => (
          <Tab key={s.id} label={getTabLabel(s.shortName || s.name, collectionTabIndex(idx))} />
        ))}
        <Tab label="Schema & Relationships" />
      </Tabs>

      <TabPanel value={activeTab} index={TAB_SUMMARY}>
        {renderSummaryTab()}
      </TabPanel>

      {summaries.map((s, idx) => (
        <TabPanel key={s.id} value={activeTab} index={collectionTabIndex(idx)}>
          {renderCollectionTab(filteredSummaries[idx] || s)}
        </TabPanel>
      ))}

      <TabPanel value={activeTab} index={TAB_SCHEMA}>
        {renderSchemaTab()}
      </TabPanel>
    </Box>
  )
}

export default LiveSeedDataViewer