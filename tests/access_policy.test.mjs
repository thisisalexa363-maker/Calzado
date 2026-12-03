import test from "node:test";
import assert from "node:assert/strict";
import { effectiveAccess, sectionsFor, DEFAULT_PROFILES, accessRole, ACCESS_KEYS, scopedDashboard, LEADER_KEYS } from "../src/lib/accessPolicy.js";
import { allowedRoute, hashPassword, verifyPassword, handleAccessApi, readAccess } from "../services/access_control.mjs";

test("Sistemas solo muestra Usuarios y conserva la administración de permisos", () => {
  const access = effectiveAccess("administrador", { profile_id: "sistemas" });
  assert.deepEqual(sectionsFor({ access }), [{ key: "Usuarios", label: "Usuarios" }]);
  assert.ok(allowedRoute(access, "/api/access", "GET"));
  assert.ok(allowedRoute(access, "/api/users", "GET"));
  assert.ok(sectionsFor({ rol: "administrador" }).some((section) => section.key === "Dashboard"));
});

test("Sistemas guarda y revoca cada acceso solicitado por usuario y por rol", async () => {
  const profiles = structuredClone(DEFAULT_PROFILES);
  let assignment = null;
  const db = { from(table) {
    let changes, id;
    const query = {
      select() { return query; },
      eq(key, value) { id = value; return query; },
      update(value) { changes = value; return query; },
      async single() { Object.assign(profiles.find((p) => p.id === id), changes); return { data: { id } }; },
      async maybeSingle() { return { data: assignment }; },
      async upsert(value) { assignment = value; return { data: value }; },
      then(resolve, reject) { return Promise.resolve({ data: profiles }).then(resolve, reject); }
    };
    assert.ok(["perfiles_acceso", "usuarios_acceso"].includes(table));
    return query;
  }};
  const systems = { id: 99, access: effectiveAccess("administrador", { profile_id: "sistemas" }) };
  const user = { id: 1, rol: "operante" };
  const routes = {
    "leader.time": ["/api/group-leader/activities", "POST"],
    "leader.records": ["/api/activity-logs", "POST"],
    "leader.errors": ["/api/incidents", "POST"],
    "leader.ranking": ["/api/activity-logs", "GET"],
    attendance: ["/api/attendances", "PUT"], guides: ["/api/guias/import", "POST"],
    lots: ["/api/lotes", "POST"], stores: ["/api/brands", "POST"]
  };
  for (const permissions of [
    [...LEADER_KEYS, "attendance", "guides", "dashboard.despacho", "dashboard.errors"],
    [...LEADER_KEYS, "attendance", "lots", "stores", "dashboard.ingreso", "dashboard.lots", "dashboard.errors"]
  ]) {
    assignment = null;
    await handleAccessApi(db, systems, "PUT", "/api/access/profiles/operante", { permissions });
    for (const key of permissions) {
      for (const enabled of [true, false]) {
        const overrides = Object.fromEntries(ACCESS_KEYS.map((item) => [item, item === key && enabled]));
        await handleAccessApi(db, systems, "PUT", "/api/access/users/1", { profile_id: "operante", overrides });
        const access = await readAccess(db, user);
        assert.equal(access.permissions.includes(key), enabled, key);
        if (routes[key]) assert.equal(allowedRoute(access, ...routes[key]), enabled, key);
        if (key.startsWith("dashboard.")) assert.equal(allowedRoute(access, "/api/dashboard", "GET"), enabled, key);
      }
    }
    await handleAccessApi(db, systems, "PUT", "/api/access/users/1", { profile_id: null, overrides: {} });
    assert.deepEqual((await readAccess(db, user)).permissions, permissions);
  }
  assert.equal((await handleAccessApi(db, { access: effectiveAccess("administrador") }, "PUT", "/api/access/users/1", {})).status, 403);
});

test("Denegar cada parte del dashboard elimina sus datos incluso desde un administrador", () => {
  const data = { tasks: [{id:1,name:"Etiquetado"},{id:2,name:"Picking"}], activities:[{taskId:1},{taskId:2}],
    incidents:[{id:1}], errorTasks:[{id:1}], lotes:[{id:1}], guias:[{id:1}] };
  for (const key of ["ingreso", "despacho", "lots", "errors"]) {
    const overrides = { [`dashboard.${key}`]: false };
    if (key === "lots") overrides["dashboard.ingreso"] = false;
    const scoped = scopedDashboard(data, effectiveAccess("administrador", {overrides}));
    if (key === "ingreso") assert.equal(scoped.tasks.some((task) => task.id === 1), false);
    if (key === "despacho") { assert.equal(scoped.tasks.some((task) => task.id === 2), false); assert.deepEqual(scoped.guias, []); }
    if (key === "lots") assert.deepEqual(scoped.lotes, []);
    if (key === "errors") { assert.deepEqual(scoped.incidents, []); assert.deepEqual(scoped.errorTasks, []); }
  }
});

test("Solo se conservan los roles habituales y Sistemas", () => {
  assert.deepEqual(DEFAULT_PROFILES.map((p)=>p.id),["administrador","lider de equipo","operante","otros","sistemas"]);
  assert.deepEqual(ACCESS_KEYS.filter((key)=>key.startsWith("dashboard.")),["dashboard.ingreso","dashboard.despacho","dashboard.lots","dashboard.errors","dashboard.full"]);
});
test("Sistemas mantiene configuración y el líder sus cuatro funciones", () => {
  const systems=effectiveAccess("administrador",{profile_id:"sistemas"});
  assert.ok(systems.systems); assert.ok(allowedRoute(systems,"/api/access","GET"));
  const leader=effectiveAccess("lider de equipo");
  assert.equal(allowedRoute(leader,"/api/access","GET"),false);
  assert.equal(allowedRoute(leader,"/api/dashboard","GET"),false);
  assert.deepEqual(leader.permissions,["leader.time","leader.records","leader.errors","leader.ranking"]);
  assert.deepEqual(sectionsFor({access:leader}).map((x)=>x.key),["Trabajo","Errores"]);
});
test("Excepciones individuales y cambios del rol siguen funcionando", () => {
  const access=effectiveAccess("operante",{overrides:{attendance:true,"leader.records":false,bogus:true}});
  assert.ok(allowedRoute(access,"/api/attendances","PUT"));
  assert.equal(allowedRoute(access,"/api/activity-logs","POST"),false);
  assert.equal(allowedRoute(access,"/api/not-a-route","GET"),false);
  const profiles=DEFAULT_PROFILES.map((p)=>({...p,permissions:p.id==="lider de equipo"?["leader.time"]:p.permissions}));
  assert.deepEqual(effectiveAccess("jefe de grupo",null,profiles).permissions,["leader.time"]);
});
test("Un perfil retirado vuelve al rol base sin permisos adicionales", () => {
  const access=effectiveAccess("operante",{profile_id:"retired_profile"});
  assert.equal(accessRole(access,"operante"),"operante");
  assert.deepEqual(access.permissions,["leader.records"]);
  assert.equal(allowedRoute(access,"/api/dashboard","GET"),false);
});
test("Contraseñas nuevas usan hash y mantienen compatibilidad con cuentas existentes", () => {
  const stored=hashPassword("123"); assert.notEqual(stored,"123");
  assert.ok(verifyPassword("123",stored)); assert.equal(verifyPassword("124",stored),false);
  assert.ok(verifyPassword("old","old")); assert.equal(verifyPassword("null",null),false);
});

test("Los ejemplos se asignan por usuario sin crear perfiles y se restringen en el servidor", () => {
  const leader = Object.fromEntries(["leader.time","leader.records","leader.errors","leader.ranking","attendance"].map((key)=>[key,true]));
  const ingreso=effectiveAccess("operante",{overrides:{...leader,lots:true,stores:true,"dashboard.ingreso":true,"dashboard.lots":true,"dashboard.errors":true}});
  const despacho=effectiveAccess("operante",{overrides:{...leader,guides:true,"dashboard.despacho":true,"dashboard.errors":true}});
  for(const access of [ingreso,despacho]) {
    assert.equal(accessRole(access,"operante"),"lider de equipo");
    assert.ok(allowedRoute(access,"/api/attendances","PUT"));
    assert.equal(allowedRoute(access,"/api/access/audit","GET"),false);
    assert.equal(allowedRoute(access,"/api/users/1","PATCH"),false);
  }
  assert.ok(allowedRoute(ingreso,"/api/lotes","POST"));
  assert.equal(allowedRoute(despacho,"/api/lotes","POST"),false);
  const data={tasks:[{id:1,name:"Etiquetado"},{id:2,name:"Picking"}],activities:[{taskId:1,workerId:1},{taskId:2,workerId:2}],workers:[{id:1,name:"A",salary:1},{id:2,name:"B",salary:1}],lotes:[{id:1}],guias:[{id:1}],incidents:[{id:1,taskId:1,details:{private:true}}],errorTasks:[]};
  assert.deepEqual(scopedDashboard(data,ingreso).tasks.map((x)=>x.id),[1]);
  const scoped=scopedDashboard(data,despacho);
  assert.deepEqual(scoped.tasks.map((x)=>x.id),[2]); assert.deepEqual(scoped.lotes,[]);
  assert.equal(scoped.workers[0].salary,undefined); assert.equal(scoped.incidents[0].details,undefined);
});
test("Denegar una sección prevalece sobre el dashboard completo heredado", () => {
  const access=effectiveAccess("administrador",{overrides:{"dashboard.ingreso":false}});
  assert.equal(access.permissions.includes("dashboard.full"),false);
  assert.equal(access.permissions.includes("dashboard.ingreso"),false);
  assert.ok(access.permissions.includes("dashboard.despacho"));
});

test("Permitir dashboard completo por usuario conserva otras secciones al denegar una", () => {
  const access = effectiveAccess("lider de equipo", { overrides: { "dashboard.full": true, "dashboard.errors": false } });
  assert.equal(access.permissions.includes("dashboard.full"), false);
  assert.equal(access.permissions.includes("dashboard.errors"), false);
  for (const key of ["dashboard.ingreso", "dashboard.despacho", "dashboard.lots"]) assert.ok(access.permissions.includes(key));
});
