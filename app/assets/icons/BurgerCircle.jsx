import React from "react"

const BurgerCircleIcon = ({ color = 'var(--app-accent-color)', ...props }) => {
    return (
        <svg width="50" height="53" viewBox="0 0 50 53" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
            <rect y="0.761719" width="50" height="51.5057" rx="25" fill={color}/>
            <g clip-path="url(#clip0_2640_46580)">
            <path d="M34.8195 18.9609H15.1816M34.8195 26.514H15.1816M34.8195 34.067H15.1816" stroke="white" stroke-width="1.5106" stroke-linecap="round" stroke-linejoin="round"/>
            </g>
            <defs>
                <clipPath id="clip0_2640_46580">
                <rect width="21.1484" height="21.1484" fill="white" transform="translate(14.4258 15.9404)"/>
                </clipPath>
            </defs>
        </svg>
    )
}

export default BurgerCircleIcon
