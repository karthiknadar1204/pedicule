import { expect, test } from "bun:test";
import { refreshedSeoDeliveryStatus } from "../../src/lib/seo/delivery-status";
import type {
  SeoDeliverySummary,
  SeoPullRequestState,
} from "../../src/lib/seo/types";

const remote = {
  branch: "pedicule/seo-test",
  treeSha: "a".repeat(40),
  commitSha: "b".repeat(40),
  pullRequestNumber: 12,
  pullRequestUrl: "https://github.com/acme/site/pull/12",
  headSha: "b".repeat(40),
};
const state: SeoPullRequestState = {
  state: "deployment_pending",
  remote,
  checks: [],
  mergedCommitSha: "c".repeat(40),
  detail: "Merged; deployment is checked separately.",
};
const previous = {
  status: "live_verified",
  remote,
  pullRequestState: state,
  publication: {
    verified: true,
    checkedAt: "2026-12-08T07:00:00Z",
    checks: [],
  },
} satisfies Pick<
  SeoDeliverySummary,
  "status" | "remote" | "pullRequestState" | "publication"
>;

test("a GitHub refresh retains verified publication only for the same approved and merged identities", () => {
  expect(refreshedSeoDeliveryStatus({ previous, current: state })).toBe(
    "live_verified",
  );
  expect(
    refreshedSeoDeliveryStatus({
      previous,
      current: { ...state, state: "merged" },
    }),
  ).toBe("live_verified");
  expect(
    refreshedSeoDeliveryStatus({
      previous,
      current: { ...state, remote: { ...remote, headSha: "d".repeat(40) } },
    }),
  ).toBe("deployment_pending");
  expect(
    refreshedSeoDeliveryStatus({
      previous,
      current: { ...state, mergedCommitSha: "e".repeat(40) },
    }),
  ).toBe("deployment_pending");
  expect(
    refreshedSeoDeliveryStatus({
      previous,
      current: { ...state, state: "needs_review" },
    }),
  ).toBe("needs_review");
  expect(
    refreshedSeoDeliveryStatus({
      previous: { ...previous, status: "deployment_pending" },
      current: state,
    }),
  ).toBe("deployment_pending");
  expect(
    refreshedSeoDeliveryStatus({
      previous: {
        ...previous,
        publication: { ...previous.publication, verified: false },
      },
      current: state,
    }),
  ).toBe("deployment_pending");
});
