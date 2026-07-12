// Deterministic editor next-action suggestions.
//
// This is not an AI engine and it does not make biological conclusions. It
// turns already-computed local editor state into explainable workflow shortcuts
// that a later AI copilot can cite after deterministic checks run.

const toCount = (value) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
};

const baseAction = ({
  actionId,
  icon,
  labelKey,
  priority,
  reasonKey,
  reasonParams = {},
  toolId,
}) => ({
  actionId,
  icon,
  labelKey,
  priority,
  reasonKey,
  reasonParams,
  toolId,
});

export const suggestEditorNextActions = ({
  commonFeatureCandidateCount = 0,
  featureCount = 0,
  hasVerificationResult = false,
  limit = 4,
  primerCount = 0,
  sequenceLength = 0,
} = {}) => {
  const length = toCount(sequenceLength);
  if (!length) return [];

  const commonFeatures = toCount(commonFeatureCandidateCount);
  const features = toCount(featureCount);
  const primers = toCount(primerCount);
  const suggestions = [];

  if (commonFeatures > 0) {
    suggestions.push(
      baseAction({
        actionId: "annotate-common-features",
        icon: "annotation",
        labelKey: "sidepanel.next.action.annotate",
        priority: 100,
        reasonKey: "sidepanel.next.reason.commonFeatures",
        reasonParams: { count: commonFeatures },
        toolId: "analyze.common-feature-annotation",
      }),
    );
  } else if (features === 0) {
    suggestions.push(
      baseAction({
        actionId: "review-common-features",
        icon: "annotation",
        labelKey: "sidepanel.next.action.annotate",
        priority: 85,
        reasonKey: "sidepanel.next.reason.noFeatures",
        toolId: "analyze.common-feature-annotation",
      }),
    );
  }

  suggestions.push(
    baseAction({
      actionId: "plan-clone",
      icon: "git-branch",
      labelKey: "sidepanel.next.action.clone",
      priority: features > 0 ? 80 : 70,
      reasonKey:
        features > 0
          ? "sidepanel.next.reason.cloneAnnotated"
          : "sidepanel.next.reason.cloneUnannotated",
      reasonParams: { count: features },
      toolId: "clone.plan",
    }),
  );

  suggestions.push(
    baseAction({
      actionId: "design-primers",
      icon: "lab-test",
      labelKey: "sidepanel.next.action.primers",
      priority: primers > 0 ? 62 : 75,
      reasonKey:
        primers > 0
          ? "sidepanel.next.reason.primersExisting"
          : "sidepanel.next.reason.primersMissing",
      reasonParams: { count: primers },
      toolId: "primers.design-pcr",
    }),
  );

  suggestions.push(
    baseAction({
      actionId: "verify-sequence",
      icon: "tick-circle",
      labelKey: "sidepanel.next.action.verify",
      priority: hasVerificationResult ? 50 : 65,
      reasonKey: hasVerificationResult
        ? "sidepanel.next.reason.verifyExisting"
        : "sidepanel.next.reason.verifyMissing",
      toolId: "verify.parse-and-verify",
    }),
  );

  return suggestions
    .sort(
      (a, b) => b.priority - a.priority || a.actionId.localeCompare(b.actionId),
    )
    .slice(0, Math.max(0, toCount(limit)));
};
