import React from "react"

const BellDotIcon = ({ color = 'var(--app-accent-color)', ...props }) => {
    return (
        <svg width="24" height="24" xmlns="http://www.w3.org/2000/svg" version="1.1" viewBox="0 0 24 24" {...props}>
            <path d="M17,2c-1.7,0-3.1,1-3.7,2.5-.2.5-.3,1-.3,1.5s0,.4,0,.6c.2,1.2.9,2.2,1.9,2.8.6.4,1.3.6,2.1.6,2.2,0,4-1.8,4-4s-1.8-4-4-4Z" fill={color}/>
            <path d="M9.6,21.4c.4.4.9.6,1.4.6s1-.2,1.4-.6c.4-.4.6-.9.6-1.4h-4c0,.5.2,1,.6,1.4Z" fill={color} />
            <path d="M17,11c-.7,0-1.4-.2-2-.4v6.4H7v-7c0-1.1.4-2,1.2-2.8s1.7-1.2,2.8-1.2.7,0,1,.1c0,0,0,0,0-.1,0-.8.2-1.5.5-2.1v-.4c0-.4-.1-.8-.4-1.1-.3-.3-.6-.4-1.1-.4s-.8.1-1.1.4c-.3.3-.4.6-.4,1.1v.7c-1.3.3-2.4,1-3.2,2.1-.8,1.1-1.2,2.3-1.2,3.7v7h-2v2h16v-2h-2v-6Z" fill={color} />
        </svg>
    )
}

export default BellDotIcon
