import "./ToolWorkspaceDialog.css";

import { Button, Dialog, type IconName } from "@blueprintjs/core";
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useMemo,
  useState,
} from "react";

import { langFormat } from "@/lang";

export type ToolWindowPreset = "compact" | "standard" | "wide";

type ToolWorkspaceDialogProps = {
  children: ReactNode;
  className?: string;
  defaultPreset?: ToolWindowPreset;
  icon: IconName;
  isOpen: boolean;
  onClose: () => void;
  title: string;
  windowId: string;
};

const DialogWithChildren = Dialog as unknown as (props: {
  children: ReactNode;
  className: string;
  icon: IconName;
  isOpen: boolean;
  onClose: () => void;
  style: CSSProperties;
  title: ReactNode;
}) => JSX.Element;

const PRESET_SIZE: Record<ToolWindowPreset, { height: number; width: number }> =
  {
    compact: { height: 600, width: 760 },
    standard: { height: 720, width: 980 },
    wide: { height: 820, width: 1180 },
  };

const storageKey = (windowId: string) => `ibioflow.toolWindow.${windowId}`;

const isPreset = (value: unknown): value is ToolWindowPreset =>
  value === "compact" || value === "standard" || value === "wide";

const readViewport = () => ({
  height: typeof window === "undefined" ? 900 : window.innerHeight,
  width: typeof window === "undefined" ? 1440 : window.innerWidth,
});

const readPreset = (
  windowId: string,
  fallback: ToolWindowPreset,
): ToolWindowPreset => {
  if (typeof window === "undefined") return fallback;
  try {
    const value = window.localStorage.getItem(storageKey(windowId));
    return isPreset(value) ? value : fallback;
  } catch {
    return fallback;
  }
};

const viewportSize = (
  preset: ToolWindowPreset,
  viewport: { height: number; width: number },
) => {
  const source = PRESET_SIZE[preset];
  const availableHeight = Math.max(360, viewport.height - 32);
  const availableWidth = Math.max(320, viewport.width - 32);
  return {
    height: Math.min(source.height, availableHeight),
    width: Math.min(source.width, availableWidth),
  };
};

const ToolWorkspaceDialog = ({
  children,
  className = "",
  defaultPreset = "standard",
  icon,
  isOpen,
  onClose,
  title,
  windowId,
}: ToolWorkspaceDialogProps) => {
  const [preset, setPreset] = useState<ToolWindowPreset>(() =>
    readPreset(windowId, defaultPreset),
  );
  const [maximized, setMaximized] = useState(false);
  const [viewport, setViewport] = useState(readViewport);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const updateViewport = () => setViewport(readViewport());
    updateViewport();
    window.addEventListener("resize", updateViewport);
    return () => window.removeEventListener("resize", updateViewport);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(storageKey(windowId), preset);
    } catch {
      // Window sizing remains usable when storage is unavailable.
    }
  }, [preset, windowId]);

  const style = useMemo<CSSProperties>(() => {
    if (maximized) {
      return {
        height: "calc(100vh - 24px)",
        width: "calc(100vw - 24px)",
      };
    }
    const size = viewportSize(preset, viewport);
    return { height: size.height, width: size.width };
  }, [maximized, preset, viewport]);

  const titleNode = (
    <div className="ibf-tool-window__title">
      <span className="ibf-tool-window__title-text">{title}</span>
      <div
        className="ibf-tool-window__controls"
        role="group"
        aria-label={langFormat("toolWindow.size.label")}
      >
        {(["compact", "standard", "wide"] as ToolWindowPreset[]).map(
          (value) => (
            <Button
              key={value}
              minimal
              small
              active={!maximized && preset === value}
              aria-label={langFormat(`toolWindow.size.${value}`)}
              title={langFormat(`toolWindow.size.${value}`)}
              onClick={() => {
                setPreset(value);
                setMaximized(false);
              }}
            >
              {langFormat(`toolWindow.size.${value}.short`)}
            </Button>
          ),
        )}
        <Button
          minimal
          small
          className="ibf-tool-window__maximize"
          icon={maximized ? "minimize" : "maximize"}
          aria-label={langFormat(
            maximized ? "toolWindow.restore" : "toolWindow.maximize",
          )}
          title={langFormat(
            maximized ? "toolWindow.restore" : "toolWindow.maximize",
          )}
          onClick={() => setMaximized((value) => !value)}
        />
      </div>
    </div>
  );

  return (
    <DialogWithChildren
      isOpen={isOpen}
      onClose={onClose}
      title={titleNode}
      icon={icon}
      style={style}
      className={`${className} ibf-tool-window${
        maximized ? " is-maximized" : ""
      }`}
    >
      <div className="ibf-tool-window__content">{children}</div>
    </DialogWithChildren>
  );
};

export default ToolWorkspaceDialog;
