import React, { useEffect } from 'react'
import { createPortal } from 'react-dom'
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline'
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline'
import CloseIcon from '@mui/icons-material/Close'
import { Box, IconButton, Typography } from '@mui/material'

const VARIANT_STYLES = {
  success: {
    accent: '#2E7D32',
    background: '#F3FAF4',
    Icon: CheckCircleOutlineIcon,
  },
  error: {
    accent: '#C62828',
    background: '#FFF5F5',
    Icon: ErrorOutlineIcon,
  },
}

/**
 * Fixed top-right toast (success / error) — used after Knowledge Graph ticket create.
 *
 * @param {object} props
 * @param {boolean} props.open
 * @param {'success' | 'error'} [props.variant]
 * @param {string} [props.title]
 * @param {string} [props.message]
 * @param {string} [props.actionLabel]
 * @param {() => void} [props.onAction]
 * @param {() => void} props.onClose
 * @param {number} [props.autoHideDuration] — ms; 0 disables auto-hide
 */
export default function AppToast({
  open,
  variant = 'success',
  title,
  message,
  actionLabel,
  onAction,
  onClose,
  autoHideDuration = 8000,
}) {
  useEffect(() => {
    if (!open || !autoHideDuration) return undefined
    const timer = window.setTimeout(() => onClose?.(), autoHideDuration)
    return () => window.clearTimeout(timer)
  }, [open, autoHideDuration, onClose])

  if (!open || typeof document === 'undefined') return null

  const style = VARIANT_STYLES[variant] ?? VARIANT_STYLES.success
  const Icon = style.Icon
  const resolvedTitle = title ?? (variant === 'error' ? 'Error' : 'Success')

  return createPortal(
    <Box
      role="status"
      aria-live="polite"
      sx={{
        position: 'fixed',
        top: { xs: 64, sm: 72 },
        right: { xs: 12, sm: 24 },
        zIndex: 1600,
        width: 'min(360px, calc(100vw - 24px))',
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'stretch',
        borderRadius: '4px',
        overflow: 'hidden',
        bgcolor: style.background,
        boxShadow: '0 4px 16px rgba(0, 0, 0, 0.12)',
        border: '1px solid rgba(0, 0, 0, 0.06)',
      }}
    >
      <Box sx={{ width: 4, flexShrink: 0, bgcolor: style.accent }} aria-hidden="true" />
      <Box sx={{ flex: 1, minWidth: 0, py: 1.25, pl: 1.5, pr: 0.5 }}>
        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
          <Icon sx={{ color: style.accent, fontSize: 22, mt: 0.15, flexShrink: 0 }} aria-hidden="true" />
          <Box sx={{ flex: 1, minWidth: 0, pr: 3 }}>
            <Typography
              component="p"
              sx={{
                m: 0,
                fontFamily: 'Inter, system-ui, sans-serif',
                fontWeight: 700,
                fontSize: 14,
                lineHeight: 1.35,
                color: style.accent,
              }}
            >
              {resolvedTitle}
            </Typography>
            {message ? (
              <Typography
                component="p"
                sx={{
                  m: 0,
                  mt: 0.5,
                  fontFamily: 'Inter, system-ui, sans-serif',
                  fontWeight: 400,
                  fontSize: 13,
                  lineHeight: 1.45,
                  color: 'rgba(0, 0, 0, 0.87)',
                }}
              >
                {message}
              </Typography>
            ) : null}
            {actionLabel && onAction ? (
              <Box
                component="button"
                type="button"
                onClick={onAction}
                sx={{
                  mt: 1,
                  p: 0,
                  border: 'none',
                  background: 'none',
                  cursor: 'pointer',
                  fontFamily: 'Inter, system-ui, sans-serif',
                  fontWeight: 600,
                  fontSize: 13,
                  color: style.accent,
                  textDecoration: 'underline',
                  textUnderlineOffset: '2px',
                  '&:hover': { opacity: 0.85 },
                }}
              >
                {actionLabel}
              </Box>
            ) : null}
          </Box>
        </Box>
      </Box>
      <IconButton
        size="small"
        onClick={onClose}
        aria-label="Dismiss notification"
        sx={{
          alignSelf: 'flex-start',
          mt: 0.5,
          mr: 0.25,
          color: 'rgba(0, 0, 0, 0.45)',
        }}
      >
        <CloseIcon sx={{ fontSize: 18 }} />
      </IconButton>
    </Box>,
    document.body
  )
}
