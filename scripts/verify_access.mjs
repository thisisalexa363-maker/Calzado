// Only temporary QA users and their permissions are changed. Business records are read-only.
import http from "node:http";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { handleRequest } from "../server.mjs";
const server=http.createServer((req,res)=>handleRequest(req,res,{serveFiles:false}));
await new Promise((resolve)=>server.listen(0,"127.0.0.1",resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
let systems, userId;
async function request(path,token,method="GET",body,status=200) {
  const res=await fetch(origin+path,{method,signal:AbortSignal.timeout(30000),headers:{"content-type":"application/json",...(token?{authorization:`Bearer ${token}`}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const data=await res.json(); assert.equal(res.status,status,`${method} ${path}: ${data.error || res.status}`); return data;
}
try {
  await request("/api/dashboard",null,"GET",null,401);
  systems=await request("/api/login",null,"POST",{email:"sistemas",password:process.env.ACCESS_TEST_PASSWORD});
  assert.ok(systems.user.access.systems);
  const config=await request("/api/access",systems.sessionToken);
  assert.equal(config.users.some((user)=>user.id===systems.user.id),false);
  const visibleUsers=await request("/api/users",systems.sessionToken);
  assert.equal(visibleUsers.users.some((user)=>user.id===systems.user.id),false);
  assert.deepEqual(config.profiles.map((p)=>p.id).sort(),["administrador","lider de equipo","operante","otros","sistemas"].sort());
  assert.ok(config.profiles.find((p)=>p.id==="administrador").permissions.includes("dashboard.ingreso"));
  const session=await request("/api/session",systems.sessionToken);
  assert.ok(session.user.access.systems);
  const dashboard=await request("/api/dashboard",systems.sessionToken);
  assert.equal(dashboard.workers.some((worker)=>worker.id===systems.user.id),false);
  const email=`qa_acceso_${Date.now()}`, password=crypto.randomBytes(12).toString("hex");
  const created=await request("/api/users",systems.sessionToken,"POST",{nombre:"[Prueba de permisos e historial]",email,password_hash:password,rol:"operante",tipo:"Normal",activo:true,sueldo:0},201);
  userId=created.user.id;
  const leader=Object.fromEntries(["leader.time","leader.records","leader.errors","leader.ranking","attendance"].map((key)=>[key,true]));
  let token;
  for(const area of ["despacho","ingreso"]) {
    const overrides={...leader,"dashboard.errors":true,[`dashboard.${area}`]:true,...(area==="ingreso"?{lots:true,stores:true,"dashboard.lots":true}:{guides:true})};
    await request(`/api/access/users/${userId}`,systems.sessionToken,"PUT",{profile_id:null,overrides});
    const login=await request("/api/login",null,"POST",{email,password});token=login.sessionToken;
    assert.equal(login.user.rol,"lider de equipo");
    for(const path of ["/api/attendances","/api/group-leader/context","/api/incidents/context","/api/users"]) await request(path,token);
    await request("/api/access/audit",token,"GET",null,403);
    await request(`/api/users/${systems.user.id}`,token,"PATCH",{nombre:"Bloqueado"},403);
    const dashboard=await request("/api/dashboard",token);
    assert.deepEqual(dashboard.payrollByWorker,[]);
    assert.equal(dashboard.workers.some((worker)=>worker.id===systems.user.id),false);
    assert.equal(dashboard.incidents.some((row)=>"details" in row),false);
    if(area==="despacho") {assert.deepEqual(dashboard.lotes,[]);await request("/api/guias",token);await request("/api/lotes",token,"POST",{},403);}
    else {assert.deepEqual(dashboard.guias,[]);await request("/api/guias",token,"GET",null,403);}
    console.log(`Permisos por usuario de ${area}: funciones autorizadas y restricciones correctas.`);
  }
  await request(`/api/access/users/${userId}`,systems.sessionToken,"PUT",{profile_id:null,overrides:{...leader,attendance:false}});
  await request("/api/attendances",token,"GET",null,403);
  const history=await request("/api/access/audit?module=attendances",systems.sessionToken);
  assert.ok(history.entries.some((entry)=>entry.actorId===userId && entry.status==="Denegada"));
  assert.ok(history.entries.some((entry)=>entry.actorId===userId && entry.status==="Completada"));
  assert.equal(JSON.stringify(history).includes(password),false);
  const accessHistory=await request("/api/access/audit?module=access",systems.sessionToken);
  assert.ok(accessHistory.entries.some((entry)=>entry.actorId===systems.user.id && entry.path===`/api/access/users/${userId}` && entry.details.overrides?.attendance===false));
  await request("/api/access/profiles/sistemas",systems.sessionToken,"PUT",{permissions:[]},400);
  console.log("Historial persistente: responsables, cambios de permisos, consultas y denegaciones comprobados.");
} finally {
  if(userId && systems) await request(`/api/users/${userId}`,systems.sessionToken,"DELETE",{},200);
  await new Promise((resolve)=>server.close(resolve));
}
