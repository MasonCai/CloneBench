import "./CompareToolsDialog.css";

import { Checkbox, Dialog } from "@blueprintjs/core";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";

import {
  comparisonFeatureRange,
  comparisonVariantRange,
} from "@/features/compare/comparisonResultRanges.js";
import { featureDiff } from "@/features/compare/featureDiff.js";
import { mapDiffReport } from "@/features/compare/mapDiffReport.js";
import { sequenceDiff } from "@/features/compare/sequenceDiff.js";
import { compareSequenceSet } from "@/features/compare/sequenceSet.js";
import { parseFasta } from "@/features/formats/fastaTools.js";
import { canonicalSequence } from "@/features/tools/resultArtifactContext.js";
import { langFormat } from "@/lang";

import { toolLabel } from "./toolLabel";

// Tools > Compare surface. Thin UI over deterministic compare engines; sequence
// alignment, variant calling, circular handling, and duplicate grouping stay in
// src/features/compare.

const DialogBox = Dialog as unknown as (props: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  icon: string;
  className: string;
  children: ReactNode;
}) => JSX.Element;

const ToolSurface = ({
  children,
  isOpen,
  onClose,
  presentation,
}: {
  children: ReactNode;
  isOpen: boolean;
  onClose: () => void;
  presentation: "dialog" | "dock";
}) =>
  presentation === "dock" ? (
    <section className="ibf-compare ibf-compare--dock ibf-tool-dock">
      {children}
    </section>
  ) : (
    <DialogBox
      isOpen={isOpen}
      onClose={onClose}
      title={langFormat("compareTools.title")}
      icon="comparison"
      className="ibf-compare"
    >
      {children}
    </DialogBox>
  );

const COMPARE_TOOLS = [
  { id: "compare.sequence-diff", label: "Sequence diff", mode: "diff" },
  { id: "compare.feature-diff", label: "Feature diff", mode: "feature" },
  {
    id: "compare.sequence-set",
    label: "Sequence set comparison",
    mode: "set",
  },
  {
    id: "compare.map-diff-report",
    label: "Map diff report",
    mode: "map",
  },
] as const;

type CompareToolId = (typeof COMPARE_TOOLS)[number]["id"];
type CompareRangeResultMeta = {
  color?: string;
  id: string;
  inputLength?: number;
  inputScope?: "manual" | "whole_sequence";
  kind: "comparison" | "variant";
  label: string;
  parameters?: Record<string, boolean | number | string>;
  sourceCircular?: boolean;
  sourceSequence?: string;
  toolId: string;
};
type ComparePreviewRange = (
  start: number,
  end: number,
  result?: CompareRangeResultMeta,
) => void;
type CompareVariant = {
  type: string;
  pos: number;
  ref?: string;
  alt?: string;
  length?: number;
};
type CompareFeature = {
  end: number;
  id?: string | null;
  name?: string;
  start: number;
  strand?: number | null;
  type?: string;
};

type SequenceDiffResult = {
  ok: boolean;
  variants: CompareVariant[];
  summary: { editDistance: number | null };
  alignment: { reference: string; markers: string; query: string } | null;
  warnings?: string[];
  reason?: string;
};

type SequenceSetResult = {
  ok: boolean;
  groups: {
    key: string;
    length: number;
    representative: { id: unknown };
    records: { id: unknown; orientation: string; rotation: number }[];
  }[];
  summary: {
    validRecords: number;
    uniqueGroups: number;
    duplicateRecords: number;
  } | null;
  warnings?: string[];
  reason?: string;
};
type FeatureDiffResult = {
  added: CompareFeature[];
  changed: {
    before: CompareFeature;
    after: CompareFeature;
    changes: unknown[];
  }[];
  ok: boolean;
  reason?: string;
  removed: CompareFeature[];
  summary: {
    addedCount: number;
    changedCount: number;
    removedCount: number;
    unchangedCount: number;
  };
  warnings?: string[];
};
type MapDiffReportResult = {
  features: FeatureDiffResult | null;
  ok: boolean;
  reason?: string;
  report: { text: string } | null;
  sequence: SequenceDiffResult | null;
  summary: {
    editDistance: number | null;
    featureAddedCount: number;
    featureChangedCount: number;
    featureRemovedCount: number;
    variantCount: number;
    warningCount: number;
  } | null;
  warnings?: string[];
};
const runFeatureDiff = featureDiff as unknown as (
  referenceFeatures: unknown,
  queryFeatures: unknown,
  options?: { circular?: boolean; sequenceLength?: number },
) => FeatureDiffResult;
const runMapDiffReport = mapDiffReport as unknown as (input: {
  circular?: boolean;
  query: { features: unknown; name: string; sequence: string };
  reference: { features: unknown; name: string; sequence: string };
}) => MapDiffReportResult;

const DEFAULT_REF = "ATGACCATGATTACGCCAAGCTTGATATCGAATTC";
const DEFAULT_QUERY = "ATGACCATGATTACGCTAAGCTTGATATCGAATTC";
const DEFAULT_REF_FEATURES = JSON.stringify(
  [
    { id: "prom", name: "pBAD", type: "promoter", start: 2, end: 12 },
    { id: "cds", name: "GFP", type: "CDS", start: 14, end: 31, strand: 1 },
  ],
  null,
  2,
);
const DEFAULT_QUERY_FEATURES = JSON.stringify(
  [
    { id: "prom", name: "pBAD", type: "promoter", start: 2, end: 12 },
    { id: "cds", name: "GFPuv", type: "CDS", start: 15, end: 32, strand: 1 },
    { id: "tag", name: "His tag", type: "misc_feature", start: 32, end: 36 },
  ],
  null,
  2,
);
const DEFAULT_SET = [
  ">plasmid_A",
  "ATGACCATGATTACGCCAAG",
  ">plasmid_B_same",
  "ATGACCATGATTACGCCAAG",
  ">plasmid_C_rc",
  "CTTGGCGTAATCATGGTCAT",
].join("\n");

const parseJsonValue = (value: string) => {
  try {
    return { ok: true, value: JSON.parse(value) };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : String(error),
      value: null,
    };
  }
};

const compactLength = (value: string) => value.replace(/\s/g, "").length;
const lineCount = (value: string) =>
  value.trim() ? value.split(/\r?\n/).length : 0;

const warningLabel = (warning: string) =>
  warning === "plasmid-scale-snv-only"
    ? langFormat("compareTools.warning.fastSnvOnly")
    : warning;

const VariantTable = ({
  circular,
  mapLinked,
  onPreviewRange,
  referenceLength,
  sourceSequence,
  toolId,
  variants,
}: {
  circular: boolean;
  mapLinked: boolean;
  onPreviewRange?: ComparePreviewRange;
  referenceLength: number;
  sourceSequence: string;
  toolId: CompareToolId;
  variants: CompareVariant[];
}) =>
  variants.length ? (
    <div className="ibf-compare__table-wrap">
      <table className="ibf-compare__table">
        <thead>
          <tr>
            <th>{langFormat("compareTools.col.type")}</th>
            <th>{langFormat("compareTools.col.position")}</th>
            <th>{langFormat("compareTools.col.ref")}</th>
            <th>{langFormat("compareTools.col.alt")}</th>
          </tr>
        </thead>
        <tbody>
          {variants.map((variant, index) => {
            const range = comparisonVariantRange(variant, referenceLength, {
              circular,
            });
            return (
              <tr key={`${variant.type}:${variant.pos}:${index}`}>
                <td>{variant.type}</td>
                <td>
                  {onPreviewRange && range ? (
                    <button
                      type="button"
                      className="ibf-compare__position"
                      disabled={!mapLinked}
                      title={
                        mapLinked
                          ? langFormat("compareTools.previewOnMap")
                          : langFormat("compareTools.referenceMismatch")
                      }
                      onClick={() =>
                        onPreviewRange(range.start, range.end, {
                          color: "#dc2626",
                          id: `${toolId}-${variant.type}-${variant.pos}-${index}`,
                          inputLength: referenceLength,
                          inputScope: "whole_sequence",
                          kind: "variant",
                          label: langFormat("compareTools.result.variant", {
                            position: variant.pos + 1,
                            type: variant.type.toUpperCase(),
                          }),
                          parameters: {
                            circular,
                            variantLength: Math.max(1, variant.length ?? 1),
                            variantType: variant.type,
                          },
                          sourceCircular: circular,
                          sourceSequence,
                          toolId,
                        })
                      }
                    >
                      {variant.pos + 1}
                    </button>
                  ) : (
                    variant.pos + 1
                  )}
                </td>
                <td>{variant.ref || "—"}</td>
                <td>{variant.alt || "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  ) : (
    <div className="ibf-compare__ok">
      {langFormat("compareTools.noVariants")}
    </div>
  );

const SequenceSetTable = ({
  groups,
}: {
  groups: {
    key: string;
    length: number;
    representative: { id: unknown };
    records: { id: unknown; orientation: string; rotation: number }[];
  }[];
}) => (
  <div className="ibf-compare__table-wrap">
    <table className="ibf-compare__table">
      <thead>
        <tr>
          <th>{langFormat("compareTools.col.group")}</th>
          <th>{langFormat("compareTools.col.length")}</th>
          <th>{langFormat("compareTools.col.records")}</th>
        </tr>
      </thead>
      <tbody>
        {groups.map((group, index) => (
          <tr key={`${String(group.representative.id)}:${index}`}>
            <td>{String(group.representative.id)}</td>
            <td>{group.length}</td>
            <td>
              {group.records
                .map(
                  (record) =>
                    `${String(record.id)} (${record.orientation}${
                      record.rotation ? ` +${record.rotation}` : ""
                    })`,
                )
                .join(", ")}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const FeatureDiffTable = ({
  circular,
  mapLinked,
  onPreviewRange,
  referenceLength,
  result,
  sourceSequence,
  toolId,
}: {
  circular: boolean;
  mapLinked: boolean;
  onPreviewRange?: ComparePreviewRange;
  referenceLength: number;
  result: FeatureDiffResult;
  sourceSequence: string;
  toolId: CompareToolId;
}) => {
  const rows = [
    ...result.changed.map((change) => ({
      feature: change.before,
      status: "changed" as const,
    })),
    ...result.removed.map((feature) => ({
      feature,
      status: "removed" as const,
    })),
    ...result.added.map((feature) => ({
      feature,
      status: "added" as const,
    })),
  ];
  return (
    <div className="ibf-compare__table-wrap">
      <table className="ibf-compare__table">
        <thead>
          <tr>
            <th>{langFormat("compareTools.col.type")}</th>
            <th>{langFormat("compareTools.col.records")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ feature, status }, index) => {
            const range =
              status === "added"
                ? null
                : comparisonFeatureRange(feature, referenceLength, {
                    circular,
                  });
            const name =
              feature.name ||
              feature.type ||
              langFormat("compareTools.unnamedFeature");
            const rangeLabel = `${feature.start + 1}–${feature.end}`;
            return (
              <tr key={`${status}:${feature.id ?? name}:${index}`}>
                <td>{langFormat(`compareTools.featureStatus.${status}`)}</td>
                <td>
                  {range && onPreviewRange ? (
                    <button
                      type="button"
                      className="ibf-compare__position"
                      disabled={!mapLinked}
                      title={
                        mapLinked
                          ? langFormat("compareTools.previewOnMap")
                          : langFormat("compareTools.referenceMismatch")
                      }
                      onClick={() =>
                        onPreviewRange(range.start, range.end, {
                          color: status === "removed" ? "#dc2626" : "#7c3aed",
                          id: `${toolId}-${status}-${range.start}-${range.end}-${index}`,
                          inputLength: referenceLength,
                          inputScope: "whole_sequence",
                          kind: "comparison",
                          label: langFormat("compareTools.result.feature", {
                            name,
                            status: langFormat(
                              `compareTools.featureStatus.${status}`,
                            ),
                          }),
                          parameters: { circular, changeType: status },
                          sourceCircular: circular,
                          sourceSequence,
                          toolId,
                        })
                      }
                    >
                      {name} · {rangeLabel}
                    </button>
                  ) : (
                    <span>
                      {name} · {rangeLabel}
                      {status === "added"
                        ? ` · ${langFormat("compareTools.queryOnly")}`
                        : ""}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

const CompareToolsDialog = ({
  isOpen,
  onClose,
  initialTool,
  initialReferenceSequence,
  initialReferenceFeatures,
  initialCircular,
  initialName,
  onPreviewRange,
  presentation = "dialog",
}: {
  isOpen: boolean;
  onClose: () => void;
  initialTool?: string | null;
  initialReferenceSequence?: string | null;
  initialReferenceFeatures?: unknown;
  initialCircular?: boolean;
  initialName?: string | null;
  onPreviewRange?: ComparePreviewRange;
  presentation?: "dialog" | "dock";
}) => {
  const [activeId, setActiveId] = useState<CompareToolId>(
    "compare.sequence-diff",
  );
  const [reference, setReference] = useState(DEFAULT_REF);
  const [query, setQuery] = useState(DEFAULT_QUERY);
  const [diffCircular, setDiffCircular] = useState(false);
  const [referenceFeatures, setReferenceFeatures] =
    useState(DEFAULT_REF_FEATURES);
  const [queryFeatures, setQueryFeatures] = useState(DEFAULT_QUERY_FEATURES);
  const [setText, setSetText] = useState(DEFAULT_SET);
  const [setCircular, setSetCircular] = useState(false);
  const [setReverse, setSetReverse] = useState(true);
  const loadedReferenceRef = useRef<string | null>(null);

  useEffect(() => {
    if (
      isOpen &&
      initialTool &&
      COMPARE_TOOLS.some((tool) => tool.id === initialTool)
    ) {
      setActiveId(initialTool as CompareToolId);
    }
  }, [isOpen, initialTool]);

  useEffect(() => {
    const next = initialReferenceSequence?.trim() ?? "";
    if (!isOpen || !next || next === loadedReferenceRef.current) return;
    loadedReferenceRef.current = next;
    setReference(next);
    setQuery(next);
    if (typeof initialCircular === "boolean") {
      setDiffCircular(initialCircular);
    }
    if (initialReferenceFeatures !== undefined) {
      const serialized = JSON.stringify(
        initialReferenceFeatures ?? [],
        null,
        2,
      );
      setReferenceFeatures(serialized);
      setQueryFeatures(serialized);
    }
  }, [
    initialCircular,
    initialReferenceFeatures,
    initialReferenceSequence,
    isOpen,
  ]);

  const active =
    COMPARE_TOOLS.find((tool) => tool.id === activeId) ?? COMPARE_TOOLS[0];
  const referenceLength = canonicalSequence(reference).length;
  const referenceMapLinked = Boolean(
    initialReferenceSequence &&
      canonicalSequence(reference) ===
        canonicalSequence(initialReferenceSequence) &&
      diffCircular === Boolean(initialCircular),
  );
  const diffResult = useMemo(
    () =>
      sequenceDiff(reference, query, {
        circular: diffCircular,
      }) as SequenceDiffResult,
    [diffCircular, query, reference],
  );
  const setResult = useMemo<SequenceSetResult>(() => {
    const parsed = parseFasta(setText, { alphabet: "dna" });
    if (!parsed.ok) return { ...parsed, groups: [], summary: null };
    return compareSequenceSet(parsed.records, {
      circular: setCircular,
      considerReverseComplement: setReverse,
    }) as SequenceSetResult;
  }, [setCircular, setReverse, setText]);
  const featureResult = useMemo<FeatureDiffResult>(() => {
    const ref = parseJsonValue(referenceFeatures);
    const qry = parseJsonValue(queryFeatures);
    if (!ref.ok || !qry.ok) {
      return {
        added: [],
        changed: [],
        ok: false,
        reason: ref.reason ?? qry.reason,
        removed: [],
        summary: {
          addedCount: 0,
          changedCount: 0,
          removedCount: 0,
          unchangedCount: 0,
        },
      };
    }
    return runFeatureDiff(ref.value, qry.value, {
      circular: diffCircular,
      sequenceLength: compactLength(reference),
    });
  }, [diffCircular, queryFeatures, reference, referenceFeatures]);
  const mapResult = useMemo<MapDiffReportResult>(() => {
    const refFeatures = parseJsonValue(referenceFeatures);
    const qryFeatures = parseJsonValue(queryFeatures);
    if (!refFeatures.ok || !qryFeatures.ok) {
      return {
        features: null,
        ok: false,
        reason: refFeatures.reason ?? qryFeatures.reason,
        report: null,
        sequence: null,
        summary: null,
      };
    }
    return runMapDiffReport({
      circular: diffCircular,
      query: { name: "query", sequence: query, features: qryFeatures.value },
      reference: {
        name: "reference",
        sequence: reference,
        features: refFeatures.value,
      },
    });
  }, [diffCircular, query, queryFeatures, reference, referenceFeatures]);

  return (
    <ToolSurface isOpen={isOpen} onClose={onClose} presentation={presentation}>
      <div className="ibf-compare__body">
        <nav
          className="ibf-compare__nav"
          aria-label={langFormat("compareTools.title")}
        >
          {COMPARE_TOOLS.map((tool) => (
            <button
              type="button"
              key={tool.id}
              className={`ibf-compare__nav-item${tool.id === active.id ? " is-active" : ""}`}
              onClick={() => setActiveId(tool.id)}
            >
              {toolLabel({ id: tool.id, label: tool.label })}
            </button>
          ))}
        </nav>
        <div className="ibf-compare__panel">
          {initialReferenceSequence ? (
            <div className="ibf-compare__context" role="status">
              <strong>{langFormat("compareTools.currentMapReference")}</strong>
              <span>
                {initialName || langFormat("editor.untitled")} ·{" "}
                {initialReferenceSequence.length} bp ·{" "}
                {langFormat(
                  initialCircular ? "cloneTools.circular" : "cloneTools.linear",
                )}
              </span>
              <small>
                {langFormat(
                  referenceMapLinked
                    ? "compareTools.currentMapReferenceHint"
                    : "compareTools.referenceMismatch",
                )}
              </small>
            </div>
          ) : null}
          {active.mode === "diff" ? (
            <>
              <div className="ibf-compare__split">
                <label className="ibf-compare__field">
                  <span className="ibf-compare__field-head">
                    <span>{langFormat("compareTools.reference")}</span>
                    <span className="ibf-compare__field-meta">
                      {langFormat("compareTools.sequenceMeta", {
                        count: String(compactLength(reference)),
                        lines: String(lineCount(reference)),
                      })}
                    </span>
                  </span>
                  <textarea
                    value={reference}
                    onChange={(e) => setReference(e.currentTarget.value)}
                  />
                </label>
                <label className="ibf-compare__field">
                  <span className="ibf-compare__field-head">
                    <span>{langFormat("compareTools.query")}</span>
                    <span className="ibf-compare__field-meta">
                      {langFormat("compareTools.sequenceMeta", {
                        count: String(compactLength(query)),
                        lines: String(lineCount(query)),
                      })}
                    </span>
                  </span>
                  <textarea
                    value={query}
                    onChange={(e) => setQuery(e.currentTarget.value)}
                  />
                </label>
              </div>
              <Checkbox
                checked={diffCircular}
                label={langFormat("compareTools.circular")}
                onChange={(e) =>
                  setDiffCircular(
                    e.currentTarget instanceof HTMLInputElement &&
                      e.currentTarget.checked,
                  )
                }
              />
              <div className="ibf-compare__summary">
                {diffResult.ok
                  ? langFormat("compareTools.diffSummary", {
                      distance: String(diffResult.summary.editDistance),
                      variants: String(diffResult.variants.length),
                    })
                  : diffResult.reason}
              </div>
              {diffResult.ok ? (
                <>
                  <VariantTable
                    circular={diffCircular}
                    mapLinked={referenceMapLinked}
                    onPreviewRange={onPreviewRange}
                    referenceLength={referenceLength}
                    sourceSequence={reference}
                    toolId="compare.sequence-diff"
                    variants={diffResult.variants}
                  />
                  {diffResult.alignment ? (
                    <pre className="ibf-compare__alignment">
                      {diffResult.alignment.reference}
                      {"\n"}
                      {diffResult.alignment.markers}
                      {"\n"}
                      {diffResult.alignment.query}
                    </pre>
                  ) : null}
                  {diffResult.warnings?.length ? (
                    <div className="ibf-compare__warnings">
                      <strong>{langFormat("compareTools.warnings")}</strong>
                      <ul>
                        {diffResult.warnings.map((warning) => (
                          <li key={warning}>{warningLabel(warning)}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </>
              ) : null}
            </>
          ) : active.mode === "set" ? (
            <>
              <label className="ibf-compare__field">
                <span className="ibf-compare__field-head">
                  <span>{langFormat("compareTools.fastaSet")}</span>
                  <span className="ibf-compare__field-meta">
                    {langFormat("compareTools.setMeta", {
                      records: String(setResult.summary?.validRecords ?? 0),
                      lines: String(lineCount(setText)),
                    })}
                  </span>
                </span>
                <textarea
                  value={setText}
                  onChange={(e) => setSetText(e.currentTarget.value)}
                />
              </label>
              <div className="ibf-compare__checks">
                <Checkbox
                  checked={setCircular}
                  label={langFormat("compareTools.circular")}
                  onChange={(e) =>
                    setSetCircular(
                      e.currentTarget instanceof HTMLInputElement &&
                        e.currentTarget.checked,
                    )
                  }
                />
                <Checkbox
                  checked={setReverse}
                  label={langFormat("compareTools.reverseEquivalent")}
                  onChange={(e) =>
                    setSetReverse(
                      e.currentTarget instanceof HTMLInputElement &&
                        e.currentTarget.checked,
                    )
                  }
                />
              </div>
              <div className="ibf-compare__summary">
                {setResult.ok && setResult.summary
                  ? langFormat("compareTools.setSummary", {
                      total: String(setResult.summary.validRecords),
                      groups: String(setResult.summary.uniqueGroups),
                      duplicates: String(setResult.summary.duplicateRecords),
                    })
                  : setResult.reason}
              </div>
              {setResult.ok ? (
                <SequenceSetTable groups={setResult.groups} />
              ) : null}
              {setResult.warnings?.length ? (
                <div className="ibf-compare__warnings">
                  <strong>{langFormat("compareTools.warnings")}</strong>
                  <ul>
                    {setResult.warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </>
          ) : active.mode === "feature" ? (
            <>
              <div className="ibf-compare__split">
                <label className="ibf-compare__field">
                  <span>{langFormat("compareTools.referenceFeatures")}</span>
                  <textarea
                    value={referenceFeatures}
                    onChange={(e) =>
                      setReferenceFeatures(e.currentTarget.value)
                    }
                  />
                </label>
                <label className="ibf-compare__field">
                  <span>{langFormat("compareTools.queryFeatures")}</span>
                  <textarea
                    value={queryFeatures}
                    onChange={(e) => setQueryFeatures(e.currentTarget.value)}
                  />
                </label>
              </div>
              <Checkbox
                checked={diffCircular}
                label={langFormat("compareTools.circular")}
                onChange={(e) =>
                  setDiffCircular(
                    e.currentTarget instanceof HTMLInputElement &&
                      e.currentTarget.checked,
                  )
                }
              />
              <div className="ibf-compare__summary">
                {featureResult.ok
                  ? langFormat("compareTools.featureSummary", {
                      added: String(featureResult.summary.addedCount),
                      changed: String(featureResult.summary.changedCount),
                      removed: String(featureResult.summary.removedCount),
                    })
                  : featureResult.reason}
              </div>
              {featureResult.ok ? (
                <FeatureDiffTable
                  circular={diffCircular}
                  mapLinked={referenceMapLinked}
                  onPreviewRange={onPreviewRange}
                  referenceLength={referenceLength}
                  result={featureResult}
                  sourceSequence={reference}
                  toolId="compare.feature-diff"
                />
              ) : null}
            </>
          ) : (
            <>
              <div className="ibf-compare__split">
                <label className="ibf-compare__field">
                  <span className="ibf-compare__field-head">
                    <span>{langFormat("compareTools.reference")}</span>
                    <span className="ibf-compare__field-meta">
                      {langFormat("compareTools.sequenceMeta", {
                        count: String(compactLength(reference)),
                        lines: String(lineCount(reference)),
                      })}
                    </span>
                  </span>
                  <textarea
                    value={reference}
                    onChange={(e) => setReference(e.currentTarget.value)}
                  />
                </label>
                <label className="ibf-compare__field">
                  <span className="ibf-compare__field-head">
                    <span>{langFormat("compareTools.query")}</span>
                    <span className="ibf-compare__field-meta">
                      {langFormat("compareTools.sequenceMeta", {
                        count: String(compactLength(query)),
                        lines: String(lineCount(query)),
                      })}
                    </span>
                  </span>
                  <textarea
                    value={query}
                    onChange={(e) => setQuery(e.currentTarget.value)}
                  />
                </label>
              </div>
              <div className="ibf-compare__split">
                <label className="ibf-compare__field">
                  <span>{langFormat("compareTools.referenceFeatures")}</span>
                  <textarea
                    value={referenceFeatures}
                    onChange={(e) =>
                      setReferenceFeatures(e.currentTarget.value)
                    }
                  />
                </label>
                <label className="ibf-compare__field">
                  <span>{langFormat("compareTools.queryFeatures")}</span>
                  <textarea
                    value={queryFeatures}
                    onChange={(e) => setQueryFeatures(e.currentTarget.value)}
                  />
                </label>
              </div>
              <Checkbox
                checked={diffCircular}
                label={langFormat("compareTools.circular")}
                onChange={(e) =>
                  setDiffCircular(
                    e.currentTarget instanceof HTMLInputElement &&
                      e.currentTarget.checked,
                  )
                }
              />
              <div className="ibf-compare__summary">
                {mapResult.ok && mapResult.summary
                  ? langFormat("compareTools.mapSummary", {
                      features: String(
                        mapResult.summary.featureChangedCount +
                          mapResult.summary.featureAddedCount +
                          mapResult.summary.featureRemovedCount,
                      ),
                      variants: String(mapResult.summary.variantCount),
                    })
                  : mapResult.reason}
              </div>
              {mapResult.sequence?.ok ? (
                <VariantTable
                  circular={diffCircular}
                  mapLinked={referenceMapLinked}
                  onPreviewRange={onPreviewRange}
                  referenceLength={referenceLength}
                  sourceSequence={reference}
                  toolId="compare.map-diff-report"
                  variants={mapResult.sequence.variants}
                />
              ) : null}
              {mapResult.features?.ok ? (
                <FeatureDiffTable
                  circular={diffCircular}
                  mapLinked={referenceMapLinked}
                  onPreviewRange={onPreviewRange}
                  referenceLength={referenceLength}
                  result={mapResult.features}
                  sourceSequence={reference}
                  toolId="compare.map-diff-report"
                />
              ) : null}
              {mapResult.report ? (
                <pre className="ibf-compare__alignment">
                  {mapResult.report.text}
                </pre>
              ) : null}
            </>
          )}
        </div>
      </div>
    </ToolSurface>
  );
};

export default CompareToolsDialog;
