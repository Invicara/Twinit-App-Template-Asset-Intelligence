import React from "react"

const CompassIcon = ({ color = 'var(--app-accent-color)', ...props }) => {
    return (
        <svg width="21" height="20" viewBox="0 0 21 20" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
            <path d="M10.5 20C4.97715 20 0.5 15.5228 0.5 10C0.5 4.47715 4.97715 0 10.5 0C16.0228 0 20.5 4.47715 20.5 10C20.5 15.5228 16.0228 20 10.5 20ZM10.5 18C14.9183 18 18.5 14.4183 18.5 10C18.5 5.58172 14.9183 2 10.5 2C6.08172 2 2.5 5.58172 2.5 10C2.5 14.4183 6.08172 18 10.5 18ZM15 5.5L12.5 12L6 14.5L8.5 8L15 5.5ZM10.5 11C11.0523 11 11.5 10.5523 11.5 10C11.5 9.4477 11.0523 9 10.5 9C9.9477 9 9.5 9.4477 9.5 10C9.5 10.5523 9.9477 11 10.5 11Z" fill={color} />
        </svg>
    )
}

export default CompassIcon
