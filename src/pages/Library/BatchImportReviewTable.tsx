import { Tag } from "@blueprintjs/core";

import { langFormat } from "@/lang";

import type {
  ImportErrorMap,
  ImportPlanEntry,
  PreflightResult,
} from "./batchImportTypes";

const formatCount = (value: number) =>
  new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(value);

const BatchImportReviewTable = ({
  importErrors,
  planEntries,
  preflight,
  successfulIds,
}: {
  importErrors: ImportErrorMap;
  planEntries?: ImportPlanEntry[];
  preflight: PreflightResult;
  successfulIds: Set<string>;
}) => (
  <section className="ibf-batch-import__section">
    <h3>{langFormat("library.batchImport.records.title")}</h3>
    <div className="ibf-batch-import__table-wrap">
      <table className="ibf-batch-import__table">
        <thead>
          <tr>
            <th>{langFormat("library.batchImport.column.status")}</th>
            <th>{langFormat("library.batchImport.column.name")}</th>
            <th>{langFormat("library.batchImport.column.source")}</th>
            <th>{langFormat("library.batchImport.column.format")}</th>
            <th>{langFormat("library.batchImport.column.length")}</th>
            <th>{langFormat("library.batchImport.column.topology")}</th>
          </tr>
        </thead>
        <tbody>
          {preflight.files.flatMap((file) => {
            if (file.status === "blocked") {
              return [
                <tr className="is-blocked" key={file.id}>
                  <td>
                    <Tag intent="danger" minimal>
                      {langFormat("library.batchImport.status.blocked")}
                    </Tag>
                  </td>
                  <td colSpan={5}>
                    <strong>{file.fileName}</strong>
                    <ul>
                      {file.blockingErrors.map((error) => (
                        <li key={`${file.id}:${error.code}`}>
                          {error.message}
                        </li>
                      ))}
                    </ul>
                  </td>
                </tr>,
              ];
            }

            return file.records.map((record) => {
              const entry = planEntries?.find(
                (candidate) => candidate.id === record.id,
              );
              const imported = successfulIds.has(record.id);
              const importError = importErrors[record.id];
              return (
                <tr
                  className={importError ? "is-blocked" : undefined}
                  key={record.id}
                >
                  <td>
                    {imported ? (
                      <Tag intent="success" minimal icon="tick">
                        {langFormat("library.batchImport.status.imported")}
                      </Tag>
                    ) : importError ? (
                      <Tag intent="danger" minimal icon="error">
                        {langFormat("library.batchImport.status.failed")}
                      </Tag>
                    ) : entry?.action === "skip" ? (
                      <Tag minimal>
                        {langFormat("library.batchImport.status.skipped")}
                      </Tag>
                    ) : record.status === "warning" ? (
                      <Tag intent="warning" minimal icon="warning-sign">
                        {langFormat("library.batchImport.status.warning")}
                      </Tag>
                    ) : (
                      <Tag minimal icon="tick-circle">
                        {langFormat("library.batchImport.status.ready")}
                      </Tag>
                    )}
                  </td>
                  <td>
                    <strong>{entry?.resolvedName ?? record.name}</strong>
                    {entry?.action === "rename" ? (
                      <span className="ibf-batch-import__detail">
                        {langFormat("library.batchImport.renamedFrom", {
                          name: entry.originalName,
                        })}
                      </span>
                    ) : null}
                    {record.warnings.length > 0 ? (
                      <ul>
                        {record.warnings.map((warning) => (
                          <li key={`${record.id}:${warning}`}>{warning}</li>
                        ))}
                      </ul>
                    ) : null}
                    {importError ? (
                      <span className="ibf-batch-import__error">
                        {importError}
                      </span>
                    ) : null}
                  </td>
                  <td>{record.fileName}</td>
                  <td>{record.format.toUpperCase()}</td>
                  <td>{formatCount(record.length)}</td>
                  <td>
                    {langFormat(
                      record.circular
                        ? "library.batchImport.topology.circular"
                        : "library.batchImport.topology.linear",
                    )}
                  </td>
                </tr>
              );
            });
          })}
        </tbody>
      </table>
    </div>
  </section>
);

export default BatchImportReviewTable;
