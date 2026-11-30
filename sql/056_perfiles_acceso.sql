begin;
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
('administrador','Administrador','["leader.time","leader.records","leader.errors","leader.ranking","attendance","guides","lots","stores","dashboard.ingreso","dashboard.despacho","dashboard.lots","dashboard.errors","dashboard.full","users","training","tasks","notifications","records","warnings","documents"]'::jsonb),
('lider de equipo','Líder de equipo','["leader.time","leader.records","leader.errors","leader.ranking"]'::jsonb),
('operante','Operante','["leader.records"]'::jsonb),
('otros','Otros','["leader.time","leader.records","leader.errors","leader.ranking"]'::jsonb),
('sistemas','Sistemas','["leader.time","leader.records","leader.errors","leader.ranking","attendance","guides","lots","stores","dashboard.ingreso","dashboard.despacho","dashboard.lots","dashboard.errors","dashboard.full","users","training","tasks","notifications","records","warnings","documents"]'::jsonb)
on conflict (id) do nothing;
-- Reuse the existing Sistemas account; never ship a shared bootstrap password.
insert into public.usuarios_acceso(user_id,profile_id)
select id,'sistemas' from public.usuarios where email='sistemas'
on conflict(user_id) do nothing;
commit;
