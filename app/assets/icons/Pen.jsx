import React from "react"
import { palette } from "../../styles/defaultTheme"

const PenIcon = ({ color = palette.neutral['800'], size = '18', ...props }) => {
    return (
        <svg width={size} height={size} viewBox="0 0 19 19" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
            <path d="M2 17H3.4L13.45 6.975L12.75 6.25L12.025 5.55L2 15.6V17ZM0 19V14.75L13.45 1.325C13.8333 0.941667 14.3043 0.75 14.863 0.75C15.421 0.75 15.8917 0.941667 16.275 1.325L17.675 2.75C18.0583 3.13333 18.25 3.6 18.25 4.15C18.25 4.7 18.0583 5.16667 17.675 5.55L4.25 19H0ZM13.45 6.975L12.75 6.25L12.025 5.55L13.45 6.975Z" fill={color}/>
        </svg>
    )
}

export default PenIcon
