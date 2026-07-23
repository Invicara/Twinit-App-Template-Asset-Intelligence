import React, { useState, useMemo } from "react"
import { TextField, InputAdornment, makeStyles, IconButton, Menu, MenuItem } from '@material-ui/core'
import SearchIcon from '@material-ui/icons/Search'
import MoreVertIcon from '@material-ui/icons/MoreVert'
import AddIcon from '@mui/icons-material/Add'

import './DashboardPanel.scss'

const useStyles = makeStyles(() => ({
        panelContent: {
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            width: '100%',
            minHeight: '100%',
        },
        panelItem: {
            width: '90%',
            marginTop: '32px',
            marginBottom: 12,
        },
        textField: {
            width: '100%',
            '& input::placeholder': { color: '#B8B8B8', fontFamily: 'Inter, sans-serif', fontWeight: 400, fontSize: '14px' },
            '& .MuiOutlinedInput-root': { 
                borderRadius: 4, 
                alignItems: 'center',
                '& .MuiInputAdornment-root': {
                    alignItems: 'center',
                    height: 'auto',
                },
                '& input': { height: 36, padding: 0, color: '#000000' },
                '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
                    borderColor: '#DF158C',
                    borderWidth: '2px'
                }
            },
        },
        inputText: {
            color: '#B8B8B8',
        },
        searchIcon: {
            width: 16,
            height: 16,
            color: '#5D5D5D',
            display: 'flex',
        },
        dashboardItem: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            margin: '8px 0',
            padding: '8px 0px',
            borderRadius: '6px',
            color: '#5D5D5D',
            fontSize: '14px',
            cursor: 'pointer',
            transition: 'all 0.15s ease',
            '& .kebabMenu': {
                opacity: 0,
                transition: 'opacity 0.15s ease'
            },
            '&:hover': {
                backgroundColor: '#DF158C1A',
                color: '#DF158C',
                '& .kebabMenu': {
                    opacity: 1
                }
            }
        },
        kebabButton: {
            padding: 4,
            color: 'inherit',
            '&:hover': {
                backgroundColor: 'transparent'
            }
        }
    }))

const DashboardPanel = ({ setDialogState, dashboards, setSelectedDashboard }) => {
    const [searchText, setSearchText] = useState('')
    const [menuAnchor, setMenuAnchor] = useState(null)
    const [menuDashboard, setMenuDashboard] = useState(null)

    const classes = useStyles()

    // Filter dashboards based on search text (case-insensitive)
    const filteredDashboards = useMemo(() => {
        if (!searchText.trim()) {
            return dashboards
        }
        const searchLower = searchText.toLowerCase()
        return dashboards.filter(dashboard => 
            dashboard.name?.toLowerCase().includes(searchLower)
        )
    }, [dashboards, searchText])

    const handleSearchChange = (e) => {
        setSearchText(e.target.value)
    }

    const handleMenuOpen = (event, dashboard) => {
        event.stopPropagation()
        setMenuAnchor(event.currentTarget)
        setMenuDashboard(dashboard)
    }

    const handleMenuClose = () => {
        setMenuAnchor(null)
        setMenuDashboard(null)
    }

    const handleEdit = () => {
        if (!menuDashboard) return
        setDialogState({ open: true, dialogType: 'edit-dashboard', data: menuDashboard })
        handleMenuClose()
    }

    const handleDelete = () => {
        if (!menuDashboard) return
        setDialogState({ 
            open: true, 
            dialogType: 'delete', 
            data: { 
                _id: menuDashboard._id, 
                entityType: 'Dashboard' 
            }
        })
        handleMenuClose()
    }

    return (
        <div className={classes.panelContent}>
            <div className={classes.panelItem}>
                <TextField
                    fullWidth
                    variant="outlined"
                    name="search"
                    placeholder="Search Dashboard"
                    value={searchText}
                    onChange={handleSearchChange}
                    className={classes.textField}
                    InputProps={{
                        classes: { input: classes.inputText },
                        startAdornment: (
                            <InputAdornment position="start">
                                <SearchIcon className={classes.searchIcon} />
                            </InputAdornment>
                        ),
                    }}
                />
            </div>

            <div className={classes.panelItem}>
                <div style={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }} onClick={() => setDialogState({ open: true, dialogType: 'create-dashboard', data: null }) }>
                    <AddIcon style={{ color: '#DF158C', fontSize: '14px' }} />
                    <span style={{ color: '#DF158C', fontSize: '14px', marginLeft: '4px' }}>Create Dashboard</span>
                </div>
            </div>
            <div className={classes.panelItem}>
                <p style={{color: '#999', fontSize: '12px'}}>Dashboards</p>
                {filteredDashboards.length === 0 && searchText.trim() ? (
                    <p style={{color: '#999', fontSize: '13px', fontStyle: 'italic'}}>No dashboards found</p>
                ) : (
                    filteredDashboards.map((dashboard, index) => (
                        <div key={dashboard._id || index} className={classes.dashboardItem} onClick={() => setSelectedDashboard([dashboard])}>
                            <span>{dashboard.name}</span>
                            <IconButton 
                                className={`${classes.kebabButton} kebabMenu`}
                                onClick={(e) => handleMenuOpen(e, dashboard)}
                                size="small"
                            >
                                <MoreVertIcon style={{ fontSize: 18 }} />
                            </IconButton>
                        </div>
                    ))
                )}
                <Menu
                    anchorEl={menuAnchor}
                    open={Boolean(menuAnchor)}
                    onClose={handleMenuClose}
                    anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                    transformOrigin={{ vertical: 'top', horizontal: 'right' }}
                >
                    <MenuItem onClick={handleEdit}>Edit</MenuItem>
                    <MenuItem onClick={handleDelete}>Delete</MenuItem>
                </Menu>
            </div>
        </div>
    )
}

export default DashboardPanel;



