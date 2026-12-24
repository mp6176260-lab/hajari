import { prisma } from "./prisma.js";
import { toNumber } from "./domain.js";
import type { BalanceSums } from "./serializers.js";

/** Aggregates exact Decimal totals per worker directly in PostgreSQL. */
export async function getBalanceSumsByWorkerIds(
  workerIds: string[],
  contractorId?: string,
): Promise<Map<string, BalanceSums>> {
  const result = new Map<string, BalanceSums>();
  if (workerIds.length === 0) return result;

  const where = {
    workerId: { in: workerIds },
    ...(contractorId ? { contractorId } : {}),
  };

  const [attGroups, payGroups, advGroups] = await Promise.all([
    prisma.attendance.groupBy({
      by: ["workerId"],
      where,
      _sum: { wageAmount: true },
    }),
    prisma.payment.groupBy({
      by: ["workerId", "type"],
      where,
      _sum: { amount: true },
    }),
    prisma.advance.groupBy({
      by: ["workerId"],
      where,
      _sum: { amount: true },
    }),
  ]);

  const ensure = (id: string): BalanceSums => {
    let entry = result.get(id);
    if (!entry) {
      entry = { earned: 0, bonus: 0, payment: 0, advance: 0, deduction: 0 };
      result.set(id, entry);
    }
    return entry;
  };

  for (const row of attGroups) {
    ensure(row.workerId).earned = toNumber(row._sum.wageAmount);
  }
  for (const row of payGroups) {
    const entry = ensure(row.workerId);
    const amount = toNumber(row._sum.amount);
    if (row.type === "BONUS") entry.bonus = amount;
    else if (row.type === "PAYMENT") entry.payment = amount;
    else if (row.type === "DEDUCTION") entry.deduction = amount;
  }
  for (const row of advGroups) {
    ensure(row.workerId).advance = toNumber(row._sum.amount);
  }

  return result;
}
