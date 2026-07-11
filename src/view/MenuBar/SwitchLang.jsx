import React, { useEffect, useState } from "react";
import { Tooltip, Button, Classes } from "@blueprintjs/core";
import classNames from "classnames";

const LangKey = 'lang-storage-key'
const SwitchLang = () => {
    const [lang, setLang] = useState(
        localStorage.getItem(LangKey) === "true"
    );

    const handelSwitchLang = () => {
        const isFalse = !lang
        setLang(isFalse);
        localStorage.setItem(LangKey, isFalse);
        window.location.reload()
    }
    return (
        <Tooltip
            content={lang ? "简体" : "English"}
            key={LangKey}
        >
            <Button
                icon="translate"
                intent={lang ? 'none' : 'primary'}
                className={classNames(Classes.MINIMAL)}
                onClick={
                    handelSwitchLang
                }
            />
        </Tooltip>
    );
};

export default SwitchLang;