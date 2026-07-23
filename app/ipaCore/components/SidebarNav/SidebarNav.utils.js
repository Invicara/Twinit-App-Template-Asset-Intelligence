import React from "react"

export const groupNameToIconMap = {
    'AiDashboard': <img src='/icons/AIA-dashboard-icon.svg' alt="AIA-icon" style={{color: 'white', height: '24px', width: '24px'}} />,
    'KnowledgeGraph': <img src='/icons/Mind-map.svg' alt="Mind-map-icon" style={{color: 'white', height: '24px', width: '24px'}} />,
    'Tickets': (
        <img
            src="/icons/Ticket.svg"
            alt=""
            width={24}
            height={24}
            style={{ display: 'block', height: 24, width: 24 }}
        />
    ),
    
    'Alerts': (
        <i
            className="fas fa-bell"
            aria-hidden
            style={{ color: 'var(--nav-icon-color)', paddingRight: 0, fontSize: 24 }}
        />
    ),
    "Homepage": (
        <i
        className="fas fa-home"
        aria-hidden
        style={{ color: 'var(--nav-icon-color)', paddingRight: 0, fontSize: 24 }}
    />
    )
}