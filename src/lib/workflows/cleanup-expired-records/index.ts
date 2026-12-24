import { createWorkflow } from "@lovable.dev/workflows-sdk";

import { runCleanup } from "./cleanup.server";

export const cleanupExpiredRecords = createWorkflow({
  id: "cleanup-expired-records",
  version: "v1",
  description: "Removes attendance, money and assignment records older than 8 months.",
}).handler(async (ctx) => {
  const removed = await ctx.step("remove-expired-records", () => runCleanup(), {
    retry: { maxAttempts: 3, backoff: "exponential", baseMs: 2000 },
    meta: {
      title: "Remove expired records",
      description: `Deletes history older than 8 months for every contractor.
- Removes attendance and money records dated more than 8 months ago.
- Before removing them, adds their money effect to each worker's carried-forward balance, so balances stay the same.
- Removes work assignments that ended more than 8 months ago; assignments still running are kept.
- Never removes contractor or worker accounts, or locations.`,
    },
  });
  return removed;
});
