create index attendance_worker_contractor_idx on public.attendance (worker_id, contractor_id);
drop index public.attendance_location_idx;
create index attendance_location_contractor_idx on public.attendance (location_id, contractor_id);
create index transactions_worker_contractor_idx on public.transactions (worker_id, contractor_id);
drop index public.work_assignments_location_idx;
create index work_assignments_location_contractor_idx on public.work_assignments (location_id, contractor_id);
create index work_assignments_worker_contractor_idx on public.work_assignments (worker_id, contractor_id);