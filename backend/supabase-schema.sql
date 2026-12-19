create table if not exists public.saved_plans (
    plan_id text primary key check (plan_id ~ '^[A-Za-z0-9]{8}$'),
    state jsonb not null,
    created_at timestamptz not null default now()
);

alter table public.saved_plans enable row level security;
grant select, insert on public.saved_plans to service_role;

-- The backend uses the Supabase service role key, which bypasses RLS.
-- Never expose that key in the frontend or commit it to source control.
