import { Icon, Tag } from "@blueprintjs/core";
import { useMemo } from "react";

import {
  FILE_ROLE,
  suggestSequencingSampleGroups,
} from "@/features/sequencing/suggestSampleGroups.js";
import { langFormat } from "@/lang";

type SuggestionFile = {
  name: string;
  bytes?: number;
};

type SequencingSuggestionsProps = {
  reads: SuggestionFile[];
};

type SuggestedFile = {
  conflicts: string[];
  fileId: string;
  suggestedRole: string;
};

type SuggestedGroup = {
  conflicts: string[];
  fileIds: string[];
  groupId: string;
  suggestedSampleName: string | null;
};

type SuggestionResult = {
  files: SuggestedFile[];
  groups: SuggestedGroup[];
};

const ROLE_KEYS: Record<string, string> = {
  [FILE_ROLE.CONSENSUS]: "sequencingResults.suggestions.role.consensus",
  [FILE_ROLE.SANGER_FORWARD]: "sequencingResults.suggestions.role.forward",
  [FILE_ROLE.SANGER_REVERSE]: "sequencingResults.suggestions.role.reverse",
};

const SequencingSuggestions = ({ reads }: SequencingSuggestionsProps) => {
  const suggestion = useMemo<SuggestionResult>(
    () =>
      suggestSequencingSampleGroups(
        reads.map((read) => ({ name: read.name, size: read.bytes })),
      ) as SuggestionResult,
    [reads],
  );
  const filesById = useMemo(
    () => new Map(suggestion.files.map((file) => [file.fileId, file])),
    [suggestion.files],
  );
  const visibleGroups = suggestion.groups.filter((group) =>
    group.fileIds.some((fileId) => {
      const role = filesById.get(fileId)?.suggestedRole;
      return Boolean(role && ROLE_KEYS[role]);
    }),
  );

  if (visibleGroups.length === 0) return null;

  return (
    <section className="ibf-seq-intel ibf-seq-intel--suggestions">
      <div className="ibf-seq-intel__heading">
        <div>
          <Icon icon="people" size={14} />
          <strong>{langFormat("sequencingResults.suggestions.title")}</strong>
        </div>
        <Tag minimal>
          {langFormat("sequencingResults.suggestions.unconfirmed")}
        </Tag>
      </div>
      <p>{langFormat("sequencingResults.suggestions.disclaimer")}</p>
      <ul className="ibf-seq-intel__suggestion-list">
        {visibleGroups.map((group) => {
          const memberFiles = group.fileIds
            .map((fileId) => filesById.get(fileId))
            .filter(Boolean);
          const conflictCount =
            group.conflicts.length +
            memberFiles.reduce(
              (total, file) => total + (file?.conflicts.length ?? 0),
              0,
            );
          return (
            <li key={group.groupId}>
              <div>
                <strong>
                  {group.suggestedSampleName ??
                    langFormat("sequencingResults.suggestions.unnamed")}
                </strong>
                <span>
                  {memberFiles
                    .map((file) => {
                      const key = file ? ROLE_KEYS[file.suggestedRole] : null;
                      return key ? langFormat(key) : null;
                    })
                    .filter(Boolean)
                    .join(" + ")}
                </span>
              </div>
              <Tag minimal intent={conflictCount > 0 ? "warning" : "none"}>
                {conflictCount > 0
                  ? langFormat("sequencingResults.suggestions.review")
                  : langFormat("sequencingResults.suggestions.ready")}
              </Tag>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export default SequencingSuggestions;
