import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { AUDIT_BUCKET, auditModule } from "../services/action_audit.mjs";
import { ACCESS_KEYS } from "../src/lib/accessPolicy.js";

const env = { ...process.env };
for (const line of fs.readFileSync(new URL("../.env", import.meta.url), "utf8").split(/\r?\n/)) {
  const match = line.match(/^\s*([^#=]+?)\s*=\s*(.*)\s*$/);
  if (match) env[match[1]] = match[2].replace(/^['"]|['"]$/g, "");
}
if (!env.SUPABASE_SECRET_KEY) throw new Error("Falta SUPABASE_SECRET_KEY en el backend.");
const db = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const buckets = await db.storage.listBuckets();
if (buckets.error) throw buckets.error;
const existing = buckets.data.find((bucket) => bucket.id === AUDIT_BUCKET);
if (existing?.public) throw new Error("El historial debe ser privado. Corrige la configuración antes de continuar.");
if (!existing) {
  const result = await db.storage.createBucket(AUDIT_BUCKET, { public: false, allowedMimeTypes: ["application/json"], fileSizeLimit: "1MB" });
  if (result.error) throw result.error;
}
// A full dashboard already includes these views. Preserve every other saved
// permission; no assistant profile or account is created by this setup.
const profiles = await db.from("perfiles_acceso").select("id,permissions");
if (profiles.error) throw profiles.error;
for (const row of profiles.data.filter((profile) => profile.permissions.includes("dashboard.full"))) {
  const permissions = [...new Set([...row.permissions, ...ACCESS_KEYS.filter((key) => key.startsWith("dashboard."))])];
  const result = await db.from("perfiles_acceso").update({ permissions }).eq("id", row.id);
  if (result.error) throw result.error;
}
// Index older immutable entries by module without altering their originals.
for (let offset = 0; ; offset += 100) {
  const list = await db.storage.from(AUDIT_BUCKET).list("inicios", { limit:100,offset,sortBy:{column:"name",order:"asc"} });
  if (list.error) throw list.error;
  await Promise.all(list.data.map(async (file) => {
    const source = await db.storage.from(AUDIT_BUCKET).download(`inicios/${file.name}`);
    if (source.error) throw source.error;
    const text = await source.data.text(), entry = JSON.parse(text);
    const result = await db.storage.from(AUDIT_BUCKET).upload(`por-modulo/${auditModule(entry.path)}/${file.name}`,text,{contentType:"application/json",upsert:false});
    if (result.error && !/already exists|duplicate/i.test(result.error.message)) throw result.error;
  }));
  if (list.data.length < 100) break;
}
console.log("Historial privado y permisos del dashboard preparados. No se crearon perfiles adicionales.");
