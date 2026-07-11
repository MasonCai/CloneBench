import "./ToolInputContextHeader.css";

import { Button, Icon } from "@blueprintjs/core";

import { langFormat } from "@/lang";

import type { ToolInputScope } from "./ToolsLauncher";

export type ToolInputDocumentContext = {
  checksum?: string;
  circular: boolean;
  id: string;
  length: number;
  name: string;
  version?: number;
};

export type ToolInputSelectionContext = {
  crossesOrigin: boolean;
  end: number;
  length: number;
  sequence: string;
  start: number;
};

export type ToolInputFeatureContext = ToolInputSelectionContext & {
  codonStart: number;
  id?: string;
  name: string;
  strand: 1 | -1;
  type: string;
};

export type ToolInputContext = {
  document?: ToolInputDocumentContext | null;
  feature?: ToolInputFeatureContext | null;
  selection?: ToolInputSelectionContext | null;
};

const scopeAvailable = (
  scope: ToolInputScope,
  context: ToolInputContext | undefined,
  availability: Partial<Record<ToolInputScope, boolean>> | undefined,
) => {
  if (availability?.[scope] !== undefined) return availability[scope];
  if (scope === "whole_sequence") return Boolean(context?.document);
  if (scope === "selection") return Boolean(context?.selection);
  if (scope === "feature") return Boolean(context?.feature);
  return true;
};

const scopeDetail = (
  scope: ToolInputScope,
  context: ToolInputContext | undefined,
) => {
  if (scope === "whole_sequence" && context?.document) {
    return langFormat("toolContext.wholeMeta", {
      count: context.document.length,
    });
  }
  if (scope === "selection" && context?.selection) {
    return langFormat(
      context.selection.crossesOrigin
        ? "toolContext.selectionCrossMeta"
        : "toolContext.selectionMeta",
      {
        count: context.selection.length,
        end: context.selection.end + 1,
        start: context.selection.start + 1,
      },
    );
  }
  if (scope === "feature" && context?.feature) {
    const feature = context.feature;
    return langFormat(
      feature.crossesOrigin
        ? "toolContext.featureCrossMeta"
        : "toolContext.featureMeta",
      {
        count: feature.length,
        end: feature.end + 1,
        frame: `${feature.strand === -1 ? "−" : "+"}${feature.codonStart + 1}`,
        name: feature.name,
        start: feature.start + 1,
        strand: feature.strand === -1 ? "−" : "+",
        type: feature.type,
      },
    );
  }
  if (scope === "feature") return langFormat("toolContext.featureUnavailable");
  return langFormat("toolContext.manualMeta");
};

const ToolInputContextHeader = ({
  allowedScopes,
  availableScopes,
  context,
  notice,
  onScopeChange,
  scope,
  scopeDetails,
  scopeLabel,
  scopeNames,
  showFingerprint = false,
}: {
  allowedScopes: ToolInputScope[];
  availableScopes?: Partial<Record<ToolInputScope, boolean>>;
  context?: ToolInputContext;
  notice?: string | null;
  onScopeChange: (scope: ToolInputScope) => void;
  scope: ToolInputScope;
  scopeDetails?: Partial<Record<ToolInputScope, string>>;
  scopeLabel?: string;
  scopeNames?: Partial<Record<ToolInputScope, string>>;
  showFingerprint?: boolean;
}) => (
  <section
    className="ibf-tool-context"
    aria-label={langFormat("toolContext.aria")}
    data-input-scope={scope}
    data-document-checksum={context?.document?.checksum ?? undefined}
    data-feature-type={context?.feature?.type ?? undefined}
  >
    <div className="ibf-tool-context__source">
      <span className="ibf-tool-context__icon">
        <Icon icon={context?.document ? "map" : "edit"} size={15} />
      </span>
      <div>
        <span>{langFormat("toolContext.source")}</span>
        <strong>
          {context?.document?.name ?? langFormat("toolContext.unbound")}
        </strong>
        <small>
          {context?.document
            ? langFormat("toolContext.documentMeta", {
                count: context.document.length,
                topology: langFormat(
                  context.document.circular
                    ? "library.topo.circular"
                    : "library.topo.linear",
                ),
              })
            : langFormat("toolContext.unboundHint")}
        </small>
        {showFingerprint && context?.document?.checksum ? (
          <small className="ibf-tool-context__fingerprint">
            {langFormat(
              context.document.version === undefined
                ? "toolContext.fingerprintOnly"
                : "toolContext.fingerprint",
              {
                checksum: `${context.document.checksum.slice(7, 19)}…`,
                version: String(context.document.version ?? ""),
              },
            )}
          </small>
        ) : null}
      </div>
    </div>
    <div className="ibf-tool-context__scope">
      <span>{scopeLabel ?? langFormat("toolContext.scopeLabel")}</span>
      <div
        role="group"
        aria-label={scopeLabel ?? langFormat("toolContext.scopeLabel")}
      >
        {allowedScopes.map((option) => {
          const available = scopeAvailable(option, context, availableScopes);
          return (
            <Button
              key={option}
              small
              minimal
              active={scope === option}
              disabled={!available}
              title={
                available
                  ? (scopeDetails?.[option] ?? scopeDetail(option, context))
                  : langFormat("toolContext.scopeUnavailable")
              }
              onClick={() => onScopeChange(option)}
            >
              {scopeNames?.[option] ??
                langFormat(`toolContext.scope.${option}`)}
            </Button>
          );
        })}
      </div>
      <small>{scopeDetails?.[scope] ?? scopeDetail(scope, context)}</small>
    </div>
    {notice ? <div className="ibf-tool-context__notice">{notice}</div> : null}
  </section>
);

export default ToolInputContextHeader;
