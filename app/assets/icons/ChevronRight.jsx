import React from "react"

const ChevronRightIcon = ({ color = 'var(--app-accent-color)' }) => {
    return (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <g>
                <path d="M13.42 11.89L8.47 6.94003L9.88 5.53003L16.25 11.89L9.89 18.25L8.48 16.84L13.42 11.89Z" fill={color}/>
            </g>
        </svg>
    )
}

export default ChevronRightIcon
