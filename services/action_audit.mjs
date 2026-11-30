import crypto from "node:crypto";

export const AUDIT_BUCKET = "historial-acciones";
export const AUDIT_MODULES = {
  access: "Permisos", dashboard: "Dashboard", users: "Usuarios",
  attendances: "Asistencia", guias: "Guías", lotes: "Lotes",
  stores: "Tiendas y Marcas", trainings: "Capacitaciones", tasks: "Tareas y puntajes",
  notifications: "Notificaciones", records: "Registros", "activity-logs": "Registro operario",
  "group-leader": "Control por tiempo y Ranking", incidents: "Errores",
  amonestaciones: "Amonestaciones", login: "Acceso al sistema", other: "Otras operaciones"
};
export function auditModule(path) {
  if (/^\/api\/users\/\d+\/trainings/.test(path)) return "trainings";
  const key = path.split("/")[2] || "other";
  return ({ "personnel-movements":"users", "support-personnel":"users", "log-asistencias":"attendances",
    brands:"stores", "task-score-ranges":"tasks", penalizaciones:"tasks", "attendance-report":"notifications",
    "activity-report":"notifications", "operational-records":"records", "activity-records":"records",
    worker:"activity-logs", "incident-tasks":"incidents", logout:"login" })[key] || (Object.hasOwn(AUDIT_MODULES,key) ? key : "other");
}
export function shouldAudit(path) {
  return path.startsWith("/api/") && !["/api/health", "/api/session", "/api/user-theme", "/api/access/audit", "/api/worker/live-progress"].includes(path);
}
// Only structural metadata and explicit permission changes are kept. Never copy
// passwords, tokens, medical/personal fields, imported file contents or headers.
export function auditDetails(raw) {
  if (!raw) return {};
  let body; try { body = typeof raw === "string" ? JSON.parse(raw) : raw; } catch { return { invalidJson: true }; }
  if (!body || typeof body !== "object") return {};
  const details = { fields: Object.keys(body).filter((key) => !/password|secret|token|key|credential/i.test(key)).slice(0, 60) };
  for (const [key, value] of Object.entries(body)) {
    if (Array.isArray(value)) details[`${key}Count`] = value.length;
    if (/^(usuario_id|trabajador_id|tarea_id|tienda_id|marca_id|fecha|fecha_registro|estado|profile_id)$/.test(key) && ["string", "number", "boolean"].includes(typeof value)) details[key] = String(value).slice(0, 100);
  }
  if (Array.isArray(body.permissions)) details.permissions = body.permissions.filter((v) => typeof v === "string" && /^[a-z.]+$/.test(v));
  if (body.overrides && typeof body.overrides === "object") details.overrides = Object.fromEntries(Object.entries(body.overrides).filter(([key, value]) => /^[a-z.]+$/.test(key) && typeof value === "boolean"));
  return details;
}
async function append(db, path, value) {
  const result = await db.storage.from(AUDIT_BUCKET).upload(path, JSON.stringify(value), { contentType: "application/json", upsert: false });
  if (result.error) throw new Error("No se pudo guardar el historial de acciones. Intenta más tarde.");
}
export async function startAudit(db, user, path, method) {
  const id = crypto.randomUUID(), module = auditModule(path), createdAt = new Date().toISOString();
  const key = `${createdAt.replaceAll(":", "-")}__${module}__${id}.json`;
  const entry = { id, createdAt, actorId: user.id, actorName: user.access?.systems ? "Cuenta técnica" : user.nombre,
    profile: user.access?.profileName || user.rol, module, method, path,
    action: ({ GET: "Consultar", POST: "Registrar / importar", PUT: "Guardar", PATCH: "Modificar", DELETE: "Eliminar" })[method] || method };
  await Promise.all([append(db, `inicios/${key}`, entry), append(db, `por-modulo/${module}/${key}`, entry)]);
  return { key, entry };
}
export async function finishAudit(db, audit, statusCode, rawBody, payload = {}) {
  const details = auditDetails(rawBody);
  if (audit.entry.method !== "GET") {
    details.result = {};
    for (const key of ["saved","deleted","archived","imported","omitted","total","updated","count"]) {
      if (["number","boolean"].includes(typeof payload[key])) details.result[key] = payload[key];
    }
    for (const key of ["user","person","task","course","encargado","brand","store","lote","log","record","activity","incident","amonestacion"]) {
      if (payload[key]?.id !== undefined) details.result[`${key}Id`] = payload[key].id;
    }
  }
  await append(db, `resultados/${audit.key}`, { id: audit.entry.id, finishedAt: new Date().toISOString(), statusCode,
    status: statusCode < 400 ? "Completada" : statusCode === 403 ? "Denegada" : "Error", details });
}
export async function readAudit(db, params) {
  const page = Math.max(1, Math.min(100000, Number.parseInt(params.get("page"), 10) || 1));
  const module = params.get("module") || "";
  if (module && !Object.hasOwn(AUDIT_MODULES, module)) throw new Error("Módulo inválido.");
  const size = 20;
  const prefix = module ? `por-modulo/${module}` : "inicios";
  const list = await db.storage.from(AUDIT_BUCKET).list(prefix, { limit: size + 1, offset: (page - 1) * size, sortBy: { column: "name", order: "desc" } });
  if (list.error) throw new Error("No se pudo cargar el historial.");
  const entries = await Promise.all(list.data.slice(0, size).map(async (file) => {
    const [start, end] = await Promise.all([db.storage.from(AUDIT_BUCKET).download(`${prefix}/${file.name}`), db.storage.from(AUDIT_BUCKET).download(`resultados/${file.name}`)]);
    if (start.error) throw new Error("No se pudo leer una acción del historial.");
    const entry = JSON.parse(await start.data.text());
    entry.module = auditModule(entry.path);
    if (end.error) {
      // Only an absent completion means pending; do not hide storage outages.
      if (String(end.error.statusCode || end.error.status) !== "404" && !/not found|does not exist/i.test(end.error.message || "")) throw new Error("No se pudo comprobar el resultado de una acción.");
      return { ...entry, status: "Sin confirmación de cierre", details: {} };
    }
    return { ...entry, ...JSON.parse(await end.data.text()) };
  }));
  return { entries, page, hasMore: list.data.length > size, modules: AUDIT_MODULES };
}
