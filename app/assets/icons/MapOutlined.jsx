import React from "react"

const MapOutlinedIcon = ({ color = 'var(--nav-icon-color)' }) => {
    return (
        <svg xmlns="http://www.w3.org/2000/svg" width="24px" height="24px" viewBox="0 0 24 24" version="1.1">
            <g id="surface1">
                <path style={{ fill:'none',strokeWidth:32, strokeLinecap:'round',strokeLinejoin:'round',stroke:color,strokeOpacity:1,strokeMiterlimit:4}} d="M 313.25 124.666667 L 198.75 51.333333 C 189.5 46.75 178.583333 46.833333 169.416667 51.75 L 56.5 127.5 C 51.25 130.25 48 135.666667 48 141.666667 L 48 437.416667 C 48 443.083333 50.916667 448.25 55.75 451.166667 C 60.583333 454 66.5 454.166667 71.5 451.583333 L 169.333333 387.75 C 178.5 382.916667 189.5 382.833333 198.833333 387.5 L 310.666667 460.5 C 319.833333 465.25 330.75 465.166667 339.916667 460.416667 L 455.333333 384.5 C 460.666667 381.75 464 376.25 464 370.25 L 464 74.583333 C 464 68.916667 461.083333 63.75 456.25 60.833333 C 451.416667 58 445.5 57.833333 440.5 60.416667 L 342.5 124.25 C 333.416667 129.083333 322.5 129.25 313.25 124.666667 Z M 328 128 L 328 464 M 184 48 L 184 384 " transform="matrix(0.046875,0,0,0.046875,0,0)"/>
            </g>
        </svg>
    )
}

export default MapOutlinedIcon
