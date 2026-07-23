import React, { useEffect, useMemo, useState } from "react"
import {
  Box,
  CircularProgress,
  FormControl,
  MenuItem,
  Select,
  Typography,
} from "@mui/material"
import { ResponsiveLine } from "@nivo/line"

const METRIC_FILTER_ALL = "__all__"

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10)
}

function formatSelectedDateLabel(selectedDate) {
  if (selectedDate === METRIC_FILTER_ALL) return "all dates"
  if (selectedDate === todayIsoDate()) return "today"
  const parsed = new Date(`${selectedDate}T00:00:00`)
  if (Number.isNaN(parsed.getTime())) return selectedDate
  return parsed.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  })
}

const METRIC_LINE_COLORS = [
  "#C71784",
  "#2196F3",
  "#4CAF50",
  "#FF9800",
  "#9C27B0",
  "#00BCD4",
  "#FF5722",
  "#607D8B",
  "#795548",
  "#E91E63",
  "#3F51B5",
]

const METRIC_COMFORT_COLORS = {
  comfort: "#4CAF50",
  caution: "#FFB300",
  outside: "#D32F2F",
}

const METRIC_CHART_THEME = {
  axis: {
    ticks: { text: { fontSize: 10, fill: "#666" } },
    legend: { text: { fontSize: 12, fill: "#444" } },
  },
  grid: { line: { stroke: "#eee", strokeWidth: 1 } },
  labels: { text: { fontSize: 12, fill: "#333" } },
  tooltip: {
    container: {
      background: "#fff",
      fontSize: 12,
      borderRadius: 6,
      boxShadow: "0 2px 8px rgba(0,0,0,0.12)",
      padding: "8px 12px",
    },
  },
}

const styles = {
  card: {
    width: "100%",
    boxSizing: "border-box",
    border: "1px solid #EBEBEB",
    borderRadius: "4px",
    padding: "16px",
    marginBottom: "24px",
    backgroundColor: "#FFFFFF",
  },
  header: {
    display: "flex",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "16px",
    flexWrap: "wrap",
    marginBottom: "12px",
  },
  headerText: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    minWidth: 0,
    flex: "1 1 320px",
  },
  title: {
    color: "#1D1D1D",
    fontSize: "1rem",
    fontWeight: 600,
  },
  subtitle: {
    color: "#5D5D5D",
    fontSize: "0.875rem",
    margin: '8px 0px 16px 0px'
  },
  content: {
    display: "flex",
    flexDirection: {
      xs: "column",
      md: "row",
    },
    gap: "20px",
    alignItems: "stretch",
  },
  controlsPanel: {
    display: "flex",
    flexDirection: "column",
    gap: "12px",
    flex: {
      xs: "1 1 auto",
      md: "0 0 260px",
    },
    minWidth: {
      xs: "100%",
      md: 260,
    },
  },
  controlGroup: {
    width: "100%",
    display: "flex",
    flexDirection: "column",
    gap: "4px",
  },
  controlLabel: {
    color: "#5D5D5D",
    fontSize: "0.75rem",
    fontWeight: 600,
    lineHeight: 1.3,
  },
  select: {
    "& .MuiOutlinedInput-notchedOutline": {
      borderColor: "#EBEBEB",
    },
    "&:hover .MuiOutlinedInput-notchedOutline": {
      borderColor: "#F2A1D1",
    },
    "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
      borderColor: "#F2A1D1",
    },
  },
  chartPanel: {
    flex: "1 1 auto",
    minWidth: 0,
  },
  chartBody: {
    height: 360,
    width: "100%",
  },
  chartLoader: {
    height: "100%",
    width: "100%",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: "12px",
    color: "#5D5D5D",
  },
  latestReadingPanel: {
    display: "flex",
    alignItems: "stretch",
    gap: "14px",
    marginTop: "8px",
    paddingTop: "8px",
  },
  progressTrack: {
    position: "relative",
    width: 18,
    height: 140,
    borderRadius: "999px",
    backgroundColor: "#F2F2F2",
    overflow: "hidden",
    border: "1px solid #E0E0E0",
    flex: "0 0 auto",
  },
  progressFill: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: "999px",
    transition: "height 0.3s ease, background-color 0.3s ease",
  },
  latestReadingTextBlock: {
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    alignItems: "flex-start",
    minHeight: 140,
    flex: "1 1 auto",
  },
  rangeTag: {
    alignSelf: "flex-start",
    borderRadius: "2px",
    padding: "4px 6px",
    color: "#FFFFFF",
    fontSize: "0.75rem",
    fontWeight: 700,
    lineHeight: 1.2,
  },
  latestReadingValue: {
    color: "#1D1D1D",
    fontSize: "1.5rem",
    fontWeight: 700,
    lineHeight: 1,
  },
  latestReadingLabel: {
    color: "#5D5D5D",
    fontSize: "0.75rem",
    lineHeight: 1.3,
  },
  comfortLegend: {
    display: "flex",
    flexWrap: "wrap",
    gap: "12px",
    margin: "12px 0px",
    color: "#5D5D5D",
    fontSize: "0.75rem",
    justifyContent: "center",
  },
  comfortLegendItem: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
  },
  comfortLegendSwatch: {
    width: 12,
    height: 8,
    borderRadius: "2px",
    flex: "0 0 auto",
  },
  chartLegend: {
    display: "grid",
    gridTemplateRows: "repeat(2, auto)",
    gridAutoFlow: "column",
    gridAutoColumns: "minmax(180px, max-content)",
    columnGap: "16px",
    rowGap: "8px",
    overflowX: "auto",
    marginTop: "12px",
    paddingBottom: "4px",
    justifyContent: "center",
  },
  chartLegendItem: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    minWidth: 0,
    color: "#5D5D5D",
    fontSize: "0.75rem",
    lineHeight: 1.3,
    whiteSpace: "nowrap",
  },
  chartLegendSwatch: {
    width: 8,
    height: 8,
    borderRadius: "50%",
    flex: "0 0 auto",
  },
  tooltip: {
    maxWidth: 280,
    padding: "10px 12px",
    backgroundColor: "#FFFFFF",
    border: "1px solid #EBEBEB",
    borderRadius: "6px",
  },
  tooltipTitle: {
    color: "#1D1D1D",
    fontSize: "0.875rem",
    fontWeight: 600,
    marginBottom: "4px",
  },
  tooltipText: {
    color: "#5D5D5D",
    fontSize: "0.75rem",
    lineHeight: 1.4,
  },
  tooltipValue: {
    color: "#C71784",
    fontSize: "1rem",
    fontWeight: 700,
    marginTop: "6px",
    marginBottom: "4px",
  },
}

function MetricChart({categories, selectedCategoryKey, lineData, isLoading, onCategoryChange}) {
  const [selectedFloor, setSelectedFloor] = useState(METRIC_FILTER_ALL)
  const [selectedSpace, setSelectedSpace] = useState(METRIC_FILTER_ALL)
  const [selectedDate, setSelectedDate] = useState(todayIsoDate)

  const selectedCategory = categories[selectedCategoryKey] || categories.humidity

  const dateSubtitle = useMemo(() => (
    `Showing data from ${formatSelectedDateLabel(selectedDate)}`
  ), [selectedDate])

  const floorOptions = useMemo(() => {
    const floors = new Set()
    lineData.forEach((series) => {
      if (series.spaceName) floors.add(series.spaceName)
    })
    return Array.from(floors).sort()
  }, [lineData])

  const spaceOptions = useMemo(() => {
    const spaces = new Set()
    lineData.forEach((series) => {
      if (
        selectedFloor !== METRIC_FILTER_ALL &&
        series.spaceName !== selectedFloor
      ) {
        return
      }
      spaces.add(series.equipName || series.id)
    })
    return Array.from(spaces).sort()
  }, [lineData, selectedFloor])

  const dateOptions = useMemo(() => {
    const dates = new Set()
    lineData.forEach((series) => {
      series.data.forEach((point) => {
        if (point.x instanceof Date && !Number.isNaN(point.x.getTime())) {
          dates.add(point.x.toISOString().slice(0, 10))
        }
      })
    })
    return Array.from(dates).sort()
  }, [lineData])

  const filteredLineData = useMemo(() => {
    return lineData
      .filter((series) => {
        if (
          selectedFloor !== METRIC_FILTER_ALL &&
          series.spaceName !== selectedFloor
        ) {
          return false
        }
        if (
          selectedSpace !== METRIC_FILTER_ALL &&
          (series.equipName || series.id) !== selectedSpace
        ) {
          return false
        }
        return true
      })
      .map((series) => {
        if (selectedDate === METRIC_FILTER_ALL) return series
        return {
          ...series,
          data: series.data.filter((point) => (
            point.x instanceof Date &&
            !Number.isNaN(point.x.getTime()) &&
            point.x.toISOString().slice(0, 10) === selectedDate
          )),
        }
      })
      .filter((series) => series.data.length > 0)
  }, [lineData, selectedFloor, selectedSpace, selectedDate])

  const legendItems = useMemo(() => {
    return filteredLineData.map((series, index) => ({
      id: series.id,
      color: METRIC_LINE_COLORS[index % METRIC_LINE_COLORS.length],
    }))
  }, [filteredLineData])

  const latestReading = useMemo(() => {
    const latestPoint = filteredLineData
      .flatMap((series) => (
        series.data
          .filter((point) => (
            point.x instanceof Date &&
            !Number.isNaN(point.x.getTime()) &&
            typeof point.y === "number" &&
            Number.isFinite(point.y)
          ))
          .map((point) => ({
            ...point,
            seriesName: series.id,
            spaceName: series.spaceName,
          }))
      ))
      .sort((a, b) => b.x.getTime() - a.x.getTime())[0]

    return latestPoint || null
  }, [filteredLineData])

  const latestStatus = latestReading == null
    ? null
    : getComfortStatus(latestReading.y)
  const latestColor = latestReading == null
    ? METRIC_COMFORT_COLORS.comfort
    : getComfortColor(latestReading.y)
  const latestTag = latestStatus === "comfort"
    ? "Normal"
    : latestStatus === "caution"
      ? "Caution"
      : latestStatus === "outside"
        ? "Out of range"
        : "No data"

  useEffect(() => {
    setSelectedFloor(METRIC_FILTER_ALL)
    setSelectedSpace(METRIC_FILTER_ALL)
    setSelectedDate(todayIsoDate())
  }, [selectedCategoryKey])

  useEffect(() => {
    if (
      selectedFloor !== METRIC_FILTER_ALL &&
      !floorOptions.includes(selectedFloor)
    ) {
      setSelectedFloor(METRIC_FILTER_ALL)
    }
  }, [floorOptions, selectedFloor])

  useEffect(() => {
    if (
      selectedSpace !== METRIC_FILTER_ALL &&
      !spaceOptions.includes(selectedSpace)
    ) {
      setSelectedSpace(METRIC_FILTER_ALL)
    }
  }, [spaceOptions, selectedSpace])

  useEffect(() => {
    if (selectedDate === METRIC_FILTER_ALL) return
    if (dateOptions.includes(selectedDate)) return
    if (dateOptions.length === 0) {
      setSelectedDate(todayIsoDate())
      return
    }
    const today = todayIsoDate()
    setSelectedDate(dateOptions.includes(today) ? today : dateOptions[dateOptions.length - 1])
  }, [dateOptions, selectedDate])

  function getComfortStatus(value) {
    if (selectedCategory.comfort.isComfort(value)) return "comfort"
    if (selectedCategory.comfort.isCaution(value)) return "caution"
    return "outside"
  }

  function getComfortColor(value) {
    return METRIC_COMFORT_COLORS[getComfortStatus(value)]
  }

  const getPointSeriesColor = (point) => {
    const legendItem = legendItems.find((item) => item.id === point?.serieId)
    return legendItem?.color || point?.serieColor || METRIC_LINE_COLORS[0]
  }

  const renderTooltip = ({ point }) => {
    const series = filteredLineData.find((item) => item.id === point.serieId)
    const rawDate = point.data.x instanceof Date ? point.data.x : new Date(point.data.x)
    const timestamp = Number.isNaN(rawDate.getTime())
      ? String(point.data.xFormatted || point.data.x || "")
      : rawDate.toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    const formattedReading = typeof point.data.y === "number"
      ? Number(point.data.y.toFixed(2)).toString()
      : String(point.data.yFormatted || "")
    const value = `${formattedReading}${series?.unit || "%"}`

    return (
      <Box sx={styles.tooltip}>
        <Typography sx={styles.tooltipTitle}>
          {series?.id || point.serieId}
        </Typography>
        {series?.spaceName ? (
          <Typography sx={styles.tooltipText}>
            Area: {series.spaceName}
          </Typography>
        ) : null}
        <Typography sx={styles.tooltipValue}>
          {value}
        </Typography>
        <Typography sx={styles.tooltipText}>
          This reading is the {selectedCategory.tooltipDescription} measured by this sensor at {timestamp}.
        </Typography>
      </Box>
    )
  }

  const renderComfortColoredAreas = ({ series, xScale, yScale, innerHeight }) => {
    if (!Array.isArray(series) || typeof xScale !== "function" || typeof yScale !== "function") {
      return null
    }

    return (
      <g>
        {series.flatMap((serie) => {
          const data = Array.isArray(serie.data) ? serie.data : []
          if (data.length < 2) return []

          return data.slice(0, -1).map((point, index) => {
            const nextPoint = data[index + 1]
            const y0 = point?.data?.y
            const y1 = nextPoint?.data?.y
            if (typeof y0 !== "number" || typeof y1 !== "number") return null

            const x0 = xScale(point.data.x)
            const x1 = xScale(nextPoint.data.x)
            const yStart = yScale(y0)
            const yEnd = yScale(y1)
            const midValue = (y0 + y1) / 2

            return (
              <polygon
                key={`${serie.id}-area-${index}`}
                points={`${x0},${innerHeight} ${x0},${yStart} ${x1},${yEnd} ${x1},${innerHeight}`}
                fill={getComfortColor(midValue)}
                opacity={0.14}
              />
            )
          })
        })}
      </g>
    )
  }

  const renderComfortColoredLines = ({ series, xScale, yScale }) => {
    if (!Array.isArray(series) || typeof xScale !== "function" || typeof yScale !== "function") {
      return null
    }

    return (
      <g>
        {series.flatMap((serie) => {
          const data = Array.isArray(serie.data) ? serie.data : []
          if (data.length < 2) return []

          return data.slice(0, -1).map((point, index) => {
            const nextPoint = data[index + 1]
            const y0 = point?.data?.y
            const y1 = nextPoint?.data?.y
            if (typeof y0 !== "number" || typeof y1 !== "number") return null

            const midValue = (y0 + y1) / 2

            return (
              <line
                key={`${serie.id}-line-${index}`}
                x1={xScale(point.data.x)}
                y1={yScale(y0)}
                x2={xScale(nextPoint.data.x)}
                y2={yScale(y1)}
                stroke={getComfortColor(midValue)}
                strokeWidth={2}
                strokeLinecap="round"
              />
            )
          })
        })}
      </g>
    )
  }

  if (!isLoading && lineData.length === 0) {
    return null
  }

  return (
    <Box sx={styles.card}>
      <Box sx={styles.header}>
        <Box sx={styles.headerText}>
          <Typography component="h4" sx={styles.title}>
            Dashboard Overview
          </Typography>
          <Typography component="p" sx={styles.subtitle}>
            {dateSubtitle}
          </Typography>
        </Box>
      </Box>

      <Box sx={styles.content}>
        <Box sx={styles.controlsPanel}>
          <FormControl size="small" sx={styles.controlGroup}>
            <Typography
              component="label"
              htmlFor="iaq-category-select"
              sx={styles.controlLabel}
            >
              Category
            </Typography>
            <Select
              id="iaq-category-select"
              value={selectedCategoryKey}
              onChange={(event) => onCategoryChange(event.target.value)}
              sx={styles.select}
            >
              {Object.values(categories).map((category) => (
                <MenuItem key={category.key} value={category.key}>
                  {category?.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl size="small" sx={styles.controlGroup}>
            <Typography
              component="label"
              htmlFor="iaq-floor-select"
              sx={styles.controlLabel}
            >
              Floor
            </Typography>
            <Select
              id="iaq-floor-select"
              value={selectedFloor}
              onChange={(event) => {
                setSelectedFloor(event.target.value)
                setSelectedSpace(METRIC_FILTER_ALL)
              }}
              sx={styles.select}
            >
              <MenuItem value={METRIC_FILTER_ALL}>All floors</MenuItem>
              {floorOptions.map((floor) => (
                <MenuItem key={floor} value={floor}>
                  {floor}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl size="small" sx={styles.controlGroup}>
            <Typography
              component="label"
              htmlFor="iaq-space-select"
              sx={styles.controlLabel}
            >
              Space
            </Typography>
            <Select
              id="iaq-space-select"
              value={selectedSpace}
              onChange={(event) => {
                setSelectedSpace(event.target.value)
              }}
              sx={styles.select}
            >
              <MenuItem value={METRIC_FILTER_ALL}>All spaces</MenuItem>
              {spaceOptions.map((space) => (
                <MenuItem key={space} value={space}>
                  {space}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl size="small" sx={styles.controlGroup}>
            <Typography
              component="label"
              htmlFor="iaq-date-select"
              sx={styles.controlLabel}
            >
              Date
            </Typography>
            <Select
              id="iaq-date-select"
              value={selectedDate}
              onChange={(event) => setSelectedDate(event.target.value)}
              sx={styles.select}
            >
              <MenuItem value={METRIC_FILTER_ALL}>All dates</MenuItem>
              {dateOptions.map((date) => (
                <MenuItem key={date} value={date}>
                  {date}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <Box sx={styles.latestReadingPanel}>
            <Box sx={styles.progressTrack}>
              <Box
                sx={{
                  ...styles.progressFill,
                  height: `${Math.max(0, Math.min(100, ((latestReading?.y || 0) / selectedCategory?.progressMax) * 100))}%`,
                  backgroundColor: latestColor,
                }}
              />
            </Box>
            <Box sx={styles.latestReadingTextBlock}>
              <Box
                component="span"
                sx={{
                  ...styles.rangeTag,
                  backgroundColor: latestColor,
                }}
              >
                {latestTag}
              </Box>
              <Typography sx={styles.latestReadingValue}>
                {latestReading == null ? "--" : `${Math.round(latestReading.y)}${selectedCategory?.unit}`}
              </Typography>
              <Typography sx={styles.latestReadingLabel}>
                Latest {selectedCategory?.label.toLowerCase()} reading for the current filters
              </Typography>
            </Box>
          </Box>
        </Box>

        <Box sx={styles.chartPanel}>
          <Box sx={styles.chartBody}>
            {isLoading ? (
              <Box sx={styles.chartLoader}>
                <CircularProgress size={40} sx={{ color: "#C71784" }} />
                <Typography component="p" sx={styles.subtitle}>
                  Loading {selectedCategory?.label.toLowerCase()} data...
                </Typography>
              </Box>
            ) : (
              <ResponsiveLine
                data={filteredLineData}
                theme={METRIC_CHART_THEME}
                colors={METRIC_LINE_COLORS}
                margin={{ top: 16, right: 24, bottom: 56, left: 56 }}
                xScale={{
                  type: "time",
                  format: "native",
                  precision: "minute",
                }}
                xFormat="time:%b %d %H:%M"
                yScale={{ type: "linear", min: 0, max: selectedCategory?.progressMax, stacked: false }}
                axisBottom={{
                  format: "%H:%M",
                  tickRotation: 0,
                  tickSize: 4,
                  tickPadding: 10,
                  legend: "Time",
                  legendOffset: 46,
                  legendPosition: "middle",
                }}
                axisLeft={{
                  tickSize: 4,
                  tickPadding: 6,
                  legend: selectedCategory?.axisLabel,
                  legendOffset: -46,
                  legendPosition: "middle",
                }}
                pointSize={3}
                pointColor={getPointSeriesColor}
                pointBorderWidth={1}
                pointBorderColor={getPointSeriesColor}
                useMesh
                enableSlices={false}
                enableArea={false}
                curve="monotoneX"
                tooltip={renderTooltip}
                layers={[
                  "grid",
                  "markers",
                  "axes",
                  renderComfortColoredAreas,
                  "crosshair",
                  renderComfortColoredLines,
                  "points",
                  "slices",
                  "mesh",
                  "legends",
                ]}
                legends={[]}
              />
            )}
          </Box>
          <Box sx={styles.comfortLegend}>
            <Box sx={styles.comfortLegendItem}>
              <Box component="span" sx={{ ...styles.comfortLegendSwatch, backgroundColor: METRIC_COMFORT_COLORS.comfort }} />
              <span>Comfort: {selectedCategory?.comfort.normal}</span>
            </Box>
            <Box sx={styles.comfortLegendItem}>
              <Box component="span" sx={{ ...styles.comfortLegendSwatch, backgroundColor: METRIC_COMFORT_COLORS.caution }} />
              <span>Caution: {selectedCategory?.comfort.caution}</span>
            </Box>
            <Box sx={styles.comfortLegendItem}>
              <Box component="span" sx={{ ...styles.comfortLegendSwatch, backgroundColor: METRIC_COMFORT_COLORS.outside }} />
              <span>Outside comfort: {selectedCategory?.comfort.outside}</span>
            </Box>
          </Box>
          <Box sx={styles.chartLegend}>
            {legendItems.map((item) => (
              <Box key={item.id} sx={styles.chartLegendItem}>
                <Box
                  component="span"
                  sx={{
                    ...styles.chartLegendSwatch,
                    backgroundColor: item.color,
                  }}
                />
                <span>{item.id}</span>
              </Box>
            ))}
          </Box>
        </Box>
      </Box>
    </Box>
  )
}

export default MetricChart

