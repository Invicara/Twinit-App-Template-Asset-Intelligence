import React from "react"

const CheckmarkIcon = ({ color = 'var(--app-accent-color)', ...props }) => {
    return (
        <svg width="9" height="7" viewBox="0 0 9 7" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
            <path d="M3.66051 5.32593L8.25671 0.729736L8.96381 1.43684L3.66051 6.74013L0.478516 3.55818L1.18562 2.85108L3.66051 5.32593Z" fill={color} />
        </svg>
    )
}

export default CheckmarkIcon