import { langFormat } from "@/lang";

export type ConstructionHistorySummary = {
  assumptions: string[];
  createdAt: string | null;
  enzymes: string[];
  junctions: Array<{
    leftEnzyme?: string | null;
    pos?: number;
    rightEnzyme?: string | null;
  }>;
  method: string;
  primers: Array<{ name?: string }>;
  sources: Array<{
    documentName?: string;
    documentVersion?: number | null;
    end?: number;
    role?: string;
    sourceKind?: string;
    start?: number;
  }>;
  steps: Array<{ note?: string; op?: string }>;
  warnings: string[];
};

const recordedAt = (value: string | null) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
};

const stepLabel = (op: string | undefined, index: number) => {
  if (!op) return langFormat("editor.construction.step", { index: index + 1 });
  const key = `cloneTools.workflow.${op}`;
  const translated = langFormat(key);
  return translated === key ? op : translated;
};

const stepNote = (op: string | undefined, note: string | undefined) => {
  if (!op) return note ?? "";
  const key = `cloneTools.stepNote.${op}`;
  const translated = langFormat(key);
  return translated === key ? (note ?? "") : translated;
};

const ConstructionHistoryPanel = ({
  construction,
}: {
  construction: ConstructionHistorySummary;
}) => {
  const timestamp = recordedAt(construction.createdAt);
  return (
    <details className="ibf-editor__construction" open>
      <summary>
        {langFormat("editor.construction.title")} · {construction.method}
        {timestamp
          ? ` · ${langFormat("editor.construction.recordedAt", {
              timestamp,
            })}`
          : ""}
      </summary>
      <div className="ibf-editor__construction-grid">
        <div>
          <strong>{langFormat("editor.construction.sources")}</strong>
          <ul>
            {construction.sources.map((source, index) => (
              <li key={`${source.documentName}:${source.role}:${index}`}>
                {langFormat(`cloneTools.sourceRole.${source.role}`)}:{" "}
                {source.documentName}
                {source.sourceKind !== "manual" && source.documentVersion
                  ? ` · ${langFormat("cloneTools.sourceVersion", {
                      version: source.documentVersion,
                    })}`
                  : source.sourceKind === "manual"
                    ? ` · ${langFormat("cloneTools.sourceManual")}`
                    : ` · ${langFormat("cloneTools.sourceCurrent")}`}
                {Number.isInteger(source.start) && Number.isInteger(source.end)
                  ? ` · ${Number(source.start) + 1}-${Number(source.end) + 1} bp`
                  : ""}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <strong>{langFormat("editor.construction.inputs")}</strong>
          <span>
            {langFormat("editor.construction.summary", {
              enzymes: construction.enzymes.join(", ") || "—",
              primers: construction.primers.length,
              steps: construction.steps.length,
            })}
          </span>
        </div>
        {construction.steps.length ? (
          <div>
            <strong>{langFormat("editor.construction.steps")}</strong>
            <ol>
              {construction.steps.map((step, index) => (
                <li key={`${step.op ?? "step"}:${index}`}>
                  {stepLabel(step.op, index)}
                  {stepNote(step.op, step.note)
                    ? ` — ${stepNote(step.op, step.note)}`
                    : ""}
                </li>
              ))}
            </ol>
          </div>
        ) : null}
        {construction.junctions.length ? (
          <div>
            <strong>{langFormat("editor.construction.junctions")}</strong>
            <ul>
              {construction.junctions.map((junction, index) => (
                <li key={`${junction.pos ?? "unknown"}:${index}`}>
                  {langFormat("editor.construction.junction", {
                    index: index + 1,
                    left: junction.leftEnzyme || "—",
                    position: junction.pos ?? "—",
                    right: junction.rightEnzyme || "—",
                  })}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {construction.warnings.length || construction.assumptions.length ? (
          <div className="ibf-editor__construction-review">
            <strong>{langFormat("editor.construction.review")}</strong>
            <ul>
              {construction.warnings.map((warning, index) => (
                <li key={`warning:${index}`}>{warning}</li>
              ))}
              {construction.assumptions.map((assumption, index) => (
                <li key={`assumption:${index}`}>{assumption}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </details>
  );
};

export default ConstructionHistoryPanel;
