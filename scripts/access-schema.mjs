import { DEFAULT_PROFILES } from "../src/lib/accessPolicy.js";
import fs from "node:fs";
const quote = (s) => `'${s.replaceAll("'", "''")}'`;
const sql = `begin;
create table if not exists public.perfiles_acceso (
  id text primary key, name text not null,
  permissions jsonb not null default '[]'::jsonb check (jsonb_typeof(permissions) = 'array')
);
create table if not exists public.usuarios_acceso (
  user_id integer primary key references public.usuarios(id) on delete cascade,
  profile_id text references public.perfiles_acceso(id),
  overrides jsonb not null default '{}'::jsonb check (jsonb_typeof(overrides) = 'object'),
  updated_at timestamptz not null default now()
);
alter table public.perfiles_acceso enable row level security;
alter table public.usuarios_acceso enable row level security;
revoke all on public.perfiles_acceso, public.usuarios_acceso from anon, authenticated;
grant all on public.perfiles_acceso, public.usuarios_acceso to service_role;
insert into public.perfiles_acceso(id,name,permissions) values
${DEFAULT_PROFILES.map((p) => `(${quote(p.id)},${quote(p.name)},${quote(JSON.stringify(p.permissions))}::jsonb)`).join(",\n")}
on conflict (id) do nothing;
-- Reuse the existing Sistemas account; never ship a shared bootstrap password.
insert into public.usuarios_acceso(user_id,profile_id)
select id,'sistemas' from public.usuarios where email='sistemas'
on conflict(user_id) do nothing;
commit;
`;
fs.writeFileSync(new URL('../sql/056_perfiles_acceso.sql', import.meta.url), sql);
