import React from "react"

const BurgerIcon = ({ color = '#F3F3F3' }) => {
    return (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M1 5H23V7H1V5ZM1 11H23V13H1V11ZM1 17H23V19H1V17Z" fill={color}/>
        </svg>
    )
}

export default BurgerIcon
