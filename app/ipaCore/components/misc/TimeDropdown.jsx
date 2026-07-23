import React, { useState, useRef, useEffect, useId } from 'react'
import moment from 'moment'
import MomentUtils from '@date-io/moment'
import { MuiPickersUtilsProvider, KeyboardDatePicker } from '@material-ui/pickers'

import './TimeDropdown.scss'

const pickerPopoverProps = {
  className: 'time-dropdown-picker-popover',
}

const TimeDropdown = ({dateOptions = [], selectedTimeOption, setSelectedTimeOption, customRangeOptionLabel, customRangeStart, customRangeEnd, setCustomRangeStart, setCustomRangeEnd}) => {
  const [isOpen, setIsOpen] = useState(false)
  const [startPickerOpen, setStartPickerOpen] = useState(false)
  const [endPickerOpen, setEndPickerOpen] = useState(false)
  const dropdownRef = useRef(null)
  const radioGroupName = useId()

  const toggleDropdown = () => setIsOpen((open) => !open)

  const handleOptionSelect = (option) => {
    setSelectedTimeOption?.(option)
    if (option !== customRangeOptionLabel) {
      setIsOpen(false)
    }
  }

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  useEffect(() => {
    if (!isOpen) {
      setStartPickerOpen(false)
      setEndPickerOpen(false)
    }
  }, [isOpen])

  const showCustomPickers = selectedTimeOption === customRangeOptionLabel && dateOptions.includes(customRangeOptionLabel)

  return (
    <div ref={dropdownRef} className="time-dropdown">
      <button
        type="button"
        className="time-dropdown-select"
        onClick={toggleDropdown}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
      >
        <i className="fa fa-calendar-alt" aria-hidden />
        <span>{selectedTimeOption}</span>
        <i className="fa fa-chevron-down" aria-hidden />
      </button>

      {isOpen && (
        <div className="time-dropdown-menu" role="listbox" aria-label="Time range">
          {dateOptions.map((option) => (
            <label
              key={option}
              className="time-dropdown-option"
              role="option"
              aria-selected={selectedTimeOption === option}
            >
              <input
                type="radio"
                name={radioGroupName}
                value={option}
                checked={selectedTimeOption === option}
                onChange={() => handleOptionSelect(option)}
              />
              <span className="time-dropdown-option-label">{option}</span>
            </label>
          ))}

          {showCustomPickers && setCustomRangeStart && setCustomRangeEnd && (
            <div
              className="time-dropdown-custom"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <MuiPickersUtilsProvider utils={MomentUtils}>
                <KeyboardDatePicker
                  disableToolbar
                  autoOk
                  variant="inline"
                  format="MM/DD/YYYY"
                  margin="dense"
                  label="From"
                  open={startPickerOpen}
                  onOpen={() => {
                    setStartPickerOpen(true)
                    setEndPickerOpen(false)
                  }}
                  onClose={() => setStartPickerOpen(false)}
                  value={customRangeStart ? moment(customRangeStart) : null}
                  onChange={(m) =>
                    setCustomRangeStart(m && m.isValid() ? m.toDate() : null)
                  }
                  onAccept={(date) => {
                    if (date == null || !moment(date).isValid()) return
                    setStartPickerOpen(false)
                    setEndPickerOpen(true)
                  }}
                  PopoverProps={pickerPopoverProps}
                  KeyboardButtonProps={{ 'aria-label': 'Change start date' }}
                />
                <KeyboardDatePicker
                  disableToolbar
                  autoOk
                  variant="inline"
                  format="MM/DD/YYYY"
                  margin="dense"
                  label="To"
                  open={endPickerOpen}
                  onOpen={() => {
                    setEndPickerOpen(true)
                    setStartPickerOpen(false)
                  }}
                  onClose={() => setEndPickerOpen(false)}
                  value={customRangeEnd ? moment(customRangeEnd) : null}
                  onChange={(m) =>
                    setCustomRangeEnd(m && m.isValid() ? m.toDate() : null)
                  }
                  PopoverProps={pickerPopoverProps}
                  KeyboardButtonProps={{ 'aria-label': 'Change end date' }}
                />
              </MuiPickersUtilsProvider>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default TimeDropdown
