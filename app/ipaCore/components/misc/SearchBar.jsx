import React from 'react'
import { TextField, InputAdornment } from '@mui/material'
import { makeStyles } from '@material-ui/core'
import SearchIcon from '@mui/icons-material/Search'
import IconButton from '@mui/material/IconButton'
import ClearIcon from '@mui/icons-material/Clear'

const useStyles = makeStyles(() => ({
  textField: {
    backgroundColor: '#FFFFFF',
    '& input::placeholder': { color: '#B8B8B8', fontFamily: 'Inter, sans-serif', fontWeight: 400, fontSize: '14px' },
    '& .MuiOutlinedInput-root': {
      borderRadius: 4,
      '& input': { height: 36, padding: 0, color: '#000000' },
      '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
        borderColor: '#DF158C',
        borderWidth: '2px',
      },
    },
  },
  inputText: { color: '#B8B8B8', transform: 'translate(0px, 1.5px)' },
  searchIcon: { width: 16, height: 16, position: 'relative', top: 2.67, left: 2.67, transform: 'rotate(0deg)', opacity: 1, color: '#5D5D5D' },
}))

/**
 * @param {object} props
 * @param {string} [props.value] - Controlled value
 * @param {function} props.onChange - Callback function passed to TextField; consumer controls update logic from parent component
 * @param {object} [props.sx] - MUI `sx` applied to the TextField
 * @param {string} [props.className] - Class on the TextField (merged with internal and textFieldProps.className)
 * @param {string} [props.placeholder] - Input placeholder (default `'Search'`)
 * @param {object} [props.textFieldProps] - Spread onto TextField after defaults; `InputProps` and `className` merged specially; `sx` merged with top-level `sx` (top-level wins on conflicts when listed second)
 */
const SearchBar = ({ value, defaultValue, onChange, sx, className, placeholder = 'Search', textFieldProps = {} }) => {
  const classes = useStyles()
  const {
    InputProps: inputPropsFromProp,
    className: textFieldClassName,
    sx: sxFromTextFieldProps,
    ...restTextFieldProps
  } = textFieldProps

  const handleClear = () => {
    if (typeof onChange === 'function') {
      onChange({ target: { value: '' } })
    }
  }

  const hasValue = value != null && String(value).length > 0

  const baseInputProps = {
    classes: { input: classes.inputText },
    startAdornment: (
      <InputAdornment position="start">
        <SearchIcon className={classes.searchIcon} />
      </InputAdornment>
    ),
    endAdornment: hasValue ? (
      <InputAdornment position="end">
        <IconButton onClick={handleClear} edge="end" aria-label="Clear search" size="small">
          <ClearIcon fontSize="small" />
        </IconButton>
      </InputAdornment>
    ) : null,
  }

  const mergedInputProps = {
    ...baseInputProps,
    ...inputPropsFromProp,
    classes: {
      ...baseInputProps.classes,
      ...(inputPropsFromProp?.classes || {}),
    },
    startAdornment: inputPropsFromProp?.startAdornment ?? baseInputProps.startAdornment,
    endAdornment: inputPropsFromProp?.endAdornment ?? baseInputProps.endAdornment,
  }

  return (
    <TextField
      {...restTextFieldProps}
      variant="outlined"
      name="search"
      placeholder={placeholder}
      className={[classes.textField, textFieldClassName, className].filter(Boolean).join(' ')}
      InputProps={mergedInputProps}
      value={value}
      defaultValue={defaultValue}
      onChange={onChange}
      sx={[sxFromTextFieldProps, sx].filter(Boolean)}
    />
  )
}

export default SearchBar
