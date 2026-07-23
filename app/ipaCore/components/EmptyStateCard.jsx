import React from 'react'
import { Box, Typography } from '@mui/material'

const styles = {
  card: {
    width: '100%',
    padding: '24px',
    borderRadius: '8px',
    border: '1px solid #EBEBEB',
    boxSizing: 'border-box',
  },
  inner: {
    margin: 'auto',
    textAlign: 'center',
  },
  icon: {
    fontSize: '20px',
    marginBottom: '10px',
    display: 'block',
  },
  heading: {
    fontSize: '14px',
    fontWeight: 700,
    color: '#1D1D1D',
  },
  body: {
    fontSize: '14px',
    fontWeight: 400,
    color: '#5D5D5D',
    marginTop: '8px',
  },
  bodyLast: {
    fontSize: '14px',
    fontWeight: 400,
    color: '#5D5D5D',
    marginBottom: '8px',
  },
  actionButton: {
    color: '#DF158C',
    fontSize: '14px',
    fontWeight: 600,
    cursor: 'pointer',
    border: 'none',
    background: 'none',
    padding: 0,
    font: 'inherit',
  },
}

/**
 * Centered empty-state panel (card border, icon, title, lines, optional CTA).
 * @param {object} [props]
 * @param {string} props.title
 * @param {string[]} [props.lines]
 * @param {string} [props.iconClassName]
 * @param {object} [props.iconSx] MUI sx merged onto the icon Box
 * @param {string} [props.actionLabel]
 * @param {() => void} [props.onAction]
 * @param {object|object[]} [props.containerSx] merged into card sx
 */
const EmptyStateCard = ({
  title,
  lines = [],
  iconClassName = 'fas fa-check-circle',
  iconSx = {},
  actionLabel,
  onAction,
  containerSx,
}) => {
  const showAction =
    typeof actionLabel === 'string' &&
    actionLabel.trim() !== '' &&
    typeof onAction === 'function'
  const lastIndex = lines.length - 1

  return (
    <Box sx={containerSx ? [styles.card, containerSx] : styles.card}>
      <Box sx={styles.inner}>
        <Box
          component="i"
          className={iconClassName}
          aria-hidden
          sx={{ ...styles.icon, ...iconSx }}
        />
        <Typography component="p" variant="subtitle1" sx={styles.heading}>
          {title}
        </Typography>
        {lines.map((text, i) => {
          const isLast = i === lastIndex
          const sx =
            isLast && showAction ? styles.bodyLast : styles.body
          return (
            <Typography key={i} component="p" variant="subtitle1" sx={sx}>
              {text}
            </Typography>
          )
        })}
        {showAction ? (
          <button
            type="button"
            style={styles.actionButton}
            onClick={onAction}
          >
            {actionLabel}
          </button>
        ) : null}
      </Box>
    </Box>
  )
}

export default EmptyStateCard
