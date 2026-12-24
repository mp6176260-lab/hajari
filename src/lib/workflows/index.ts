import { daily, defineSchedule, registerWorkflows } from "@lovable.dev/workflows-sdk";

import { cleanupExpiredRecords } from "./cleanup-expired-records";

const cleanupSchedule = defineSchedule({
  id: "daily-cleanup",
  workflow: cleanupExpiredRecords,
  cadence: daily({ at: [2] }),
  timeZone: "Asia/Kolkata",
  input: {},
  overlapPolicy: "skip",
  enabled: true,
});

export default registerWorkflows({ workflows: [cleanupExpiredRecords], triggers: [cleanupSchedule] });
