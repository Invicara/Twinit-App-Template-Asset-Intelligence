import React, { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Checkbox from '@mui/material/Checkbox'
import Collapse from '@mui/material/Collapse'
import FormControlLabel from '@mui/material/FormControlLabel'
import Typography from '@mui/material/Typography'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import SearchBar from './misc/SearchBar'

const styles = {
  container: {
    width: { xs: 240, sm: 248, md: 228, lg: 240, xl: 256 },
    height: '100vh',
    borderRight: '1px solid #EBEBEB',
    display: 'flex',
    flexDirection: 'column',
    backgroundColor: '#FFFFFF',
    /* Rail inset comes from #SidePanelContent .flex-content.has-left-nav (app.scss); do not add margin-left here or the filter column doubles the gap next to SidebarNav. */
    margin: 0,
  },
  searchBar: {
    margin: '24px',
    width: 'auto',
    maxWidth: '100%',
    minWidth: 0,
    boxSizing: 'border-box',
    alignSelf: 'flex-start',
  },
}

/**
 * @param {string | { value: string, label: string }} option
 * @returns {{ value: string, label: string }}
 */
function normalizeFilterOption(option) {
  if (option != null && typeof option === 'object' && 'value' in option) {
    return { value: String(option.value), label: String(option.label ?? option.value) }
  }
  const s = option == null ? '' : String(option)
  return { value: s, label: s }
}

/** Optional `selection` + `onSelectionChange` make checkbox state controlled (parent can drive table filters). */
const FilterPanel = ({ filterData = [], sx, selection, onSelectionChange }) => {
  const [searchText, setSearchText] = useState('')
  const [filterOptions, setFilterOptions] = useState(filterData)
  const [expandedByLabel, setExpandedByLabel] = useState({})
  const [internalSelection, setInternalSelection] = useState(/** @type {Record<string, string[]>} */ ({}))

  const controlled = typeof onSelectionChange === 'function'
  const selectedByLabel = controlled ? selection || {} : internalSelection

  useEffect(() => {
    const q = searchText.trim().toLowerCase()
    if (!q) {
      setFilterOptions(filterData)
      return
    }
    setFilterOptions(filterData.filter((filter) => filter.label.toLowerCase().includes(q)))
  }, [filterData, searchText])

  const handleSearchChange = (e) => {
    const next = e.target.value
    setSearchText(next)
    const q = next.trim().toLowerCase()
    if (!q) {
      setFilterOptions(filterData)
      return
    }
    setFilterOptions(filterData.filter((filter) => filter.label.toLowerCase().includes(q)))
  }

  const toggleExpanded = (label) => {
    setExpandedByLabel((prev) => ({ ...prev, [label]: !prev[label] }))
  }

  const toggleOption = (filterLabel, optionValue) => {
    const base = { ...selectedByLabel }

    if (optionValue === 'All') {
      const current = base[filterLabel] || []
      const hasSpecific = current.some((x) => x && x !== 'All')
      // Empty category already means "all"; nothing to clear.
      if (!hasSpecific) return

      const next = { ...base }
      delete next[filterLabel]
      const hasAnySelection = Object.values(next).some(
        (arr) => Array.isArray(arr) && arr.length > 0
      )
      const payload = hasAnySelection ? next : {}
      if (controlled) onSelectionChange(payload)
      else setInternalSelection(payload)
      return
    }

    const current = base[filterLabel] || []
    const withoutAll = current.filter((x) => x !== 'All')
    const nextList = withoutAll.includes(optionValue)
      ? withoutAll.filter((x) => x !== optionValue)
      : [...withoutAll, optionValue]

    const next = { ...base, [filterLabel]: nextList }
    if (nextList.length === 0) {
      delete next[filterLabel]
    }
    const hasAnySelection = Object.values(next).some(
      (arr) => Array.isArray(arr) && arr.length > 0
    )
    const payload = hasAnySelection ? next : {}
    if (controlled) onSelectionChange(payload)
    else setInternalSelection(payload)
  }

  /** "All" is checked when this category has no concrete filters (empty key or only legacy `All` entries). */
  const isChecked = (filterLabel, optionValue) => {
    const arr = selectedByLabel[filterLabel] || []
    if (optionValue === 'All') {
      return !arr.some((x) => x && x !== 'All')
    }
    return arr.includes(optionValue)
  }

  return (
    <Box sx={[styles.container, sx].filter(Boolean)}>
      <SearchBar
        value={searchText}
        onChange={handleSearchChange}
        sx={styles.searchBar}
        textFieldProps={{ fullWidth: true }}
      />

      <Box sx={{ px: 2, display: 'flex', flexDirection: 'column' }}>
        {filterOptions.map((filter) => {
          const expanded = Boolean(expandedByLabel[filter.label])
          const options = Array.isArray(filter.options) ? filter.options : []
          return (
            <Box key={filter.label}>
              <ButtonBase
                onClick={() => toggleExpanded(filter.label)}
                sx={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  width: '100%',
                  py: 1,
                  px: 1,
                  borderRadius: 1,
                  textAlign: 'left',
                  '&:hover': { backgroundColor: 'action.hover' },
                }}
              >
                <Typography component="span" variant="body2" sx={{ fontSize: '14px', fontWeight: 500, color: '#1D1D1D' }}>
                  {filter.label}
                </Typography>
                <ExpandMoreIcon
                  sx={{
                    fontSize: 20,
                    color: '#999999',
                    flexShrink: 0,
                    ml: 1,
                    transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)',
                    transition: (theme) =>
                      theme.transitions.create('transform', { duration: theme.transitions.duration.shorter }),
                  }}
                />
              </ButtonBase>

              <Collapse in={expanded} timeout="auto" unmountOnExit>
                <Box sx={{ pl: 1, pr: 1, pb: 1 }}>
                  {options.map((option, optIdx) => {
                    const { value, label } = normalizeFilterOption(option)
                    return (
                      <Box key={`${filter.label}-${optIdx}-${value}`}>
                        <FormControlLabel
                          control={
                            <Checkbox
                              size="small"
                              checked={isChecked(filter.label, value)}
                              onChange={() => toggleOption(filter.label, value)}
                              sx={{
                                '&.Mui-checked': { color: '#DF158C' },
                                '&.MuiCheckbox-indeterminate': { color: '#DF158C' },
                              }}
                            />
                          }
                          label={
                            <Typography variant="body2" component="span">
                              {label}
                            </Typography>
                          }
                          sx={{ m: 0, display: 'flex', alignItems: 'center', py: 0.25, color: '#5D5D5D' }}
                        />
                      </Box>
                    )
                  })}
                </Box>
              </Collapse>
            </Box>
          )
        })}
      </Box>
    </Box>
  )
}

export default FilterPanel
