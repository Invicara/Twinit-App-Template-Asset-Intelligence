import React from 'react'
import Box from '@mui/material/Box'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import CircularProgress from '@mui/material/CircularProgress'
import Divider from '@mui/material/Divider'
import Typography from '@mui/material/Typography'

/** Matches Alert info / Body-2 field labels */
const labelSx = {
  fontFamily: 'Inter, system-ui, sans-serif',
  fontWeight: 400,
  fontSize: 12,
  lineHeight: '20px',
  letterSpacing: 0,
  color: 'rgba(0, 0, 0, 0.6)',
  display: 'flex',
  alignItems: 'center',
}

const valueSx = {
  fontFamily: 'Inter, system-ui, sans-serif',
  fontWeight: 400,
  fontSize: 14,
  lineHeight: '22px',
  letterSpacing: 0,
  color: 'rgba(0, 0, 0, 0.87)',
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
}

const dividerSx = {
  borderColor: '#eeeeee',
  my: 0,
  mt: '6px',
  mb: '4px',
}

function FieldRow({ label, children }) {
  return (
    <Box>
      <Typography component="div" sx={{ ...labelSx, mb: '2px' }}>
        {label}
      </Typography>
      <Typography component="div" sx={valueSx}>
        {children}
      </Typography>
    </Box>
  )
}

/**
 * Generic MUI panel: header + label/value rows with the same typography and dividers as Alert info (no footer actions).
 *
 * @param {object} props
 * @param {string} props.title — card heading
 * @param {{ label: string, value: string }[]} props.rows
 * @param {boolean} [props.loading] — when true, show a centered spinner instead of rows (title still shown)
 * @param {boolean} [props.constrainListHeight] — when true (default), the readings list is max-height and scrolls; set false in scrollable parents (e.g. alert summary dialog) so the dialog body scrolls instead
 */
export default function ReadingsInfoPanel({ title, rows = [], loading = false, constrainListHeight = true }) {
  if (!loading && !rows.length) return null

  return (
    <Card
      variant="outlined"
      square
      sx={{
        borderRadius: 0,
        bgcolor: '#fff',
        borderColor: '#e0e0e0',
        boxShadow: 'none',
        height: constrainListHeight ? '100%' : 'auto',
      }}
    >
      <CardContent sx={{ py: 1.25, px: 1.5, '&:last-child': { pb: 1.25 } }}>
        <Typography
          component="h3"
          sx={{
            m: 0,
            fontFamily: 'Inter, system-ui, sans-serif',
            fontWeight: 700,
            fontSize: 16,
            lineHeight: '22px',
            letterSpacing: 0,
            color: '#000',
          }}
        >
          {title}
        </Typography>
        <Divider sx={{ ...dividerSx, mt: '8px', mb: '6px' }} />
        {loading ? (
          <Box
            sx={{
              minHeight: 200,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 1.25,
              py: 2,
            }}
          >
            <CircularProgress size={36} thickness={5} sx={{ color: '#c71784' }} />
            <Typography
              component="p"
              sx={{
                m: 0,
                fontFamily: 'Inter, system-ui, sans-serif',
                fontSize: 13,
                lineHeight: 1.4,
                color: 'rgba(0, 0, 0, 0.55)',
                textAlign: 'center',
              }}
            >
              Retrieving recent readings
            </Typography>
          </Box>
        ) : (
          <Box
            sx={
              constrainListHeight
                ? { maxHeight: 'min(52vh, 420px)', overflowY: 'auto', pr: 0.25 }
                : { overflow: 'visible', pr: 0.25 }
            }
          >
            {rows.map((row, i) => (
              <React.Fragment key={`${row.label}-${i}`}>
                {i > 0 ? <Divider sx={dividerSx} /> : null}
                <FieldRow label={row.label}>{row.value}</FieldRow>
              </React.Fragment>
            ))}
          </Box>
        )}
      </CardContent>
    </Card>
  )
}
