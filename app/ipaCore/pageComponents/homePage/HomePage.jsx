import React, { useState, useEffect, useRef } from "react";
import { useHistory } from "react-router-dom";
import {
  Box,
  Typography,
  LinearProgress,
} from "@mui/material";
import { useDispatch, useSelector } from "react-redux"

import {getAlertLatestSparkTsVal, getAlerts} from "../utils/AIServices/AlertService"
import {
  aggregateTicketStatusForAlert,
  findRepresentativeTicketRowForAlert,
  getTickets,
} from "../../../services/ticketService"
import {
  getAllTodaysAlerts,
  getTodaysAlertsLoading,
  setAlertsData,
  setTodaysAlertsData,
  setTodaysAlertsLoading,
} from "../../redux/alerts"
import AlertCard from "../alertsSection/AlertCard";
import EmptyStateCard from "../../components/EmptyStateCard";
import MetricChart from "./MetricChart";
import {
  fetchMetricChartData,
  loadMetricSetupConfig,
} from "../../../services/metricSetupService"
import "./HomePage.scss";


const HOME_CAROUSEL_CARD_HEIGHT = "200px";

const styles = {
  loadingProgress: {
    width: "100%",
    flexShrink: 0,
    height: 10,
    borderRadius: 0,
    backgroundColor: "#C71784",
    "& .MuiLinearProgress-bar": {
      backgroundColor: "#FCE8F3",
    },
  },
  mainContainer: {
    margin: {
      xs: "16px 16px",
      sm: "24px 24px",
      md: "32px 48px",
      lg: "32px 100px",
    }
  },
  titleContainer: {
    marginBottom: "16px",
    display: "flex",
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: 16,
    rowGap: 8,
  },
  titleBlock: {
    flex: "1 1 auto",
    minWidth: 0,
  },
  titleActions: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: "12px",
    marginLeft: "auto",
  },
  viewAllButton: {
    color: "#DF158C",
    fontSize: "14px",
    fontWeight: 600,
    cursor: "pointer",
    border: "none",
    background: "none",
    padding: 0,
    font: "inherit",
  },
  chartContainerTitle: {
    color: "#1D1D1D",
    fontSize: "1.25rem",
    fontWeight: 600,
    marginBottom: "16px",
    marginTop: "64px",
  },
  title: {
    color: "#1D1D1D",
    fontSize: { xs: "1.25rem", sm: "1.5rem" },
    marginBottom: '10px'
  },
  subTitle: {
    color: "#5D5D5D",
    fontSize: "0.875rem",
    fontWeight: 400,
    lineHeight: 1.4,
  },
  alertCarouselBlock: {
    display: "flex",
    flexDirection: "column",
    width: "100%",
  },
  alertCarouselArea: {
    width: "100%",
    height: "auto",
    flexShrink: 0,
    boxSizing: "border-box",
  },
  alertRow: {
    display: "flex",
    flexDirection: "row",
    flexWrap: "nowrap",
    alignItems: "stretch",
    gap: "16px",
    width: "100%",
    height: HOME_CAROUSEL_CARD_HEIGHT,
    overflowX: "auto",
    overflowY: "hidden",
    WebkitOverflowScrolling: "touch",
  },
  alertItem: {
    boxSizing: "border-box",
    flex: "0 0 auto",
    display: "flex",
    flexDirection: "column",
    alignSelf: "stretch",
    height: "100%",
    minHeight: HOME_CAROUSEL_CARD_HEIGHT,
    width: {
      xs: "min(100%, 300px)",
      sm: 320,
      md: 360,
      lg: 500,
      xl: 500,
    },
    maxWidth: "100%",
  },
  alertContainer: {
    boxSizing: "border-box",
    width: "100%",
    height: "100%",
    minHeight: HOME_CAROUSEL_CARD_HEIGHT,
    maxHeight: HOME_CAROUSEL_CARD_HEIGHT,
    overflow: "hidden",
    border: "1px solid #EBEBEB",
    borderRadius: "4px",
    padding: "16px",
    margin: 0,
    display: "flex",
    flexDirection: "column",
  },
  paginationRow: {
    display: "flex",
    justifyContent: "center",
    gap: "8px",
    marginTop: "8px",
    marginBottom: 0,
    flexShrink: 0,
  },
  paginationDotButton: {
    width: 10,
    height: 10,
    minWidth: 10,
    padding: 0,
    border: "none",
    borderRadius: "50%",
    cursor: "pointer",
    backgroundColor: "#C71784",
    transition: "opacity 0.3s",
    flexShrink: 0,
    "&:focus-visible": {
      outline: "2px solid #C71784",
      outlineOffset: "2px",
    },
  },
  paginationDotActive: {
    opacity: 1,
  },
  paginationDotInactive: {
    opacity: 0.3,
  },
};

const HomePage = ({ user }) => {
  const history = useHistory();
  const dispatch = useDispatch()
  const [pageCount, setPageCount] = useState(0)
  const [canScrollHorizontally, setCanScrollHorizontally] = useState(false)
  const [activePage, setActivePage] = useState(0)

  const todaysAlerts = useSelector(getAllTodaysAlerts)
  const alertsLoading = useSelector(getTodaysAlertsLoading)
  const [tickets, setTickets] = useState([])
  const [metricLineData, setMetricLineData] = useState([])
  const [metricDataCache, setMetricDataCache] = useState({})
  const [metricCategories, setMetricCategories] = useState(null)
  const [isMetricLoading, setIsMetricLoading] = useState(true)
  const [selectedMetricCategoryKey, setSelectedMetricCategoryKey] = useState("humidity")

  const containerRef = useRef(null)
  const initialMetricLoadStartedRef = useRef(false)
  const latestMetricRequestRef = useRef(0)

  const onLoadMetricChartData = async (category = selectedMetricCategoryKey) => {
    const requestId = latestMetricRequestRef.current + 1
    latestMetricRequestRef.current = requestId
    const cachedLineData = metricDataCache[category]

    setSelectedMetricCategoryKey(category)

    if (cachedLineData) {
      setMetricLineData(cachedLineData)
      setIsMetricLoading(false)
      return
    }

    setMetricLineData([])
    setIsMetricLoading(true)

    try {
      const { lineData } = await fetchMetricChartData(category)
      setMetricDataCache((currentCache) => ({
        ...currentCache,
        [category]: lineData,
      }))
      if (latestMetricRequestRef.current === requestId) {
        setMetricLineData(lineData)
      }
    } catch (error) {
      console.error("ERROR: Loading metric chart data", error)
    } finally {
      if (latestMetricRequestRef.current === requestId) {
        setIsMetricLoading(false)
      }
    }
  }

  const refreshTickets = async () => {
    try {
      const ticketRows = await getTickets()
      setTickets(Array.isArray(ticketRows) ? ticketRows : [])
    } catch (error) {
      console.error(error)
      setTickets([])
    }
  }

  useEffect(() => {
    let mounted = true

    async function initMetricSetup() {
      try {
        const { categories, defaultCategory } = await loadMetricSetupConfig()
        if (!mounted) return
        setMetricCategories(categories)
        const initialCategory = defaultCategory || "humidity"
        setSelectedMetricCategoryKey(initialCategory)
        if (initialMetricLoadStartedRef.current) return
        initialMetricLoadStartedRef.current = true
        onLoadMetricChartData(initialCategory)
      } catch (error) {
        console.error("ERROR: Loading metric setup config", error)
        if (mounted) setIsMetricLoading(false)
      }
    }

    initMetricSetup()

    return () => {
      mounted = false
    }
  }, [])

  useEffect(() => {
    let mounted = true

    async function fetchTodaysAlerts() {
      dispatch(setTodaysAlertsLoading(true))

      try {
        const [list, ticketRows] = await Promise.all([
          getAlerts().catch((e) => {
            console.error(e)
            return []
          }),
          getTickets().catch((e) => {
            console.error(e)
            return []
          }),
        ])
        if (!mounted) return

        const raw = Array.isArray(list) ? list : []
        const today = new Date().toISOString().split("T")[0]
        const todays = raw.filter((a) => a.sparkDate === today)

        dispatch(setAlertsData(raw))
        dispatch(setTodaysAlertsData(todays))
        setTickets(Array.isArray(ticketRows) ? ticketRows : [])
      } finally {
        if (mounted) {
          dispatch(setTodaysAlertsLoading(false))
        }
      }
    }

    fetchTodaysAlerts()

    return () => {
      mounted = false
    }
  }, [dispatch])

  useEffect(() => {
    const onFocus = () => {
      refreshTickets()
    }
    window.addEventListener("focus", onFocus)
    return () => window.removeEventListener("focus", onFocus)
  }, [])

  const scrollToPage = (pageIndex) => {
    const container = containerRef.current
    if (!container) return

    const { clientWidth, scrollWidth } = container
    const maxScroll = scrollWidth - clientWidth
    if (maxScroll <= 0) return

    const targetLeft = Math.min(
      pageIndex * clientWidth,
      maxScroll
    )
    container.scrollTo({
      left: targetLeft,
      behavior: "smooth",
    })
  }

  useEffect(() => {
    if (todaysAlerts.length === 0) {
      setCanScrollHorizontally(false)
      setPageCount(0)
      setActivePage(0)
      return
    }

    const container = containerRef.current
    if (!container) return

    const syncActivePage = () => {
      const cw = container.clientWidth
      const sw = container.scrollWidth
      const maxScroll = sw - cw
      if (maxScroll <= 1) {
        setActivePage(0)
        return
      }
      const pages = Math.max(1, Math.ceil(sw / cw))
      const last = pages - 1
      if (last <= 0) {
        setActivePage(0)
        return
      }
      const t = Math.min(1, Math.max(0, container.scrollLeft / maxScroll))
      setActivePage(Math.round(t * last))
    }

    const updateFromLayout = () => {
      const cw = container.clientWidth
      const sw = container.scrollWidth
      const maxScroll = sw - cw

      if (maxScroll <= 1) {
        setCanScrollHorizontally(false)
        setPageCount(0)
        setActivePage(0)
        return
      }

      setCanScrollHorizontally(true)
      setPageCount(Math.max(1, Math.ceil(sw / cw)))
      syncActivePage()
    }

    updateFromLayout()
    const ro = new ResizeObserver(() => {
      updateFromLayout()
    })
    ro.observe(container)
    container.addEventListener("scroll", syncActivePage, { passive: true })
    window.addEventListener("resize", updateFromLayout)

    return () => {
      ro.disconnect()
      container.removeEventListener("scroll", syncActivePage)
      window.removeEventListener("resize", updateFromLayout)
    }
  }, [todaysAlerts.length])

  return (
    <Box>
      {alertsLoading ? (
        <LinearProgress sx={styles.loadingProgress} />
      ) : null}

      <Box sx={styles.mainContainer}>
        <Box sx={styles.titleContainer}>
          {!alertsLoading && todaysAlerts.length > 0 ? 
          <>
            <Box sx={styles.titleBlock}>
              <Typography component="h3" variant="h3" sx={styles.title}>
                Home
              </Typography>
              <Typography
                component="p"
                variant="subtitle1"
                sx={styles.subTitle}
              >
              {`${todaysAlerts.length} alerts have been triggered today.`}
              </Typography>
            </Box>

            <Box sx={styles.titleActions}>
              <button
                type="button"
                style={styles.viewAllButton}
                onClick={() => history.push("/allAlerts")}
              >
                View All Alerts
              </button>
            </Box>
          </>
          : 
          <>
             <Box sx={styles.titleBlock}>
              <Typography component="h3" variant="h3" sx={styles.title}>
                Home
              </Typography>
              <Typography
                component="p"
                variant="subtitle1"
                sx={styles.subTitle}
                >
                  No alerts have been triggered today.
              </Typography>
            </Box>

            <EmptyStateCard
              title="No Alerts Today"
              lines={[
                'All systems are operating normally',
                "We'll notify you if anything needs attention.",
              ]}
              iconClassName="fas fa-check-circle"
              iconSx={{ color: '#1A8817' }}
              actionLabel="View Alert History"
              onAction={() => history.push("/allAlerts")}
            />
          </>
          }
        </Box>

        {todaysAlerts.length > 0 ? (
          <Box className="home-alert-carousel-block" sx={styles.alertCarouselBlock}>
            <Box className="home-alert-carousel" sx={styles.alertCarouselArea}>
              <Box
                ref={containerRef}
                className="home-alert-carousel__row"
                sx={styles.alertRow}
              >
                {todaysAlerts.map((alert, index) => (
                  <Box
                    key={
                      alert._id != null
                        ? `home-alert-${String(alert._id)}-${index}`
                        : `home-alert-idx-${index}`
                    }
                    className="home-alert-carousel__item"
                    sx={styles.alertItem}
                  >
                    <AlertCard
                      alert={alert}
                      user={user}
                      homeCarousel
                      containerStyle={styles.alertContainer}
                      latestSparkTsVal={getAlertLatestSparkTsVal(alert)}
                      linkedTicket={findRepresentativeTicketRowForAlert(alert, tickets)}
                      aggregateTicketStatus={aggregateTicketStatusForAlert(
                        alert,
                        tickets
                      )}
                    />
                  </Box>
                ))}
              </Box>
            </Box>

            {pageCount > 1 && canScrollHorizontally ? (
              <Box sx={styles.paginationRow}>
                {Array.from({ length: pageCount }).map((_, pageIndex) => (
                  <Box
                    key={pageIndex}
                    component="button"
                    type="button"
                    onClick={() => scrollToPage(pageIndex)}
                    aria-label={`Alert carousel page ${pageIndex + 1} of ${pageCount}`}
                    aria-current={activePage === pageIndex ? "true" : undefined}
                    sx={[
                      styles.paginationDotButton,
                      activePage === pageIndex
                        ? styles.paginationDotActive
                        : styles.paginationDotInactive,
                    ]}
                  />
                ))}
              </Box>
            ) : null}
          </Box>
        ) : null}

        <Typography component="p" sx={styles.chartContainerTitle}>
          Space Comfort and Wellness
        </Typography> 

        <MetricChart
          categories={metricCategories || {}}
          selectedCategoryKey={selectedMetricCategoryKey}
          lineData={metricLineData}
          isLoading={isMetricLoading}
          onCategoryChange={onLoadMetricChartData}
        />
      </Box>
    </Box>
  )
}

export default HomePage