import React from "react"
import { palette } from "../../styles/defaultTheme"

const ChevronUpDoubleIcon = ({ color = 'var(--app-accent-color)', bgColor = palette.neutral['200'], ...props }) => {
    return (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
            <rect width="24" height="24" rx="12" fill={bgColor}/>
            <path d="M12 7L7 11.6771L8.13919 12.7427L12 9.13125L15.8608 12.7427L17 11.6771L12 7ZM12 11.2573L7 15.9344L8.13919 17L12 13.3885L15.8608 17L17 15.9344L12 11.2573Z" fill={color}/>
        </svg>
    )
}

export default ChevronUpDoubleIcon
