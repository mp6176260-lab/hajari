import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { USERNAME_PATTERN, WORKER_EMAIL_DOMAIN } from "./labour";

type Result = { ok: true } | { ok: false; error: string };

const password = z.string().min(8).max(72);

const createSchema = z.object({
  username: z.string().trim().toLowerCase().regex(USERNAME_PATTERN),
  password,
  full_name: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(30),
  daily_wage: z.number().min(0).max(10_000_000),
  opening_balance: z.number().min(-1_000_000_000).max(1_000_000_000),
  joined_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

const NOT_ALLOWED: Result = { ok: false, error: "Only a contractor can do this." };
const USERNAME_TAKEN: Result = { ok: false, error: "That username is already taken." };
const MISSING_ADMIN_KEY: Result = {
  ok: false,
  error:
    "Server is missing SUPABASE_SERVICE_ROLE_KEY in .env.local. Add it (without VITE_) and restart the dev server.",
};

function hasAdminEnv(): boolean {
  return Boolean(process.env["SUPABASE_URL"] && process.env["SUPABASE_SERVICE_ROLE_KEY"]);
}

export const createWorker = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => createSchema.parse(d))
  .handler(async ({ data, context }): Promise<Result> => {
    const { data: isContractor } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "contractor",
    });
    if (!isContractor) return NOT_ALLOWED;
    if (!hasAdminEnv()) return MISSING_ADMIN_KEY;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: existing } = await supabaseAdmin
      .from("workers")
      .select("id")
      .eq("username", data.username)
      .maybeSingle();
    if (existing) return USERNAME_TAKEN;

    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: `${data.username}@${WORKER_EMAIL_DOMAIN}`,
      password: data.password,
      email_confirm: true,
      app_metadata: { role: "worker" },
    });
    if (error || !created.user) {
      console.error("createWorker: account creation failed", error);
      if (/already|registered|exists/i.test(error?.message ?? "")) return USERNAME_TAKEN;
      if (/password/i.test(error?.message ?? "")) {
        return { ok: false, error: "That password is not accepted. Choose a stronger one." };
      }
      return { ok: false, error: "Could not create the worker's sign-in. Please try again." };
    }

    const { error: insertError } = await supabaseAdmin.from("workers").insert({
      contractor_id: context.userId,
      user_id: created.user.id,
      username: data.username,
      full_name: data.full_name,
      phone: data.phone || null,
      daily_wage: data.daily_wage,
      opening_balance: data.opening_balance,
      joined_on: data.joined_on,
    });
    if (insertError) {
      console.error("createWorker: saving the worker failed", insertError);
      await supabaseAdmin.auth.admin.deleteUser(created.user.id);
      return insertError.code === "23505"
        ? USERNAME_TAKEN
        : { ok: false, error: "Could not save the worker. Please try again." };
    }
    return { ok: true };
  });

export const deleteWorker = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<Result> => {
    // Read as the caller: row rules only return the worker when the caller owns it.
    const { data: worker } = await context.supabase
      .from("workers")
      .select("id, user_id, contractor_id")
      .eq("id", data.id)
      .maybeSingle();
    if (!worker || worker.contractor_id !== context.userId) return NOT_ALLOWED;
    if (!hasAdminEnv()) return MISSING_ADMIN_KEY;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("workers").delete().eq("id", worker.id);
    if (error) {
      console.error("deleteWorker failed", error);
      return { ok: false, error: "Could not delete the worker. Please try again." };
    }
    if (worker.user_id) {
      const { error: authError } = await supabaseAdmin.auth.admin.deleteUser(worker.user_id);
      if (authError) console.error("deleteWorker: sign-in removal failed", authError);
    }
    return { ok: true };
  });

export const setWorkerPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid(), password }).parse(d))
  .handler(async ({ data, context }): Promise<Result> => {
    const { data: worker } = await context.supabase
      .from("workers")
      .select("id, user_id, contractor_id")
      .eq("id", data.id)
      .maybeSingle();
    if (!worker || worker.contractor_id !== context.userId || !worker.user_id) return NOT_ALLOWED;
    if (!hasAdminEnv()) return MISSING_ADMIN_KEY;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.updateUserById(worker.user_id, {
      password: data.password,
    });
    if (error) {
      console.error("setWorkerPassword failed", error);
      return { ok: false, error: "That password is not accepted. Choose a stronger one." };
    }
    return { ok: true };
  });
