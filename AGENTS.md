<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- Backend is Lovable Cloud (auth, Postgres, row-level security), not Express/Prisma/JWT. Why: the user chose to build the whole system inside this project.
- Tenant isolation lives in the database: every record table carries `contractor_id`, composite foreign keys tie it to the worker/location, and RLS policies compare it to the signed-in user. Screens and route guards are convenience only. Why: one contractor must never reach another's data.
- Workers are read-only: no write policy ever matches a worker. Never add one.
- Worker accounts (create, delete, password) go through `src/lib/workers.functions.ts`, which verifies the caller before using the admin client; the browser has no insert/delete grant on `workers`. Why: stops a contractor linking arbitrary accounts.
- A new sign-up becomes a contractor unless the server created it with `app_metadata.role = "worker"` (see `handle_new_user`). Never read the role from user-editable metadata.
- Balance = opening + carried forward + wages + bonus − payment − advance − deduction, computed by the `worker_balances` view. Attendance stores the wage it was marked with; transactions are insert/delete only. Why: history must not change when a wage changes.
- History older than the retention window is removed by the `cleanup-expired-records` App Workflow via `cleanup_expired_records()`, which folds removed amounts into `workers.carried_balance` and never deletes accounts. Do not add cron jobs for it.
- Pure business rules live in `src/lib/labour.ts` with tests in `src/test/labour.test.ts`; data reads live in `src/lib/queries.ts`.
