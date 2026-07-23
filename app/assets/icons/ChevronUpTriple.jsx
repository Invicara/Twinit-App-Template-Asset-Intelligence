import React from "react"
import { palette } from "../../styles/defaultTheme"

const ChevronUpTripleIcon = ({ color = 'var(--app-accent-color)', bgColor = palette.neutral['200'], ...props }) => {
    return (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
            <rect width="24" height="24" rx="12" fill={bgColor}/>
            <path d="M12 9.59717L7 14.5972L8.13919 15.7363L12 11.8755L15.8608 15.7363L17 14.5972L12 9.59717ZM12 14.1483L7 19.1483L8.13919 20.2875L12 16.4267L15.8608 20.2875L17 19.1483L12 14.1483Z" fill={color}/>
            <path d="M12 5L7 10L8.13919 11.1392L12 7.27836L15.8608 11.1392L17 10L12 5Z" fill={color}/>
        </svg>
    )
}

export default ChevronUpTripleIcon
