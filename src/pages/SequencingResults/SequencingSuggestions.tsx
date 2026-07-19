import { Button, Icon, InputGroup, Tag } from "@blueprintjs/core";
import { useEffect, useMemo, useState } from "react";

import {
  acceptSampleGroupReview,
  createSampleGroupingReview,
  editSampleGroupReview,
  rejectSampleGroupReview,
  SAMPLE_GROUP_STATUS,
} from "@/features/sequencing/sampleGroupingReview.js";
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
  onReviewChange?: (review: GroupingReview) => void;
  reads: SuggestionFile[];
};

type SuggestedFile = {
  conflicts: string[];
  fileId: string;
  metadata: { name: string };
  suggestedRole: string;
};

type SuggestedGroup = {
  confidence: string;
  conflicts: string[];
  fileIds: string[];
  groupId: string;
  suggestedSampleName: string | null;
};

type SuggestionResult = {
  files: SuggestedFile[];
  groups: SuggestedGroup[];
  schemaVersion: number;
};

type Assignment = { fileId: string; role: string };
type ReviewGroup = {
  assignments: Assignment[];
  conflicts: string[];
  groupId: string;
  sampleName: string;
  source: string;
  status: string;
};
export type GroupingReview = {
  audit: Array<{ outcome: string }>;
  files: Array<{
    fileId: string;
    metadata: { name: string; size?: number | null };
  }>;
  freshness: { reasonCodes: string[]; status: string };
  groups: ReviewGroup[];
  origin?: "managed";
  schemaVersion: number;
};
type GroupEditor = {
  assignments: Assignment[];
  groupId: string;
  sampleName: string;
};

const ROLE_KEYS: Record<string, string> = {
  [FILE_ROLE.CONSENSUS]: "sequencingResults.suggestions.role.consensus",
  [FILE_ROLE.SANGER_FORWARD]: "sequencingResults.suggestions.role.forward",
  [FILE_ROLE.SANGER_REVERSE]: "sequencingResults.suggestions.role.reverse",
  [FILE_ROLE.UNKNOWN]: "sequencingResults.suggestions.role.unassigned",
};

const statusKey = (status?: string): string => {
  if (status === SAMPLE_GROUP_STATUS.ACCEPTED) {
    return "sequencingResults.suggestions.status.accepted";
  }
  if (status === SAMPLE_GROUP_STATUS.REJECTED) {
    return "sequencingResults.suggestions.status.rejected";
  }
  return "sequencingResults.suggestions.status.pending";
};

const SequencingSuggestions = ({
  onReviewChange,
  reads,
}: SequencingSuggestionsProps) => {
  const suggestion = useMemo<SuggestionResult>(
    () =>
      suggestSequencingSampleGroups(
        reads.map((read) => ({ name: read.name, size: read.bytes })),
      ) as SuggestionResult,
    [reads],
  );
  const [review, setReview] = useState<GroupingReview | null>(null);
  const [editor, setEditor] = useState<GroupEditor | null>(null);
  const [blockedGroupId, setBlockedGroupId] = useState<string | null>(null);

  useEffect(() => {
    setReview(createSampleGroupingReview(suggestion) as GroupingReview);
    setEditor(null);
    setBlockedGroupId(null);
  }, [suggestion]);

  useEffect(() => {
    if (review) onReviewChange?.(review);
  }, [onReviewChange, review]);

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

  if (!review) return null;
  if (visibleGroups.length === 0) {
    return reads.length > 0 ? (
      <section className="ibf-seq-intel ibf-seq-intel--suggestions">
        <div className="ibf-seq-intel__heading">
          <div>
            <Icon icon="people" size={14} />
            <strong>{langFormat("sequencingResults.suggestions.title")}</strong>
          </div>
          <Tag minimal>
            {langFormat("sequencingResults.suggestions.session")}
          </Tag>
        </div>
        <p>{langFormat("sequencingResults.suggestions.noSuggestion")}</p>
      </section>
    ) : null;
  }

  const updateReview = (next: GroupingReview, groupId: string) => {
    setReview(next);
    setBlockedGroupId(
      next.audit.at(-1)?.outcome === "blocked" ? groupId : null,
    );
  };

  const beginEdit = (group: ReviewGroup) => {
    setEditor({
      assignments: group.assignments.map((assignment) => ({ ...assignment })),
      groupId: group.groupId,
      sampleName: group.sampleName,
    });
    setBlockedGroupId(null);
  };

  return (
    <section className="ibf-seq-intel ibf-seq-intel--suggestions">
      <div className="ibf-seq-intel__heading">
        <div>
          <Icon icon="people" size={14} />
          <strong>{langFormat("sequencingResults.suggestions.title")}</strong>
        </div>
        <Tag minimal>{langFormat("sequencingResults.suggestions.session")}</Tag>
      </div>
      <p>{langFormat("sequencingResults.suggestions.disclaimer")}</p>
      <ul className="ibf-seq-intel__suggestion-list">
        {visibleGroups.map((suggestedGroup) => {
          const group = review.groups.find(
            (item) => item.groupId === suggestedGroup.groupId,
          );
          if (!group) return null;
          const editing = editor?.groupId === group.groupId;
          return (
            <li className={`is-${group.status}`} key={suggestedGroup.groupId}>
              <div className="ibf-seq-intel__suggestion-main">
                {editing && editor ? (
                  <div className="ibf-seq-intel__group-editor">
                    <label>
                      <span>
                        {langFormat("sequencingResults.suggestions.sampleName")}
                      </span>
                      <InputGroup
                        value={editor.sampleName}
                        onChange={(event) =>
                          setEditor({
                            ...editor,
                            sampleName: event.currentTarget.value,
                          })
                        }
                      />
                    </label>
                    <div className="ibf-seq-intel__assignment-list">
                      {editor.assignments.map((assignment, index) => {
                        const file = filesById.get(assignment.fileId);
                        return (
                          <label key={assignment.fileId}>
                            <span>
                              {file?.metadata.name ?? assignment.fileId}
                            </span>
                            <select
                              aria-label={langFormat(
                                "sequencingResults.suggestions.fileRole",
                                {
                                  name:
                                    file?.metadata.name ?? assignment.fileId,
                                },
                              )}
                              value={assignment.role}
                              onChange={(event) => {
                                const assignments = editor.assignments.map(
                                  (item, itemIndex) =>
                                    itemIndex === index
                                      ? {
                                          ...item,
                                          role: event.currentTarget.value,
                                        }
                                      : item,
                                );
                                setEditor({ ...editor, assignments });
                              }}
                            >
                              {Object.entries(ROLE_KEYS).map(([role, key]) => (
                                <option key={role} value={role}>
                                  {langFormat(key)}
                                </option>
                              ))}
                            </select>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <>
                    <strong>
                      {group.sampleName ||
                        langFormat("sequencingResults.suggestions.unnamed")}
                    </strong>
                    <span>
                      {group.assignments
                        .map((assignment) => {
                          const file = filesById.get(assignment.fileId);
                          const roleKey = ROLE_KEYS[assignment.role];
                          return `${file?.metadata.name ?? assignment.fileId} · ${
                            roleKey ? langFormat(roleKey) : assignment.role
                          }`;
                        })
                        .join("  |  ")}
                    </span>
                    <small>
                      {langFormat("sequencingResults.suggestions.basis", {
                        confidence: langFormat(
                          `sequencingResults.suggestions.confidence.${suggestedGroup.confidence}`,
                        ),
                      })}
                    </small>
                  </>
                )}
                {group.conflicts.length > 0 ? (
                  <small className="is-warning">
                    {langFormat("sequencingResults.suggestions.conflictCount", {
                      count: group.conflicts.length,
                    })}
                  </small>
                ) : null}
                {blockedGroupId === group.groupId ? (
                  <small className="is-error" role="alert">
                    {langFormat("sequencingResults.suggestions.blocked")}
                  </small>
                ) : null}
              </div>
              <div className="ibf-seq-intel__suggestion-actions">
                <Tag minimal>{langFormat(statusKey(group.status))}</Tag>
                {editing && editor ? (
                  <>
                    <Button
                      small
                      intent="primary"
                      disabled={!editor.sampleName.trim()}
                      onClick={() => {
                        const next = editSampleGroupReview(
                          review,
                          group.groupId,
                          editor,
                        ) as GroupingReview;
                        updateReview(next, group.groupId);
                        setEditor(null);
                      }}
                    >
                      {langFormat("sequencingResults.suggestions.saveEdit")}
                    </Button>
                    <Button small minimal onClick={() => setEditor(null)}>
                      {langFormat("sequencingResults.suggestions.cancelEdit")}
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      small
                      intent="primary"
                      onClick={() =>
                        updateReview(
                          acceptSampleGroupReview(
                            review,
                            group.groupId,
                          ) as GroupingReview,
                          group.groupId,
                        )
                      }
                    >
                      {langFormat("sequencingResults.suggestions.accept")}
                    </Button>
                    <Button small onClick={() => beginEdit(group)}>
                      {langFormat("sequencingResults.suggestions.edit")}
                    </Button>
                    <Button
                      small
                      minimal
                      onClick={() =>
                        updateReview(
                          rejectSampleGroupReview(
                            review,
                            group.groupId,
                          ) as GroupingReview,
                          group.groupId,
                        )
                      }
                    >
                      {langFormat("sequencingResults.suggestions.reject")}
                    </Button>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export default SequencingSuggestions;
