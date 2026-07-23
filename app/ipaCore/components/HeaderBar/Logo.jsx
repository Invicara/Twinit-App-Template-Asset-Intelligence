import React, { useEffect, useState } from "react"

import { getUserGroupFileContainer } from "../../pageComponents/theming/theming.utilities"
import { getFileUrlFromFilename } from "../../../services/utils"
import TwinitLogo from "../../../assets/images/invicara-logo_grey.svg"

const Logo = ({ userGroupId, appImageSettings }) => {
    const [imgSrc, setImgSrc] = useState()
    useEffect(() => {
        const { url, filename } = appImageSettings
        getLogo(url, filename)
    }, [userGroupId, appImageSettings])

    const getLogo = async (url, filename) => {
        if (url) {
            setImgSrc(url)
        } else if (filename) {
            const groupContainer = await getUserGroupFileContainer({ userGroupId })
            if (groupContainer) {
                const url = await getFileUrlFromFilename({ filename, container: groupContainer })
                setImgSrc(url)
            } else {
                setImgSrc(TwinitLogo)
            }
        } else {
            setImgSrc(TwinitLogo)
        }
    }

    return (
        <div id="logo" className="logo-wrapper">
            <a href="#/">
                <img src={imgSrc} />
            </a>
        </div>
    )
}

export default Logo
