import React from "react"

const ArrowDownIcon = ({ color = 'var(--app-accent-color)', ...props }) => {
    return (
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
            <path d="M8.24 8.63325L11.54 5.33325L12.48 6.27325L8.24 10.5199L4 6.27325L4.94 5.33325L8.24 8.63325Z" fill={color} />
        </svg>
    )
}

export default ArrowDownIcon
