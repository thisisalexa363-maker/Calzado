export const ACCESS_OPTIONS = [
  ["leader.time", "Líder: control de tareas por tiempo"],
  ["leader.records", "Líder: registro operario"],
  ["leader.errors", "Líder: registrar errores"],
  ["leader.ranking", "Líder: ranking"],
  ["attendance", "Tomar y consultar asistencia"],
  ["guides", "Consultar y subir reporte de guías"],
  ["lots", "Catálogo de lotes"],
  ["stores", "Tiendas y Marcas"],
  ["dashboard.ingreso", "Dashboard: indicadores de ingreso"],
  ["dashboard.despacho", "Dashboard: indicadores de despacho"],
  ["dashboard.lots", "Dashboard: días de duración de lotes"],
  ["dashboard.errors", "Dashboard: distribución de errores e incidencias por tarea"],
  ["dashboard.full", "Dashboard completo"],
  ["users", "Administrar usuarios"], ["training", "Capacitaciones"],
  ["tasks", "Tareas y puntajes"], ["notifications", "Notificaciones y reportes automáticos"],
  ["records", "Historial operativo completo y edición administrativa"],
  ["warnings", "Amonestaciones"], ["documents", "Documentos y exportaciones"]
];
export const ACCESS_KEYS = ACCESS_OPTIONS.map(([key]) => key);
export const LEADER_KEYS = ["leader.time", "leader.records", "leader.errors", "leader.ranking"];
export const DEFAULT_PROFILES = [
  { id: "administrador", name: "Administrador", permissions: ACCESS_KEYS },
  { id: "lider de equipo", name: "Líder de equipo", permissions: LEADER_KEYS },
  { id: "operante", name: "Operante", permissions: ["leader.records"] },
  { id: "otros", name: "Otros", permissions: LEADER_KEYS },
  { id: "sistemas", name: "Sistemas", permissions: ACCESS_KEYS }
];
export function effectiveAccess(role, assignment, profiles = DEFAULT_PROFILES) {
  role = String(role || "").trim().toLowerCase();
  if (["jefe de grupo", "jefe de equipo"].includes(role)) role = "lider de equipo";
  if (role === "trabajador") role = "operante";
  const profile = profiles.find((item) => item.id === assignment?.profile_id) || profiles.find((item) => item.id === role);
  const permissions = new Set((profile?.permissions || []).filter((key) => ACCESS_KEYS.includes(key)));
  if (permissions.has("dashboard.full") || assignment?.overrides?.["dashboard.full"] === true) ACCESS_KEYS.filter((key) => key.startsWith("dashboard.")).forEach((key) => permissions.add(key));
  for (const [key, value] of Object.entries(assignment?.overrides || {})) {
    if (!ACCESS_KEYS.includes(key)) continue;
    if (value === true) permissions.add(key);
    if (value === false) permissions.delete(key);
  }
  if (Object.entries(assignment?.overrides || {}).some(([key,value]) => key.startsWith("dashboard.") && key !== "dashboard.full" && value === false)) permissions.delete("dashboard.full");
  return { profile: profile?.id || role, profileName: profile?.name || role,
    systems: profile?.id === "sistemas", permissions: [...permissions] };
}
export function can(user, permission) {
  const access = user?.access || effectiveAccess(user?.rol);
  return access.systems || access.permissions.includes(permission);
}
export function accessRole(access, fallback) {
  if (access.systems) return "administrador";
  if (access.profile === "operante" && access.permissions.some((key) => ["leader.time", "leader.errors", "leader.ranking"].includes(key))) return "lider de equipo";
  return ["administrador", "operante", "lider de equipo", "otros"].includes(access.profile) ? access.profile : fallback;
}
export function sectionsFor(user) {
  const access = user?.access || effectiveAccess(user?.rol);
  if (access.systems) return [{ key: "Usuarios", label: "Usuarios" }];
  return [
    ["Dashboard", "Dashboard calzado", ACCESS_KEYS.filter((key) => key.startsWith("dashboard."))],
    ["Trabajo", "Panel de líder", LEADER_KEYS],
    ["Usuarios", "Usuarios", ["users"]], ["Asistencia", "Asistencia", ["attendance"]],
    ["Guias", "Guías", ["guides"]], ["Lotes", "Lotes", ["lots"]],
    ["Tiendas", "Tiendas y Marcas", ["stores"]], ["Capacitaciones", "Capacitaciones", ["training"]],
    ["Tareas", "Tareas y puntajes", ["tasks"]], ["Notificaciones", "Notificaciones", ["notifications"]],
    ["Registros", "Registros operativos", ["records"]], ["Errores", "Errores", ["leader.errors"]],
    ["Amonestaciones", "Amonestaciones", ["warnings"]], ["Documentos", "Documentos", ["documents"]]
  ].filter(([, , keys]) => keys.some((key) => can(user, key)) || (user?.access?.systems && keys.includes("users")))
    .map(([key, label]) => ({ key, label }));
}

// An explicit route allowlist also applies when a user has an old signed token.
export function routePermissions(path, method, query = new URLSearchParams()) {
  const read = method === "GET";
  if (path === "/api/session" || path === "/api/user-theme" || path === "/api/logout") return [];
  if (path.startsWith("/api/access")) return ["systems"];
  if (/^\/api\/users\/\d+\/trainings/.test(path) || path.startsWith("/api/trainings")) return ["training", ...(read ? ["documents"] : [])];
  if (path === "/api/users" && read) return ["users", "attendance", "lots", "training", "warnings", "documents"];
  if (path.startsWith("/api/users") || path.startsWith("/api/personnel-movements")) return ["users"];
  if (path === "/api/dashboard") return ACCESS_KEYS.filter((key) => key.startsWith("dashboard."));
  if (path.startsWith("/api/attendance-report") || path.startsWith("/api/activity-report")) return ["notifications"];
  if (path.startsWith("/api/attendances") || path.startsWith("/api/log-asistencias")) return ["attendance", ...(read ? ["documents"] : [])];
  if (path.startsWith("/api/guias")) return ["guides", ...(read ? ["documents"] : [])];
  if (path.startsWith("/api/lotes")) return ["lots", ...(read ? [...LEADER_KEYS, "records", "documents"] : [])];
  if (path.startsWith("/api/brands") || path.startsWith("/api/stores")) return ["stores", ...(read ? [...LEADER_KEYS, "lots", "records", "documents"] : [])];
  if (path.startsWith("/api/tasks") || path.startsWith("/api/task-score-ranges")) return ["tasks", ...(read ? [...LEADER_KEYS, "records", "documents"] : [])];
  if (path.startsWith("/api/penalizaciones")) return ["tasks", ...(read ? ["leader.ranking", "documents"] : [])];
  if (path.startsWith("/api/amonestaciones")) return ["warnings", ...(read ? ["documents"] : [])];
  if (path.startsWith("/api/support-personnel")) return ["users"];
  if (path.startsWith("/api/group-leader/average-reference")) return ["tasks"];
  if (path.startsWith("/api/average-references")) return ["tasks", "records", "documents", ...LEADER_KEYS];
  if (path.startsWith("/api/group-leader/context")) return [...LEADER_KEYS, "records"];
  if (path.startsWith("/api/group-leader/")) return ["leader.time", "records"];
  if (path.startsWith("/api/worker/live-progress")) return ["leader.records"];
  if (path.startsWith("/api/operational-records")) return query.get("source") === "time" ? ["records", "documents"] : ["records", "leader.records", "leader.ranking", "documents"];
  if (path.startsWith("/api/activity-logs")) return ["leader.records", ...(read ? ["leader.ranking", "records", "documents"] : [])];
  if (path.startsWith("/api/activity-records")) return ["records"];
  if (path.startsWith("/api/incident-tasks")) return read ? ["leader.errors", "tasks", "documents"] : ["tasks"];
  if (path.startsWith("/api/incidents")) return ["leader.errors", ...(read ? ["documents"] : [])];
  return null;
}

// Only the authorized dashboard data leaves the backend. Task sets are shared
// with the existing operational definition of Ingreso and Despacho.
export function scopedDashboard(data, access) {
  if (access.systems || access.permissions.includes("dashboard.full")) return data;
  const has = (key) => access.permissions.includes(`dashboard.${key}`);
  const normalize = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const tasks = (data.tasks || []).filter((task) => (has("ingreso") && /etiquet|clasific|recepcion|rotulado de lote/.test(normalize(task.name))) ||
    (has("despacho") && /picking|envio nuevo|visita.*tienda|embalado|rotulado de guia/.test(normalize(task.name))));
  const ids = new Set(tasks.map((task) => task.id));
  const activities = (data.activities || []).filter((row) => ids.has(row.taskId));
  const incidents = has("errors") ? (data.incidents || []).map(({id,workerId,taskId,taskName,errorType,shift,date}) => ({id,workerId,taskId,taskName,errorType,shift,date})) : [];
  const workerIds = new Set([...activities.map((row) => row.workerId), ...incidents.map((row) => row.workerId)]);
  return { generatedAt: data.generatedAt, years: data.years, tasks, activities,
    workers: (data.workers || []).filter((row) => workerIds.has(row.id)).map(({id,name,alias,role,active,type}) => ({id,name,alias,role,active,type})),
    lotes: has("lots") || has("ingreso") ? data.lotes : [],
    guias: has("despacho") ? data.guias : [], brands: data.brands,
    incidents, errorTasks: has("errors") ? data.errorTasks : [],
    generalLoteActivities: [], birthdayPeople: [], attendances: [], warnings: [], movements: [],
    trainings: [], trainingAssignments: [], payrollByRole: [], payrollByWorker: [], payrollWorkersByMonth: [],
    dataQuality: {}, access };
}
