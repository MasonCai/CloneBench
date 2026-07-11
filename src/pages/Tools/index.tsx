import "./style.css";

import { Button, Icon, type IconName, InputGroup } from "@blueprintjs/core";
import {
  type ChangeEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import SideRail from "@/components/SideRail";
import exampleSequenceData from "@/exampleData/exampleSequenceData";
import {
  EDITOR_TOOL_IDS,
  editorRecordIdFromToolsSearch,
  editorToolRoute,
  getEditorToolTarget,
  isOveLinkedEditorTool,
} from "@/features/tools/editorToolIntegration.js";
import { listToolSections as listToolSectionsJs } from "@/features/tools/toolCatalog.js";
import { langFormat } from "@/lang";
import {
  isTauri,
  libraryClient,
  type SequenceRecord,
} from "@/services/tauri/libraryClient";

import AnalysisToolsDialog from "../Editor/AnalysisToolsDialog";
import CalculatorsDialog from "../Editor/CalculatorsDialog";
import CloneToolsDialog from "../Editor/CloneToolsDialog";
import CompareToolsDialog from "../Editor/CompareToolsDialog";
import EnzymeToolsDialog from "../Editor/EnzymeToolsDialog";
import FormatToolsDialog from "../Editor/FormatToolsDialog";
import PrimerToolsDialog from "../Editor/PrimerToolsDialog";
import { toolDescription, toolLabel } from "../Editor/toolLabel";
import type { ToolEntry } from "../Editor/ToolsLauncher";
import { demoSequenceDataForId } from "../Library/demoLibrary";

type ToolsProps = {
  history: { push: (path: string) => void };
  location?: { search?: string };
};
type ToolSection = {
  id: string;
  label: string;
  rank: number;
  tools: ToolEntry[];
};
type ToolSurface =
  | "analysis"
  | "calculators"
  | "clone"
  | "enzymes"
  | "primers"
  | "format"
  | "compare"
  | null;
type ToolDensity = "compact" | "comfortable" | "large";
type SourceDocument = {
  circular: boolean;
  id: string;
  length: number;
  name: string;
  version: number | null;
};
type SourceDocumentState =
  | { status: "unbound" }
  | { status: "loading" }
  | { status: "unavailable" }
  | { document: SourceDocument; status: "ready" };
type SourceDocumentStatus = SourceDocumentState["status"];

const listToolSections = listToolSectionsJs as (opts?: {
  includePlanned?: boolean;
  query?: string;
}) => ToolSection[];
const DENSITY_STORAGE_KEY = "ibioflow.tools.density";
const COMPACT_RAIL_QUERY = "(max-width: 720px)";
const TOOL_DENSITIES: ToolDensity[] = ["compact", "comfortable", "large"];
const EDITOR_TOOL_ID_SET = new Set<string>(EDITOR_TOOL_IDS);

const documentFromSequenceData = (
  id: string,
  sequenceData: { circular?: boolean; name?: string; sequence?: string },
): SourceDocument => ({
  circular: Boolean(sequenceData.circular),
  id,
  length: String(sequenceData.sequence ?? "").length,
  name: sequenceData.name?.trim() || langFormat("editor.untitled"),
  version: null,
});

const documentFromRecord = (record: SequenceRecord): SourceDocument => ({
  circular: record.circular,
  id: record.id,
  length: record.sequence.length,
  name: record.name,
  version: record.version,
});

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
const DENSITY_ICONS: Record<ToolDensity, IconName> = {
  compact: "zoom-out",
  comfortable: "zoom-to-fit",
  large: "zoom-in",
};
const WORKFLOW_SECTIONS = [
  {
    id: "analyze",
    icon: "chart",
    titleKey: "toolsPage.workflow.analyze",
    detailKey: "toolsPage.workflow.analyzeDetail",
  },
  {
    id: "clone",
    icon: "git-branch",
    titleKey: "toolsPage.workflow.clone",
    detailKey: "toolsPage.workflow.cloneDetail",
  },
  {
    id: "primers",
    icon: "lab-test",
    titleKey: "toolsPage.workflow.primers",
    detailKey: "toolsPage.workflow.primersDetail",
  },
  {
    id: "verify",
    icon: "tick-circle",
    titleKey: "toolsPage.workflow.verify",
    detailKey: "toolsPage.workflow.verifyDetail",
  },
  {
    id: "convert",
    icon: "exchange",
    titleKey: "toolsPage.workflow.convert",
    detailKey: "toolsPage.workflow.convertDetail",
  },
] satisfies Array<{
  id: string;
  icon: IconName;
  titleKey: string;
  detailKey: string;
}>;
const WORKFLOW_IDS = new Set(WORKFLOW_SECTIONS.map((item) => item.id));

const toolStatusKey = (tool: ToolEntry, launchable: boolean) => {
  if (tool.status !== "ready") return "toolsPage.status.planned";
  if (isOveLinkedEditorTool(tool.id)) return "toolsPage.status.oveLinked";
  if (launchable) return "toolsPage.status.ready";
  return "toolsPage.status.pending";
};

const humanizeToolTerm = (term: string) =>
  term
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());

const toolTermLabel = (term: string) => {
  const localized = langFormat(`tools.term.${term}`);
  return localized === "Not has key" ? humanizeToolTerm(term) : localized;
};

const formatToolTerms = (terms: string[]) =>
  terms.map(toolTermLabel).join(langFormat("toolsPage.flow.separator"));

const ToolDialogHost = ({
  activeSurface,
  initialTool,
  onClose,
}: {
  activeSurface: ToolSurface;
  initialTool: string | null;
  onClose: () => void;
}) => (
  <>
    <AnalysisToolsDialog
      isOpen={activeSurface === "analysis"}
      onClose={onClose}
      initialTool={initialTool}
    />
    <CalculatorsDialog
      isOpen={activeSurface === "calculators"}
      onClose={onClose}
      initialTool={initialTool}
    />
    <CloneToolsDialog
      isOpen={activeSurface === "clone"}
      onClose={onClose}
      initialTool={initialTool}
    />
    <EnzymeToolsDialog
      isOpen={activeSurface === "enzymes"}
      onClose={onClose}
      initialTool={initialTool}
    />
    <PrimerToolsDialog
      isOpen={activeSurface === "primers"}
      onClose={onClose}
      initialTool={initialTool}
    />
    <FormatToolsDialog
      isOpen={activeSurface === "format"}
      onClose={onClose}
      initialTool={initialTool}
    />
    <CompareToolsDialog
      isOpen={activeSurface === "compare"}
      onClose={onClose}
      initialTool={initialTool}
    />
  </>
);

const ToolCard = ({
  tool,
  launchable,
  onLaunch,
  sourceStatus,
}: {
  tool: ToolEntry;
  launchable: boolean;
  onLaunch: (tool: ToolEntry) => void;
  sourceStatus: SourceDocumentStatus;
}) => {
  const target = getEditorToolTarget(tool.id);
  const oveLinked = isOveLinkedEditorTool(tool.id);
  const needsSource = oveLinked && sourceStatus !== "ready";
  const waitingForSource = needsSource && sourceStatus === "loading";
  const canChooseSource = needsSource && !waitingForSource;
  const openable = launchable && !needsSource;
  const actionable = openable || canChooseSource;
  const statusKey = needsSource
    ? waitingForSource
      ? "toolsPage.status.loadingMap"
      : "toolsPage.status.needsMap"
    : toolStatusKey(tool, launchable);
  const inputSummary = formatToolTerms(tool.inputs);
  const outputSummary = formatToolTerms(tool.outputs);
  const footerLabel = oveLinked
    ? langFormat(
        needsSource
          ? waitingForSource
            ? "toolsPage.context.loading"
            : "toolsPage.context.unbound"
          : "toolsPage.integration.currentMap",
      )
    : langFormat(`tools.data.${tool.dataPolicy}`);
  return (
    <article
      className={`ibf-tools-page__card is-section-${tool.section}${
        actionable ? " is-ready" : ""
      }`}
      data-context-status={oveLinked ? sourceStatus : "standalone"}
      data-editor-target={target?.kind ?? "none"}
      data-ove-linked={oveLinked ? "true" : "false"}
      data-tool-id={tool.id}
    >
      <div className="ibf-tools-page__card-top">
        <span className="ibf-tools-page__icon">
          <Icon
            icon={SECTION_ICONS[tool.section] ?? "applications"}
            size={17}
          />
        </span>
        <span
          className={`ibf-tools-page__status ${
            needsSource
              ? "is-needs-context"
              : oveLinked
                ? "is-linked"
                : launchable
                  ? "is-ready"
                  : ""
          }`}
        >
          {langFormat(statusKey)}
        </span>
      </div>
      <h3>{toolLabel(tool)}</h3>
      <p>{toolDescription(tool)}</p>
      <dl
        className="ibf-tools-page__flow"
        aria-label={langFormat("toolsPage.flow.label")}
      >
        <div>
          <dt>{langFormat("toolsPage.flow.input")}</dt>
          <dd title={inputSummary}>{inputSummary}</dd>
        </div>
        <div>
          <dt>{langFormat("toolsPage.flow.output")}</dt>
          <dd title={outputSummary}>{outputSummary}</dd>
        </div>
      </dl>
      <div className="ibf-tools-page__card-footer">
        <span title={footerLabel}>{footerLabel}</span>
        <Button
          small
          minimal={!actionable}
          intent={actionable ? "primary" : "none"}
          icon={
            needsSource
              ? "folder-open"
              : oveLinked
                ? "panel-stats"
                : launchable
                  ? "arrow-right"
                  : "lock"
          }
          loading={waitingForSource}
          disabled={!actionable}
          onClick={() => onLaunch(tool)}
        >
          {needsSource
            ? langFormat(
                waitingForSource
                  ? "toolsPage.context.loading"
                  : "toolsPage.context.choose",
              )
            : openable
              ? langFormat(oveLinked ? "toolsPage.openOnMap" : "toolsPage.open")
              : langFormat("toolsPage.unavailable")}
        </Button>
      </div>
    </article>
  );
};

const EmptyState = ({ children }: { children: ReactNode }) => (
  <div className="ibf-tools-page__empty">{children}</div>
);

const isToolDensity = (value: string | null): value is ToolDensity =>
  value === "compact" || value === "comfortable" || value === "large";

const readInitialDensity = (): ToolDensity => {
  if (typeof window === "undefined") return "comfortable";
  const stored = window.localStorage?.getItem(DENSITY_STORAGE_KEY) ?? null;
  return isToolDensity(stored) ? stored : "comfortable";
};

const readCompactRail = () =>
  typeof window !== "undefined" &&
  window.matchMedia(COMPACT_RAIL_QUERY).matches;

const workflowFromSearch = (search: string | undefined) => {
  if (!search) return null;
  const workflow = new URLSearchParams(search).get("workflow");
  return workflow && WORKFLOW_IDS.has(workflow) ? workflow : null;
};

const SourceDocumentHeader = ({
  onChoose,
  onOpen,
  state,
}: {
  onChoose: () => void;
  onOpen: (document: SourceDocument) => void;
  state: SourceDocumentState;
}) => {
  const ready = state.status === "ready" ? state.document : null;
  const titleKey = ready
    ? "toolsPage.context.current"
    : state.status === "loading"
      ? "toolsPage.context.loading"
      : state.status === "unavailable"
        ? "toolsPage.context.unavailable"
        : "toolsPage.context.unbound";
  const hintKey = ready
    ? "toolsPage.context.currentHint"
    : state.status === "unavailable"
      ? "toolsPage.context.unavailableHint"
      : "toolsPage.context.unboundHint";
  return (
    <section
      className={`ibf-tools-page__context is-${state.status}`}
      aria-label={langFormat("toolsPage.context.aria")}
    >
      <span className="ibf-tools-page__context-icon">
        <Icon icon={ready ? "map" : "warning-sign"} size={18} />
      </span>
      <div className="ibf-tools-page__context-copy">
        <span>{langFormat("toolsPage.context.label")}</span>
        <strong>{ready?.name ?? langFormat(titleKey)}</strong>
        <small>
          {ready
            ? langFormat("toolsPage.context.meta", {
                length: new Intl.NumberFormat().format(ready.length),
                topology: langFormat(
                  ready.circular
                    ? "toolsPage.context.circular"
                    : "toolsPage.context.linear",
                ),
                version:
                  ready.version === null
                    ? ""
                    : langFormat("toolsPage.context.version", {
                        version: ready.version,
                      }),
              })
            : langFormat(hintKey)}
        </small>
      </div>
      <span className="ibf-tools-page__context-status">
        {langFormat(
          ready
            ? "toolsPage.context.bound"
            : state.status === "loading"
              ? "toolsPage.context.loading"
              : "toolsPage.context.required",
        )}
      </span>
      <Button
        small
        outlined
        icon={ready ? "arrow-left" : "folder-open"}
        loading={state.status === "loading"}
        disabled={state.status === "loading"}
        onClick={() => (ready ? onOpen(ready) : onChoose())}
      >
        {langFormat(
          ready ? "toolsPage.context.openMap" : "toolsPage.context.choose",
        )}
      </Button>
    </section>
  );
};

const ToolsPage = ({ history, location }: ToolsProps) => {
  const sourceRecordId = editorRecordIdFromToolsSearch(location?.search);
  const [query, setQuery] = useState("");
  const [activeSection, setActiveSection] = useState(
    () => workflowFromSearch(location?.search) ?? "analyze",
  );
  const [activeSurface, setActiveSurface] = useState<ToolSurface>(null);
  const [initialTool, setInitialTool] = useState<string | null>(null);
  const [density, setDensity] = useState<ToolDensity>(readInitialDensity);
  const [compactRail, setCompactRail] = useState(readCompactRail);
  const [sourceDocumentState, setSourceDocumentState] =
    useState<SourceDocumentState>(() =>
      sourceRecordId ? { status: "loading" } : { status: "unbound" },
    );

  useEffect(() => {
    let cancelled = false;
    if (!sourceRecordId) {
      setSourceDocumentState({ status: "unbound" });
      return () => {
        cancelled = true;
      };
    }
    setSourceDocumentState({ status: "loading" });
    void (async () => {
      try {
        if (sourceRecordId === "example") {
          if (!cancelled) {
            setSourceDocumentState({
              document: documentFromSequenceData(
                sourceRecordId,
                exampleSequenceData,
              ),
              status: "ready",
            });
          }
          return;
        }
        if (!isTauri()) {
          const demo = demoSequenceDataForId(sourceRecordId);
          if (!cancelled) {
            setSourceDocumentState(
              demo
                ? {
                    document: documentFromSequenceData(sourceRecordId, demo),
                    status: "ready",
                  }
                : { status: "unavailable" },
            );
          }
          return;
        }
        const record = await libraryClient.get(sourceRecordId);
        if (!cancelled) {
          setSourceDocumentState({
            document: documentFromRecord(record),
            status: "ready",
          });
        }
      } catch {
        if (!cancelled) setSourceDocumentState({ status: "unavailable" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sourceRecordId]);

  useEffect(() => {
    window.localStorage?.setItem(DENSITY_STORAGE_KEY, density);
  }, [density]);

  useEffect(() => {
    const workflow = workflowFromSearch(location?.search);
    if (workflow) setActiveSection(workflow);
  }, [location?.search]);

  useEffect(() => {
    const media = window.matchMedia(COMPACT_RAIL_QUERY);
    const update = () => setCompactRail(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  const sections = useMemo(
    () => listToolSections({ includePlanned: true, query }),
    [query],
  );
  const sectionCounts = useMemo(
    () =>
      new Map(sections.map((section) => [section.id, section.tools.length])),
    [sections],
  );
  const visibleSections = useMemo(
    () =>
      activeSection === "all"
        ? sections
        : sections.filter((section) => section.id === activeSection),
    [activeSection, sections],
  );
  const allTools = sections.flatMap((section) => section.tools);

  const isLaunchable = useCallback(
    (tool: ToolEntry) =>
      tool.status === "ready" && EDITOR_TOOL_ID_SET.has(tool.id),
    [],
  );

  const stats = useMemo(() => {
    const readyHere = allTools.filter((tool) => isLaunchable(tool)).length;
    const context = allTools.filter((tool) =>
      isOveLinkedEditorTool(tool.id),
    ).length;
    const pending = allTools.filter(
      (tool) =>
        tool.status !== "ready" ||
        (tool.status === "ready" && !isLaunchable(tool)),
    ).length;
    return { readyHere, context, pending };
  }, [allTools, isLaunchable]);

  const launchTool = useCallback(
    (tool: ToolEntry) => {
      const target = getEditorToolTarget(tool.id);
      if (!target || !isLaunchable(tool)) return;
      if (isOveLinkedEditorTool(tool.id)) {
        if (sourceDocumentState.status === "loading") return;
        if (sourceDocumentState.status !== "ready") {
          history.push("/library");
          return;
        }
        const route = editorToolRoute(tool.id, sourceDocumentState.document.id);
        if (route) history.push(route);
        return;
      }
      setInitialTool(tool.id);
      if (target.kind === "dialog") {
        setActiveSurface(target.surface as ToolSurface);
      }
    },
    [history, isLaunchable, sourceDocumentState],
  );

  const closeDialog = () => {
    setActiveSurface(null);
  };

  return (
    <div className="ibf-shell ibf-tools-shell">
      <SideRail active="tools" compact={compactRail} history={history} />
      <div
        className={`ibf-shell__main ibf-tools-page ibf-tools-page--density-${density}`}
      >
        <header className="ibf-tools-page__header">
          <div className="ibf-tools-page__identity">
            <h1>{langFormat("toolsPage.title")}</h1>
            <p>{langFormat("toolsPage.subtitle")}</p>
          </div>
          <div className="ibf-tools-page__stats" role="list">
            <span
              role="listitem"
              title={langFormat("toolsPage.stat.ready.hint")}
            >
              <strong>{stats.readyHere}</strong>
              {langFormat("toolsPage.stat.ready")}
            </span>
            <span
              role="listitem"
              title={langFormat("toolsPage.stat.context.hint")}
            >
              <strong>{stats.context}</strong>
              {langFormat("toolsPage.stat.context")}
            </span>
            <span
              role="listitem"
              title={langFormat("toolsPage.stat.pending.hint")}
            >
              <strong>{stats.pending}</strong>
              {langFormat("toolsPage.stat.pending")}
            </span>
          </div>
        </header>

        <SourceDocumentHeader
          state={sourceDocumentState}
          onChoose={() => history.push("/library")}
          onOpen={(document) =>
            history.push(`/editor/${encodeURIComponent(document.id)}`)
          }
        />

        <div className="ibf-tools-page__nav-label">
          <span>{langFormat("toolsPage.workflow.title")}</span>
          <em>{langFormat("toolsPage.workflow.hint")}</em>
        </div>
        <section
          className="ibf-tools-page__workflows"
          aria-label={langFormat("toolsPage.workflow.title")}
        >
          {WORKFLOW_SECTIONS.map((workflow) => (
            <button
              type="button"
              className={`ibf-tools-page__workflow${
                activeSection === workflow.id ? " is-active" : ""
              }`}
              key={workflow.id}
              aria-label={`${langFormat(workflow.titleKey)} · ${langFormat(
                workflow.detailKey,
              )}`}
              onClick={() => setActiveSection(workflow.id)}
            >
              <Icon icon={workflow.icon} size={16} />
              <span>
                <strong>{langFormat(workflow.titleKey)}</strong>
                <small>{langFormat(workflow.detailKey)}</small>
              </span>
              <em>{sectionCounts.get(workflow.id) ?? 0}</em>
            </button>
          ))}
        </section>

        <div className="ibf-tools-page__body">
          <aside className="ibf-tools-page__sidebar">
            <div className="ibf-tools-page__nav-label ibf-tools-page__nav-label--side">
              {langFormat("toolsPage.categories")}
            </div>
            <button
              type="button"
              className={`ibf-tools-page__section${
                activeSection === "all" ? " is-active" : ""
              }`}
              onClick={() => setActiveSection("all")}
            >
              <Icon icon="applications" size={14} />
              <span>{langFormat("toolsPage.all")}</span>
              <strong>{allTools.length}</strong>
            </button>
            {sections.map((section) => (
              <button
                type="button"
                className={`ibf-tools-page__section${
                  activeSection === section.id ? " is-active" : ""
                }`}
                key={section.id}
                onClick={() => setActiveSection(section.id)}
              >
                <Icon
                  icon={SECTION_ICONS[section.id] ?? "applications"}
                  size={14}
                />
                <span>{langFormat(`tools.section.${section.id}`)}</span>
                <strong>{section.tools.length}</strong>
              </button>
            ))}
          </aside>

          <main className="ibf-tools-page__main">
            <div className="ibf-tools-page__toolbar">
              <InputGroup
                fill
                leftIcon="search"
                value={query}
                placeholder={langFormat("tools.search.placeholder")}
                onChange={(event: ChangeEvent<HTMLInputElement>) =>
                  setQuery(event.currentTarget.value)
                }
              />
              <div
                className="ibf-tools-page__density"
                role="group"
                aria-label={langFormat("toolsPage.density.label")}
              >
                {TOOL_DENSITIES.map((densityOption) => (
                  <Button
                    key={densityOption}
                    minimal
                    small
                    active={density === densityOption}
                    icon={DENSITY_ICONS[densityOption]}
                    title={langFormat(`toolsPage.density.${densityOption}`)}
                    aria-label={langFormat(
                      `toolsPage.density.${densityOption}`,
                    )}
                    onClick={() => setDensity(densityOption)}
                  />
                ))}
              </div>
            </div>

            <div className="ibf-tools-page__sections">
              {visibleSections.some((section) => section.tools.length > 0) ? (
                visibleSections.map((section) =>
                  section.tools.length ? (
                    <section className="ibf-tools-page__group" key={section.id}>
                      <div className="ibf-tools-page__group-title">
                        <Icon
                          icon={SECTION_ICONS[section.id] ?? "applications"}
                          size={15}
                        />
                        <h2>{langFormat(`tools.section.${section.id}`)}</h2>
                        <span>{section.tools.length}</span>
                      </div>
                      <div className="ibf-tools-page__grid">
                        {section.tools.map((tool) => (
                          <ToolCard
                            key={tool.id}
                            tool={tool}
                            launchable={isLaunchable(tool)}
                            onLaunch={launchTool}
                            sourceStatus={sourceDocumentState.status}
                          />
                        ))}
                      </div>
                    </section>
                  ) : null,
                )
              ) : (
                <EmptyState>{langFormat("tools.empty")}</EmptyState>
              )}
            </div>
          </main>
        </div>

        <ToolDialogHost
          activeSurface={activeSurface}
          initialTool={initialTool}
          onClose={closeDialog}
        />
      </div>
    </div>
  );
};

export default ToolsPage;
