import type {
  SeoDeliveryStatus,
  SeoDeliverySummary,
  SeoPullRequestState,
} from "./types";

export function refreshedSeoDeliveryStatus({
  previous,
  current,
}: {
  previous: Pick<
    SeoDeliverySummary,
    "status" | "publication" | "remote" | "pullRequestState"
  >;
  current: SeoPullRequestState;
}): SeoDeliveryStatus {
  return previous.status === "live_verified" &&
    previous.publication?.verified &&
    (current.state === "merged" || current.state === "deployment_pending") &&
    current.remote.headSha === previous.remote.headSha &&
    current.mergedCommitSha === previous.pullRequestState?.mergedCommitSha
    ? "live_verified"
    : current.state;
}
