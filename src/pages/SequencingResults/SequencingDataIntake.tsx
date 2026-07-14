import { Button, Checkbox, Icon } from "@blueprintjs/core";
import type { ChangeEvent, MutableRefObject, ReactNode } from "react";

import { SEQUENCING_METHOD } from "@/features/sequencing/sequencingModality.js";
import { langFormat } from "@/lang";
import type { SequenceSummary } from "@/services/tauri/libraryClient";

type ReferenceSource = "file" | "library";
type SequencingMethod = "sanger" | "short_read" | "long_read";

type SequencingDataIntakeProps = {
  circular: boolean;
  desktopRuntime: boolean;
  libraryRefId: string;
  libraryReferences: SequenceSummary[];
  manualMethod: SequencingMethod | "";
  modality: {
    observationKind: string;
    suggestedMethod: string;
  };
  onChooseReads: (event: ChangeEvent<HTMLInputElement>) => void;
  onChooseReference: (event: ChangeEvent<HTMLInputElement>) => void;
  onChooseSet: (event: ChangeEvent<HTMLInputElement>) => void;
  onCircularChange: (circular: boolean) => void;
  onLibraryRefChange: (id: string) => void;
  onManualMethodChange: (method: SequencingMethod | "") => void;
  onRefSourceChange: (source: ReferenceSource) => void;
  readsCount: number;
  readsInput: MutableRefObject<HTMLInputElement | null>;
  readsMeta: string;
  referenceInput: MutableRefObject<HTMLInputElement | null>;
  referenceMeta: string;
  refSource: ReferenceSource;
  running: boolean;
  setInput: MutableRefObject<HTMLInputElement | null>;
};

const FilePickRow = ({
  label,
  meta,
  children,
}: {
  label: string;
  meta: string;
  children: ReactNode;
}) => (
  <div className="ibf-seq-results__pick-row">
    <div>
      <span>{label}</span>
      <small>{meta}</small>
    </div>
    {children}
  </div>
);

const SetupStep = ({
  className = "",
  children,
  hint,
  index,
  title,
}: {
  className?: string;
  children: ReactNode;
  hint: string;
  index: string;
  title: string;
}) => (
  <section
    className={`ibf-seq-results__setup-step${className ? ` ${className}` : ""}`}
  >
    <div className="ibf-seq-results__step-title">
      <span>{index}</span>
      <div>
        <strong>{title}</strong>
        <small>{hint}</small>
      </div>
    </div>
    {children}
  </section>
);

const SequencingDataIntake = ({
  circular,
  desktopRuntime,
  libraryRefId,
  libraryReferences,
  manualMethod,
  modality,
  onChooseReads,
  onChooseReference,
  onChooseSet,
  onCircularChange,
  onLibraryRefChange,
  onManualMethodChange,
  onRefSourceChange,
  readsCount,
  readsInput,
  readsMeta,
  referenceInput,
  referenceMeta,
  refSource,
  running,
  setInput,
}: SequencingDataIntakeProps) => (
  <aside className="ibf-seq-results__intake">
    <input
      ref={referenceInput}
      type="file"
      className="ibf-seq-results__file-input"
      accept=".gb,.gbk,.fasta,.fa,.txt"
      disabled={running}
      onChange={onChooseReference}
    />
    <input
      ref={readsInput}
      type="file"
      className="ibf-seq-results__file-input"
      accept=".gb,.gbk,.fasta,.fa,.ab1,.abif,.fastq,.fq,.gz,.txt"
      disabled={running}
      multiple
      onChange={onChooseReads}
    />
    <input
      ref={setInput}
      type="file"
      className="ibf-seq-results__file-input"
      accept=".gb,.gbk,.fasta,.fa,.ab1,.abif,.fastq,.fq,.gz,.txt"
      disabled={running}
      multiple
      onChange={onChooseSet}
    />

    <section className="ibf-seq-results__quick-import">
      <span className="ibf-seq-results__quick-icon">
        <Icon icon="folder-open" size={18} />
      </span>
      <div>
        <strong>{langFormat("sequencingResults.importSet")}</strong>
        <span>{langFormat("sequencingResults.importSet.hint")}</span>
      </div>
      <Button
        small
        intent="primary"
        icon="import"
        disabled={running}
        onClick={() => setInput.current?.click()}
      >
        {langFormat("sequencingResults.importSet.action")}
      </Button>
    </section>

    <SetupStep
      className="is-reference"
      index="1"
      title={langFormat("sequencingResults.step.reference")}
      hint={langFormat("sequencingResults.step.referenceHint")}
    >
      <div className="ibf-seq-results__source-toggle">
        <Button
          small
          active={refSource === "file"}
          icon="document-open"
          disabled={running}
          onClick={() => onRefSourceChange("file")}
        >
          {langFormat("sequencingResults.refSource.file")}
        </Button>
        <Button
          small
          active={refSource === "library"}
          icon="database"
          disabled={running}
          onClick={() => onRefSourceChange("library")}
        >
          {langFormat("sequencingResults.refSource.library")}
        </Button>
      </div>

      {refSource === "file" ? (
        <FilePickRow
          label={langFormat("sequencingResults.reference")}
          meta={referenceMeta}
        >
          <Button
            icon="document-open"
            small
            disabled={running}
            onClick={() => referenceInput.current?.click()}
          >
            {langFormat("sequencingResults.chooseReference")}
          </Button>
        </FilePickRow>
      ) : (
        <div className="ibf-seq-results__library-picker">
          <label>
            <span>{langFormat("sequencingResults.reference")}</span>
            <select
              className="ibf-seq-results__lib-select"
              value={libraryRefId}
              disabled={!desktopRuntime || running}
              aria-label={langFormat("sequencingResults.refSource.library")}
              onChange={(event) =>
                onLibraryRefChange(event.currentTarget.value)
              }
            >
              <option value="">
                {langFormat("sequencingResults.library.placeholder")}
              </option>
              {libraryReferences.map((record) => (
                <option key={record.id} value={record.id}>
                  {record.name}
                </option>
              ))}
            </select>
          </label>
          <small>{referenceMeta}</small>
        </div>
      )}
    </SetupStep>

    <SetupStep
      className="is-reads"
      index="2"
      title={langFormat("sequencingResults.step.reads")}
      hint={langFormat("sequencingResults.step.readsHint")}
    >
      <FilePickRow
        label={langFormat("sequencingResults.reads")}
        meta={readsMeta}
      >
        <Button
          icon="import"
          small
          disabled={running}
          onClick={() => readsInput.current?.click()}
        >
          {langFormat("sequencingResults.chooseReads")}
        </Button>
      </FilePickRow>
    </SetupStep>

    <SetupStep
      className="is-settings"
      index="3"
      title={langFormat("sequencingResults.step.settings")}
      hint={langFormat("sequencingResults.step.settingsHint")}
    >
      <label className="ibf-seq-results__method-picker">
        <span>{langFormat("sequencingResults.method.label")}</span>
        <select
          value={manualMethod}
          disabled={running || readsCount === 0}
          onChange={(event) =>
            onManualMethodChange(
              event.currentTarget.value as SequencingMethod | "",
            )
          }
        >
          <option value="">
            {langFormat("sequencingResults.method.auto", {
              method: langFormat(
                `sequencingResults.method.${modality.suggestedMethod}`,
              ),
            })}
          </option>
          <option value={SEQUENCING_METHOD.SANGER}>
            {langFormat("sequencingResults.method.sanger")}
          </option>
          <option value={SEQUENCING_METHOD.SHORT_READ}>
            {langFormat("sequencingResults.method.short_read")}
          </option>
          <option value={SEQUENCING_METHOD.LONG_READ}>
            {langFormat("sequencingResults.method.long_read")}
          </option>
        </select>
        <small>
          {langFormat("sequencingResults.method.observation", {
            kind: langFormat(
              `sequencingResults.observation.${modality.observationKind}`,
            ),
          })}
        </small>
      </label>
      <Checkbox
        checked={circular}
        disabled={running}
        onChange={(event) => onCircularChange(event.currentTarget.checked)}
      >
        {langFormat("verify.circular.label")}
      </Checkbox>
      <div className="ibf-seq-results__source-note">
        <Icon icon="offline" size={14} />
        <span>{langFormat("sequencingResults.localOnly")}</span>
      </div>
    </SetupStep>
  </aside>
);

export default SequencingDataIntake;
