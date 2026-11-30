-- Sessions are issued by the application backend, not Supabase Auth.
-- Browser requests must pass through its permission checks.
alter table public.capacitacion_encargados enable row level security;
alter table public.dato_asistencia enable row level security;
alter table public.areas_departamento enable row level security;
alter table public.guias_items enable row level security;
alter table public.log_asistencias enable row level security;
alter table public.lotes enable row level security;
alter table public.tarea_error enable row level security;
revoke all on public.capacitacion_encargados, public.dato_asistencia,
  public.areas_departamento, public.guias_items, public.log_asistencias,
  public.lotes, public.tarea_error, public.penalizaciones from anon, authenticated;
grant all on public.capacitacion_encargados, public.dato_asistencia,
  public.areas_departamento, public.guias_items, public.log_asistencias,
  public.lotes, public.tarea_error, public.penalizaciones to service_role;
