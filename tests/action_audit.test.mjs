import test from "node:test";
import assert from "node:assert/strict";
import { startAudit, finishAudit, readAudit, auditDetails, shouldAudit, auditModule, AUDIT_MODULES } from "../services/action_audit.mjs";

function storageMock() {
  const files = new Map();
  let fail = false;
  const db = { storage: { from: () => ({
    upload: async (path, contents, options) => {
      assert.equal(options.upsert,false);
      if (fail || files.has(path)) return { error: { message: "No write" } };
      files.set(path,contents); return { error: null };
    },
    download: async (path) => files.has(path) ? {data:new Blob([files.get(path)]),error:null} : {error:{statusCode:"404"}},
    list: async (prefix, options) => ({data:[...files.keys()].filter((key)=>key.startsWith(`${prefix}/`)).map((key)=>({name:key.slice(prefix.length+1)})).filter((file)=>!options.search || file.name.includes(options.search)).sort((a,b)=>b.name.localeCompare(a.name)).slice(options.offset,options.offset+options.limit), error:null})
  }) } };
  return {db,files,failWrites:()=>{fail=true;}};
}
test("Acción y resultado se guardan separados, con identidad del servidor", async () => {
  const {db,files}=storageMock();
  const audit=await startAudit(db,{id:7,nombre:"Usuario real",rol:"operante"},"/api/attendances","PUT");
  assert.equal(files.size,2);
  await finishAudit(db,audit,200,JSON.stringify({usuario_id:15,estado:"ASISTENCIA",password:"secret",actorId:123}),{saved:true,sessionToken:"never"});
  const {entries}=await readAudit(db,new URLSearchParams());
  assert.equal(entries[0].actorId,7); assert.equal(entries[0].actorName,"Usuario real");
  assert.equal(entries[0].status,"Completada"); assert.equal(entries[0].details.usuario_id,"15");
  assert.equal(JSON.stringify(entries).includes("secret"),false); assert.equal(JSON.stringify(entries).includes("never"),false);
  assert.equal(files.size,3);
});
test("Denegaciones y operaciones sin cierre conservan su evidencia", async () => {
  const {db}=storageMock();
  const audit=await startAudit(db,{id:7,nombre:"Usuario"},"/api/users/1","PATCH");
  assert.equal((await readAudit(db,new URLSearchParams())).entries[0].status,"Sin confirmación de cierre");
  await finishAudit(db,audit,403,'{"password_hash":"no","condicion_salud":"private"}');
  const entry=(await readAudit(db,new URLSearchParams())).entries[0];
  assert.equal(entry.status,"Denegada"); assert.equal(JSON.stringify(entry).includes("private"),false);
});
test("Falla cerrada si no se puede iniciar el historial; sin sobrescritura", async () => {
  const {db,failWrites}=storageMock();failWrites();
  await assert.rejects(startAudit(db,{id:7,nombre:"Usuario"},"/api/lotes","POST"),/historial/);
});
test("No almacena importaciones completas ni credenciales", () => {
  const details=auditDetails({rows:[{private:"file contents"}],password_hash:"secret",permissions:["attendance"],overrides:{attendance:false},nombre:"not stored"});
  assert.equal(details.rowsCount,1); assert.deepEqual(details.overrides,{attendance:false});
  assert.equal(JSON.stringify(details).includes("file contents"),false); assert.equal(JSON.stringify(details).includes("secret"),false);
  assert.equal(JSON.stringify(details).includes("not stored"),false);
  assert.equal(shouldAudit("/api/session"),false); assert.equal(shouldAudit("/api/attendances"),true);
});
test("Filtrado por módulo y paginación no mezclan acciones", async () => {
  const {db}=storageMock();
  await startAudit(db,{id:1,nombre:"Uno"},"/api/lotes","GET");
  await startAudit(db,{id:2,nombre:"Dos"},"/api/users","GET");
  assert.equal((await readAudit(db,new URLSearchParams("module=lotes"))).entries.length,1);
  assert.equal((await readAudit(db,new URLSearchParams("page=2"))).entries.length,0);
  await assert.rejects(readAudit(db,new URLSearchParams("module=bad")),/inválido/);
});
test("Las rutas de una misma pantalla se agrupan en un solo módulo", () => {
  assert.equal(auditModule("/api/log-asistencias"),"attendances");
  assert.equal(auditModule("/api/brands"),"stores");
  assert.equal(auditModule("/api/users/7/trainings"),"trainings");
  assert.equal(new Set(Object.values(AUDIT_MODULES)).size,Object.values(AUDIT_MODULES).length);
});
