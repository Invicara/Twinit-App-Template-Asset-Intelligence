import React from "react"
import { palette } from "../../styles/defaultTheme"

const ChevronDownDoubleIcon = ({ color = 'var(--app-accent-color)', bgColor = palette.neutral['200'], ...props }) => {
    return (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
            <rect width="24" height="24" rx="12" fill={bgColor}/>
            <path d="M12 17L17 12.3229L15.8608 11.2573L12 14.8688L8.13918 11.2573L7 12.3229L12 17ZM12 12.7427L17 8.06562L15.8608 7L12 10.6115L8.13918 7L7 8.06562L12 12.7427Z" fill={color}/>
        </svg>
    )
}

export default ChevronDownDoubleIcon
