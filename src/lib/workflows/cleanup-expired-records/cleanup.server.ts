import { supabaseAdmin } from "@/integrations/supabase/client.server";

export async function runCleanup(): Promise<{
  attendance: number;
  transactions: number;
  assignments: number;
}> {
  const { data, error } = await supabaseAdmin.rpc("cleanup_expired_records");
  if (error) throw new Error(`Cleanup failed: ${error.message}`);
  const counts = (data ?? {}) as Record<string, unknown>;
  return {
    attendance: Number(counts["attendance"] ?? 0),
    transactions: Number(counts["transactions"] ?? 0),
    assignments: Number(counts["assignments"] ?? 0),
  };
}
