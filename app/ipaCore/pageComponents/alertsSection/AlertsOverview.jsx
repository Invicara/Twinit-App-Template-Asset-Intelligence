import React, { useState } from 'react'
import { Box } from '@mui/material'
import { useSelector } from "react-redux"

import { getAllAlerts, getAllTodaysAlerts, selectAcknowledgedAlerts } from "../../redux/alerts"
import AlertQuickview from './AlertQuickview'
import TimeDropdown from '../../components/misc/TimeDropdown'
import AlertDurationBarChart from './AlertDurationBarChart'
import AlertsUnifiedBarChart from './AlertsUnifiedBarChart'
import { ALERT_CHART_VARIANTS } from './alertChartData'

const DATE_PICKER_OPTIONS = [
  'last 24 hours',
  'last 2 days',
  'last 7 days',
  'last 15 days',
  'last 30 days',
  'last 3 months',
  'last 6 months',
]

const styles = {
  root: {
    boxSizing: 'border-box',
    width: '100%',
    maxWidth: '100%',
    my: '40px',
    px: '5%',
  },
  title: {
    color: '#1D1D1D',
    fontSize: '2.25rem',
    margin: 0,
  },
  alertsContainer: {
    display: 'flex',
    gap: '24px',
    marginTop: '24px',
    width: '100%',
    minWidth: 0,
  },
  chartContainer: {
    marginTop: '24px',
    border: '1px solid #EBEBEB',
    borderRadius: '8px',
    backgroundColor: 'white',
    padding: '24px',
    display: 'flex',
    flexDirection: 'column',
    height: {
      xs: '420px',
      sm: '500px',
      md: '620px',
      lg: '68vh',
    },
  },
  chartHeaderRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 2,
  },
  chartTitle: {
    fontSize: '16px',
    fontWeight: 700,
    color: '#1D1D1D',
    m: 0,
  },
  chartSubtitle: {
    fontSize: '14px',
    fontWeight: 400,
    color: '#5D5D5D',
    m: 0,
    mt: 1,
  },
  secondaryChartContainer: {
    border: '1px solid #EBEBEB',
    borderRadius: '8px',
    backgroundColor: 'white',
    padding: '24px',
    display: 'flex',
    flexDirection: 'column',
    height: {
      xs: '380px',
      sm: '430px',
      md: '460px',
      lg: '500px',
    },
  },
  secondaryChartsGrid: {
    marginTop: '24px',
    display: 'grid',
    gridTemplateColumns: {
      xs: '1fr',
      lg: '1fr 1fr',
    },
    gap: '24px',
  },
}

const AlertsOverview = () => {
  const [selectedTimeOption, setSelectedTimeOption] = useState('last 3 months')

  const allAlerts = useSelector(getAllAlerts)
  const acknowledgedAlerts = useSelector(selectAcknowledgedAlerts)
  const todaysAlerts = useSelector(getAllTodaysAlerts)

  return (
    <Box sx={styles.root}>
      <Box component="h1" sx={styles.title}>
        Alerts Overview
      </Box>
      <Box sx={styles.alertsContainer}>
        <AlertQuickview title="All Alerts" alerts={allAlerts} icon="alert-archive" />
        <AlertQuickview title="Today's Alerts" alerts={todaysAlerts} icon="alert-calendar" action="Last 24 hours"/>
        <AlertQuickview title="Watched Alerts" alerts={acknowledgedAlerts} icon="alert-watched" action="watched"/>
      </Box>

      <Box sx={styles.chartContainer}>
        <Box sx={styles.chartHeaderRow}>
          <Box>
            <Box component="h2" sx={styles.chartTitle}>
              Alert Active Duration
            </Box>
            <Box component="p" sx={styles.chartSubtitle}>
              {`Showing total active alert hours for the ${selectedTimeOption}`}
            </Box>
          </Box>

          <TimeDropdown
            dateOptions={DATE_PICKER_OPTIONS}
            selectedTimeOption={selectedTimeOption}
            setSelectedTimeOption={setSelectedTimeOption}
          />
        </Box>
        <AlertDurationBarChart alerts={allAlerts} selectedTimeOption={selectedTimeOption} />
      </Box>

      <Box sx={styles.secondaryChartsGrid}>
        <Box sx={styles.secondaryChartContainer}>
          <Box sx={styles.chartHeaderRow}>
            <Box>
              <Box component="h2" sx={styles.chartTitle}>
                Top Alert Equipment
              </Box>
              <Box component="p" sx={styles.chartSubtitle}>
                {`Most frequent alert equipment for the ${selectedTimeOption}`}
              </Box>
            </Box>
          </Box>
          <AlertsUnifiedBarChart
            alerts={allAlerts}
            selectedTimeOption={selectedTimeOption}
            variant={ALERT_CHART_VARIANTS.TOP_EQUIPMENT}
          />
        </Box>

        <Box sx={styles.secondaryChartContainer}>
          <Box sx={styles.chartHeaderRow}>
            <Box>
              <Box component="h2" sx={styles.chartTitle}>
                Top Alert Days
              </Box>
              <Box component="p" sx={styles.chartSubtitle}>
                {`Days with highest alert volume for the ${selectedTimeOption}`}
              </Box>
            </Box>
          </Box>
          <AlertsUnifiedBarChart
            alerts={allAlerts}
            selectedTimeOption={selectedTimeOption}
            variant={ALERT_CHART_VARIANTS.TOP_DAYS}
          />
        </Box>
      </Box>
    </Box>
  )
}

export default AlertsOverview
