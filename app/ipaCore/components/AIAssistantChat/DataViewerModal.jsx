/*
 * DataViewerModal.jsx
 *
 * MUI Dialog wrapper that opens the LiveSeedDataViewerComponent as a
 * full-width modal overlay, triggered by the storage icon button in
 * the AIAssistantChat header.
 *
 */

import React from 'react'
import { Dialog, DialogContent, IconButton, Box, Typography } from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import StorageIcon from '@mui/icons-material/Storage'
import LiveSeedDataViewerComponent from './LiveSeedDataViewerComponent'
import './DataViewerModal.scss'

// DataViewerModal: Renders the LiveSeedDataViewerComponent inside a Dialog, controlled by open/onClose props
const DataViewerModal = ({ open, onClose }) => {
  if (!open) return null

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="lg"
      fullWidth
      sx={{ zIndex: 10002 }}
      PaperProps={{ className: 'data-viewer-modal__paper' }}
    >
      <Box className="data-viewer-modal__header">
        <Box className="data-viewer-modal__header-left">
          <StorageIcon className="data-viewer-modal__header-icon" />
          <Typography className="data-viewer-modal__header-title">
            Live Data Viewer
          </Typography>
        </Box>
        <IconButton size="small" onClick={onClose} className="data-viewer-modal__close-btn">
          <CloseIcon fontSize="small" />
        </IconButton>
      </Box>
      <DialogContent className="data-viewer-modal__content">
        <LiveSeedDataViewerComponent />
      </DialogContent>
    </Dialog>
  )
}

export default DataViewerModal