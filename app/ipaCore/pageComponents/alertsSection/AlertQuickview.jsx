import React from 'react'
import { Box } from '@mui/material'
import { useHistory } from 'react-router-dom'

const styles = {
  root: {
    boxSizing: 'border-box',
    flex: '1 1 0',
    minWidth: 0,
    alignSelf: 'stretch',
    minHeight: '160px',
    border: '1px solid #EBEBEB',
    borderRadius: '8px',
    backgroundColor: 'white',
  },
  content: {
    margin: '40px',
    backgroundColor: 'white',
    display: 'flex',
    justifyContent: 'space-between',
  },
  contentLeft: {
    display: 'flex', 
  },
  contentLeftInfo: {
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    marginLeft: '10px',
    color: '#1D1D1D',
    fontWeight: '700'
  },
  showAllButton: {
    color: '#DF158C',
    backgroundColor: 'white',
    border: 'none',
    cursor: 'pointer',
    display: 'flex', 
    alignItems: 'flex-start',
  }
}

const AlertQuickview = ({title, alerts, icon, action}) => {
  const history = useHistory()

  return (
    <Box sx={styles.root}>
        <Box sx={styles.content}>
            <Box sx={styles.contentLeft}>
                <img  src={`/icons/${icon}.svg`} alt="archive-icon" />
                <Box sx={styles.contentLeftInfo}>
                    <p style={{fontSize: '18px'}}>{title}</p>
                    <p style={{fontSize: '30px'}}>{alerts.length}</p>
                </Box>
                
            </Box>
            <button type="button" style={styles.showAllButton} onClick={() => history.push({
              pathname: "/allAlerts",
              state: {
                filter: action
              }
            })}>View all</button>
        </Box>
    </Box>
  )
}

export default AlertQuickview
