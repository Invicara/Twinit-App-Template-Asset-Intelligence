import React, { useMemo } from 'react'
import { Box } from '@mui/material'
import { ResponsiveBar } from '@nivo/bar'

import { ALERT_CHART_VARIANTS, buildAlertChartData } from './alertChartData'

const styles = {
  emptyState: {
    mt: 4,
    mb: 0,
    color: '#5D5D5D',
  },
  chartWrap: {
    height: '100%',
    minHeight: 0,
    flex: 1,
    mt: 2,
  },
}

const CHART_CONFIG = {
  [ALERT_CHART_VARIANTS.DURATION_BY_DAY]: {
    color: '#DF158C',
    axisBottomLegend: 'Day',
    axisLeftLegend: 'Active Hours',
    layout: 'vertical',
    indexBy: 'label',
    margin: { top: 12, right: 20, bottom: 70, left: 70 },
    padding: 0.35,
  },
  [ALERT_CHART_VARIANTS.TOP_EQUIPMENT]: {
    color: '#3B91C5',
    axisBottomLegend: 'Alert Count',
    axisLeftLegend: '',
    layout: 'horizontal',
    indexBy: 'label',
    margin: { top: 8, right: 20, bottom: 64, left: 220 },
    padding: 0.35,
  },
  [ALERT_CHART_VARIANTS.TOP_DAYS]: {
    color: '#FFAE51',
    axisBottomLegend: 'Alert Count',
    axisLeftLegend: '',
    layout: 'horizontal',
    indexBy: 'label',
    margin: { top: 8, right: 20, bottom: 64, left: 150 },
    padding: 0.35,
  },
}

const AlertsUnifiedBarChart = ({
  alerts = [],
  selectedTimeOption,
  variant = ALERT_CHART_VARIANTS.DURATION_BY_DAY,
}) => {
  const data = useMemo(
    () => buildAlertChartData(alerts, selectedTimeOption, variant),
    [alerts, selectedTimeOption, variant]
  )

  const config = CHART_CONFIG[variant] || CHART_CONFIG[ALERT_CHART_VARIANTS.DURATION_BY_DAY]

  if (!data.length) {
    return (
      <Box component="p" sx={styles.emptyState}>
        No chart data available for the selected timeframe.
      </Box>
    )
  }

  return (
    <Box sx={styles.chartWrap}>
      <ResponsiveBar
        data={data}
        keys={['value']}
        indexBy={config.indexBy}
        layout={config.layout}
        margin={config.margin}
        padding={config.padding}
        colors={[config.color]}
        borderRadius={4}
        axisBottom={{
          tickSize: 4,
          tickPadding: 6,
          legend: config.axisBottomLegend,
          legendOffset: 44,
          legendPosition: 'middle',
        }}
        axisLeft={{
          tickSize: 0,
          tickPadding: 8,
          legend: config.axisLeftLegend,
          legendOffset: -56,
          legendPosition: 'middle',
        }}
        enableLabel
        label={(bar) => `${bar.value}`}
        labelSkipWidth={12}
        labelSkipHeight={12}
        tooltip={({ data: barData, value }) => (
          <div style={{ background: '#fff', border: '1px solid #ddd', borderRadius: 6, padding: 8 }}>
            <div style={{ fontWeight: 700 }}>{barData.label}</div>
            <div>{`Value: ${value}`}</div>
          </div>
        )}
        role="application"
        ariaLabel="Unified alerts bar chart"
      />
    </Box>
  )
}

export default AlertsUnifiedBarChart
