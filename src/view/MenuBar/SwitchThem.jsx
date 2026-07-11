import React, { useState } from "react";
import { Tooltip, Button, Classes } from "@blueprintjs/core";
import classNames from "classnames";
import { langFormat } from "@/lang";

const SwitchThem = () => {
    const [darkTheme, setDarkTheme] = useState(
        localStorage.getItem("darkTheme") === "true"
    );
    document.body.classList[darkTheme ? "add" : "remove"](Classes.DARK);
    return (
        <Tooltip
            content={darkTheme ? langFormat('10600') : langFormat('10599')}
            key="theme"
        >
            <Button
                icon={darkTheme ? "flash" : "moon"}
                className={classNames(Classes.MINIMAL)}
                onClick={
                    darkTheme
                        ? () => {
                            setDarkTheme(false);
                            localStorage.setItem("darkTheme", false);
                        }
                        : () => {
                            setDarkTheme(true);
                            localStorage.setItem("darkTheme", true);
                        }
                }
            />
        </Tooltip>
    );
};

export default SwitchThem;