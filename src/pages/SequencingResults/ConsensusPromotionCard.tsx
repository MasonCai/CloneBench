import { Button, Icon, Tag } from "@blueprintjs/core";

import { langFormat } from "@/lang";

type ConsensusPromotionCardProps = {
  circular: boolean;
  desktopRuntime: boolean;
  error: string | null;
  fileName: string;
  onPromote: () => void;
  promoting: boolean;
};

const ConsensusPromotionCard = ({
  circular,
  desktopRuntime,
  error,
  fileName,
  onPromote,
  promoting,
}: ConsensusPromotionCardProps) => (
  <section className="ibf-seq-results__consensus-promotion">
    <span className="ibf-seq-results__consensus-promotion-icon">
      <Icon icon="endorsed" size={20} />
    </span>
    <div>
      <div className="ibf-seq-results__consensus-promotion-title">
        <strong>{langFormat("sequencingResults.promotion.title")}</strong>
        <Tag minimal>{langFormat("sequencingResults.promotion.badge")}</Tag>
      </div>
      <p>
        {langFormat("sequencingResults.promotion.body", {
          file: fileName,
          topology: langFormat(
            circular
              ? "sequencingResults.analysis.circular"
              : "sequencingResults.analysis.linear",
          ),
        })}
      </p>
      {!desktopRuntime ? (
        <small>{langFormat("sequencingResults.promotion.desktopOnly")}</small>
      ) : null}
      {error ? (
        <div className="ibf-seq-results__error" role="alert">
          {error}
        </div>
      ) : null}
    </div>
    <Button
      icon="add-to-artifact"
      intent="primary"
      disabled={!desktopRuntime}
      loading={promoting}
      onClick={onPromote}
    >
      {langFormat("sequencingResults.promotion.action")}
    </Button>
  </section>
);

export default ConsensusPromotionCard;
