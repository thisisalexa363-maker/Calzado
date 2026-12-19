import { normalizeRole } from "./scoring.js";

// Export the personnel record, never credentials or internal session data.
const fields = [
  ["id", "ID"], ["nombre", "Nombre"], ["nombres_completos", "Nombres y apellidos"],
  ["email", "Usuario o correo"], ["rol", "Rol"], ["tipo", "Tipo"], ["activo", "Estado"],
  ["dni", "DNI"], ["sexo", "Sexo"], ["fecha_cumpleanos", "Fecha de nacimiento"],
  ["telefono", "Teléfono"], ["telefono_emergencia", "Teléfono de emergencia"],
  ["direccion", "Dirección"], ["distrito", "Distrito"], ["estado_civil", "Estado civil"],
  ["hijos", "Número de hijos"], ["grado_academico", "Grado académico"],
  ["ciclo_semestre", "Ciclo / semestre"], ["puesto", "Puesto"], ["sueldo", "Sueldo (S/)"],
  ["fecha_ingreso", "Fecha de ingreso"], ["fecha_salida", "Fecha de salida"],
  ["motivo_salida", "Motivo de salida"], ["talla_zapatillas", "Talla de zapatillas"],
  ["talla_polo", "Talla de polo"], ["alergia", "Alergia"], ["condicion_salud", "Condición de salud"],
  ["perfil_acceso", "Perfil de acceso"], ["rol_acceso", "Rol de acceso"],
  ["created_at", "Fecha de creación"], ["updated_at", "Fecha de actualización"]
];
const privateField = /password|secret|token|api[_-]?key|contrase|credential|^access$|^es_sistema$/i;
const numericFields = new Set(["sueldo", "hijos"]);

function cellValue(key, value) {
  if (key === "activo") return [false, 0, "false", "0", "no", "inactivo"].includes(
    typeof value === "string" ? value.trim().toLowerCase() : value
  ) ? "Inactivo" : "Activo";
  if (value === null || value === undefined || value === "") return "";
  if (key === "rol" || key === "rol_acceso") return normalizeRole(value);
  if (numericFields.has(key)) return Number.isFinite(Number(value)) ? Number(value) : String(value);
  if (typeof value === "boolean") return value ? "Sí" : "No";
  if (typeof value === "object") return JSON.stringify(value);
  // Identifiers and phone numbers remain text to preserve leading zeros.
  if (["dni", "telefono", "telefono_emergencia"].includes(key)) return String(value);
  return value;
}

function hasData(value) {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (Array.isArray(value)) return value.some(hasData);
  if (typeof value === "object") return Object.values(value).some(hasData);
  return true; // Zero and false are meaningful values, not empty cells.
}

export function buildUserExport(users) {
  const known = new Set(fields.map(([key]) => key));
  const extraKeys = [...new Set(users.flatMap((user) => Object.keys(user)))]
    .filter((key) => !known.has(key) && !privateField.test(key) && users.some((user) => hasData(user[key]))).sort();
  const usedLabels = new Set(fields.map(([, label]) => label));
  const extras = extraKeys.map((key) => {
    const title = key.replaceAll("_", " ");
    let label = title.charAt(0).toUpperCase() + title.slice(1);
    if (usedLabels.has(label)) label += ` (${key})`;
    usedLabels.add(label);
    return [key, label];
  });
  const exportFields = [...fields, ...extras];
  return {
    columns: exportFields.map(([, label]) => label),
    rows: users.map((user) => Object.fromEntries(exportFields.map(([key, label]) => [label, cellValue(key, user[key])])))
  };
}
