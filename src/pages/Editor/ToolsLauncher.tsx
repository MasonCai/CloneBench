import "./ToolsLauncher.css";

import { Dialog, Icon, type IconName, InputGroup } from "@blueprintjs/core";
import { type ReactNode, useMemo, useState } from "react";

import {
  getEditorToolTarget,
  isOveLinkedEditorTool,
} from "@/features/tools/editorToolIntegration.js";
import { listToolSections as listToolSectionsJs } from "@/features/tools/toolCatalog.js";
import { langFormat } from "@/lang";

import { toolDescription, toolLabel } from "./toolLabel";

// The Tools launcher renders the deterministic catalog (src/features/tools/
// toolCatalog.js) grouped by the eight product sections. It is a navigator only:
// clicking a ready tool asks the editor to open the relevant surface (Analysis /
// Enzymes / Clone) — it never runs an engine or computes a biological result.
// Tool labels/descriptions can be localized by id; the catalog remains the
// structural source of truth and English fallback. Editor/OVE linkage comes
// from editorToolIntegration.js so this launcher stays in sync with /tools.

type ToolStatus = "ready" | "planned" | "blocked";
export type ToolInputScope =
  | "whole_sequence"
  | "selection"
  | "feature"
  | "manual";

export type ToolEntry = {
  id: string;
  section: string;
  label: string;
  description: string;
  status: ToolStatus;
  rank: number;
  requiresGolden: boolean;
  biologicalClaim: boolean;
  dataPolicy: "local-only" | "public-reference";
  ipPolicy: "independent-implementation" | "public-literature" | "self-curated";
  tags: string[];
  inputs: string[];
  outputs: string[];
  allowedInputScopes: ToolInputScope[];
  defaultInputScope: ToolInputScope;
  outputKinds: string[];
};

type ToolSection = {
  id: string;
  label: string;
  rank: number;
  tools: ToolEntry[];
};
type EditorToolTarget =
  | {
      kind: "panel";
      panel: string;
      usesCurrentSequence?: boolean;
    }
  | {
      kind: "dialog";
      surface: string;
      usesCurrentSequence?: boolean;
    };

const listToolSections = listToolSectionsJs as (opts?: {
  includePlanned?: boolean;
  query?: string;
}) => ToolSection[];

// Blueprint v3's Dialog typings omit `children`; cast as the app does elsewhere.
const DialogBox = Dialog as unknown as (props: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  icon: string;
  className: string;
  children: ReactNode;
}) => JSX.Element;

const SECTION_ICONS: Record<string, IconName> = {
  analyze: "chart",
  enzymes: "cut",
  primers: "lab-test",
  clone: "git-branch",
  verify: "tick-circle",
  compare: "comparison",
  convert: "exchange",
  calculators: "calculator",
};

type BadgeTone = "planned" | "soon" | "linked";
type UnavailableState = {
  badgeKey: string;
  tooltipKey: string;
  icon?: IconName;
  tone?: BadgeTone;
};

const StatusPill = ({
  icon,
  labelKey,
  tone,
}: {
  icon: IconName;
  labelKey: string;
  tone: BadgeTone;
}) => (
  <span className={`ibf-tools__badge ibf-tools__badge--${tone}`}>
    <Icon icon={icon} size={11} />
    {langFormat(labelKey)}
  </span>
);

// One-line trust profile for the tooltip: how it's built, where data lives, and
// whether a biological claim is golden-backed.
const trustTooltip = (tool: ToolEntry): string => {
  const parts = [
    langFormat(`tools.ip.${tool.ipPolicy}`),
    langFormat(`tools.data.${tool.dataPolicy}`),
  ];
  if (tool.requiresGolden && tool.biologicalClaim) {
    parts.push(langFormat("tools.golden.tested"));
  }
  return parts.join(" · ");
};

const ToolCard = ({
  tool,
  launchable,
  onLaunch,
  unavailableState,
}: {
  tool: ToolEntry;
  launchable: boolean;
  onLaunch: (tool: ToolEntry) => void;
  unavailableState?: UnavailableState | null;
}) => {
  const ready = tool.status === "ready";
  const clickable = ready && launchable;
  const target = getEditorToolTarget(tool.id) as EditorToolTarget | null;
  const oveLinked = isOveLinkedEditorTool(tool.id);
  const showMeta = oveLinked || !ready || (ready && !launchable);
  const tooltipParts = [
    oveLinked ? langFormat("toolsPage.integration.currentMap") : null,
    trustTooltip(tool),
  ].filter(Boolean);
  const tooltip = ready
    ? launchable
      ? tooltipParts.join(" · ")
      : `${langFormat(
          unavailableState?.tooltipKey ?? "tools.soon.tooltip",
        )} · ${tooltipParts.join(" · ")}`
    : `${langFormat("tools.planned.tooltip")} · ${tooltipParts.join(" · ")}`;

  return (
    <button
      type="button"
      className={`ibf-tools__card is-section-${tool.section}${clickable ? "" : " is-static"}${ready ? "" : " is-planned"}`}
      disabled={!clickable}
      aria-disabled={!clickable}
      data-editor-target={target?.kind ?? "none"}
      data-ove-linked={oveLinked ? "true" : "false"}
      data-tool-id={tool.id}
      title={tooltip}
      onClick={clickable ? () => onLaunch(tool) : undefined}
    >
      <span className="ibf-tools__card-icon">
        <Icon icon={SECTION_ICONS[tool.section] ?? "applications"} size={15} />
      </span>
      <span className="ibf-tools__card-copy">
        <span className="ibf-tools__card-title">{toolLabel(tool)}</span>
        <span className="ibf-tools__card-desc">{toolDescription(tool)}</span>
      </span>
      {clickable ? (
        <Icon
          className="ibf-tools__card-go"
          icon={oveLinked ? "panel-stats" : "arrow-right"}
          size={12}
        />
      ) : null}
      {showMeta ? (
        <div className="ibf-tools__card-meta">
          {oveLinked ? (
            <StatusPill
              icon="panel-stats"
              labelKey="toolsPage.status.oveLinked"
              tone="linked"
            />
          ) : null}
          {ready ? null : (
            <StatusPill
              icon="time"
              labelKey="tools.badge.planned"
              tone="planned"
            />
          )}
          {ready && !launchable ? (
            <StatusPill
              icon={unavailableState?.icon ?? "build"}
              labelKey={unavailableState?.badgeKey ?? "tools.soon"}
              tone={unavailableState?.tone ?? "soon"}
            />
          ) : null}
        </div>
      ) : null}
    </button>
  );
};

type PreparedSection = ToolSection & {
  launchableReady: ToolEntry[];
  needsSequence: ToolEntry[];
  uiPending: ToolEntry[];
  planned: ToolEntry[];
};

const prepareSection = (
  section: ToolSection,
  isLaunchable: (tool: ToolEntry) => boolean,
  getUnavailableState?: (tool: ToolEntry) => UnavailableState | null,
): PreparedSection => {
  const ready = section.tools.filter((t) => t.status === "ready");
  const launchableReady = ready.filter((t) => isLaunchable(t));
  const needsSequence = ready.filter(
    (t) =>
      !isLaunchable(t) &&
      getUnavailableState?.(t)?.badgeKey === "tools.needsSequence",
  );
  const uiPending = ready.filter(
    (t) =>
      !isLaunchable(t) &&
      getUnavailableState?.(t)?.badgeKey !== "tools.needsSequence",
  );
  const planned = section.tools.filter((t) => t.status !== "ready");
  return { ...section, launchableReady, needsSequence, uiPending, planned };
};

const HiddenToolsSummary = ({ sections }: { sections: PreparedSection[] }) => {
  const items = sections
    .map((section) => {
      const count =
        section.needsSequence.length +
        section.uiPending.length +
        section.planned.length;
      return count > 0
        ? {
            id: section.id,
            count,
            label: langFormat(`tools.section.${section.id}`),
          }
        : null;
    })
    .filter(Boolean) as { id: string; count: number; label: string }[];

  if (!items.length) return null;
  return (
    <div className="ibf-tools__summary">
      <span className="ibf-tools__summary-title">
        {langFormat("tools.hidden.summary")}
      </span>
      <div className="ibf-tools__summary-items">
        {items.map((item) => (
          <span className="ibf-tools__summary-chip" key={item.id}>
            {item.label} {item.count}
          </span>
        ))}
      </div>
    </div>
  );
};

const CollapsedToolGroup = ({
  tools,
  open,
  onToggle,
  onLaunch,
  getUnavailableState,
  labelKey,
}: {
  tools: ToolEntry[];
  open: boolean;
  onToggle: () => void;
  onLaunch: (tool: ToolEntry) => void;
  getUnavailableState?: (tool: ToolEntry) => UnavailableState | null;
  labelKey: string;
}) => (
  <div className="ibf-tools__planned">
    <button
      type="button"
      className="ibf-tools__planned-toggle"
      onClick={onToggle}
      aria-expanded={open}
    >
      <Icon icon={open ? "chevron-down" : "chevron-right"} size={12} />
      {langFormat(labelKey, { count: tools.length })}
    </button>
    {open ? (
      <div className="ibf-tools__grid">
        {tools.map((tool) => (
          <ToolCard
            key={tool.id}
            tool={tool}
            launchable={false}
            onLaunch={onLaunch}
            unavailableState={getUnavailableState?.(tool)}
          />
        ))}
      </div>
    ) : null}
  </div>
);

const ToolsLauncher = ({
  isOpen,
  onClose,
  onLaunch,
  isLaunchable,
  getUnavailableState,
}: {
  isOpen: boolean;
  onClose: () => void;
  onLaunch: (tool: ToolEntry) => void;
  isLaunchable: (tool: ToolEntry) => boolean;
  getUnavailableState?: (tool: ToolEntry) => UnavailableState | null;
}) => {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const trimmed = query.trim();
  // Consume the catalog for grouping AND filtering — no hand-rolled search.
  const sections = useMemo(
    () => listToolSections({ includePlanned: true, query: trimmed }),
    [trimmed],
  );

  const visible = sections.filter((s) => s.tools.length > 0);
  const prepared = visible.map((section) =>
    prepareSection(section, isLaunchable, getUnavailableState),
  );
  const searching = trimmed.length > 0;

  return (
    <DialogBox
      isOpen={isOpen}
      onClose={onClose}
      title={langFormat("tools.title")}
      icon="wrench"
      className="ibf-tools"
    >
      <div className="ibf-tools__body">
        <InputGroup
          autoFocus
          className="ibf-tools__search"
          leftIcon="search"
          placeholder={langFormat("tools.search.placeholder")}
          value={query}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
            setQuery(e.currentTarget.value)
          }
        />
        {visible.length === 0 ? (
          <div className="ibf-tools__empty">{langFormat("tools.empty")}</div>
        ) : (
          <div className="ibf-tools__results">
            {prepared.map((section) => {
              const { launchableReady, needsSequence, uiPending, planned } =
                section;
              const isGroupOpen = (kind: string) =>
                searching || expanded.has(`${section.id}:${kind}`);
              if (!searching && launchableReady.length === 0) return null;
              return (
                <section key={section.id} className="ibf-tools__section">
                  <h3 className="ibf-tools__section-title">
                    <span>{langFormat(`tools.section.${section.id}`)}</span>
                    {launchableReady.length > 0 ? (
                      <span className="ibf-tools__section-count">
                        {launchableReady.length}
                      </span>
                    ) : null}
                  </h3>
                  {launchableReady.length > 0 ? (
                    <div className="ibf-tools__grid">
                      {launchableReady.map((tool) => (
                        <ToolCard
                          key={tool.id}
                          tool={tool}
                          launchable
                          onLaunch={onLaunch}
                          unavailableState={getUnavailableState?.(tool)}
                        />
                      ))}
                    </div>
                  ) : null}
                  {searching && needsSequence.length > 0 ? (
                    <CollapsedToolGroup
                      tools={needsSequence}
                      open={isGroupOpen("context")}
                      labelKey="tools.group.needsSequence"
                      onToggle={() =>
                        setExpanded((prev) => {
                          const key = `${section.id}:context`;
                          const next = new Set(prev);
                          if (next.has(key)) next.delete(key);
                          else next.add(key);
                          return next;
                        })
                      }
                      onLaunch={onLaunch}
                      getUnavailableState={getUnavailableState}
                    />
                  ) : null}
                  {searching && uiPending.length > 0 ? (
                    <CollapsedToolGroup
                      tools={uiPending}
                      open={isGroupOpen("ui")}
                      labelKey="tools.group.uiPending"
                      onToggle={() =>
                        setExpanded((prev) => {
                          const key = `${section.id}:ui`;
                          const next = new Set(prev);
                          if (next.has(key)) next.delete(key);
                          else next.add(key);
                          return next;
                        })
                      }
                      onLaunch={onLaunch}
                      getUnavailableState={getUnavailableState}
                    />
                  ) : null}
                  {searching && planned.length > 0 ? (
                    <CollapsedToolGroup
                      tools={planned}
                      open={isGroupOpen("planned")}
                      labelKey="tools.planned.show"
                      onToggle={() =>
                        setExpanded((prev) => {
                          const key = `${section.id}:planned`;
                          const next = new Set(prev);
                          if (next.has(key)) next.delete(key);
                          else next.add(key);
                          return next;
                        })
                      }
                      onLaunch={onLaunch}
                      getUnavailableState={getUnavailableState}
                    />
                  ) : null}
                </section>
              );
            })}
            {!searching ? <HiddenToolsSummary sections={prepared} /> : null}
          </div>
        )}
      </div>
    </DialogBox>
  );
};

export default ToolsLauncher;
