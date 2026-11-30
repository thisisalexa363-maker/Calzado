# Formulario-web

## Permisos de Sistemas

En **Usuarios > Perfiles y permisos**, Sistemas puede configurar un rol o las
excepciones de un usuario (Permitir, Denegar o Heredar). Las excepciones individuales
prevalecen sobre el rol. Para vistas parciales, deniega **Dashboard completo** y
permite indicadores de ingreso/despacho, duración de lotes y distribución de errores
según corresponda. El mes de esta distribución sigue el filtro global del dashboard.

Los permisos se comprueban en el backend en cada solicitud; la interfaz actualiza
la sesión cada 30 segundos. Solo Sistemas administra permisos y consulta su historial.

Para instalar esta función en otra base, aplica `sql/056_perfiles_acceso.sql`,
`sql/057_acceso_solo_backend.sql` y `sql/058_funciones_solo_backend.sql`, y ejecuta
`npm run setup:access-audit` con la configuración privada del backend. La cuenta
`sistemas` debe existir previamente con su propia contraseña: la migración no
crea credenciales compartidas. Publica también las Functions de Netlify.

Validación local: `node --test tests/*.test.mjs` y `npm run build`.
`npm run test:access-live` requiere `ACCESS_TEST_PASSWORD` de Sistemas y utiliza
una cuenta temporal de prueba; no modifica registros operativos existentes.

## Despliegue en Netlify

El proyecto incluye `netlify.toml` y una funcion backend para que `/api/*` funcione fuera de la computadora local.

Configura en **Netlify > Site configuration > Environment variables**:

- `VITE_SUPABASE_URL`: URL del proyecto Supabase.
- `VITE_SUPABASE_PUBLISHABLE_KEY`: clave publica usada por React.
- `SUPABASE_URL`: la misma URL del proyecto Supabase.
- `SUPABASE_SECRET_KEY`: clave secreta disponible solamente para Functions.
- `API_SESSION_SECRET`: cadena privada larga y aleatoria para firmar sesiones.
- `GMAIL_USER`: cuenta remitente del reporte (`calzado661@gmail.com`).
- `GMAIL_APP_PASSWORD`: contrasena de aplicacion de 16 caracteres creada en Google.

Las variables secretas deben configurarse en la interfaz, CLI o API de Netlify; no deben escribirse en `netlify.toml` ni subirse a Git.

El despliegue debe incluir el repositorio completo. Subir solamente la carpeta `dist` no despliega `netlify/functions`.

## Personal de apoyo

Antes de usar el interruptor **Personal de apoyo** en Usuarios, ejecuta
`sql/054_apoyo_en_usuarios.sql` en el editor SQL de Supabase. El apoyo se guarda
en `usuarios` con `tipo = 'Apoyo'`; los demas usuarios tienen `tipo = 'Normal'`.
La migracion convierte cualquier registro de apoyo creado con el esquema anterior,
reasigna sus tareas e incidencias al ID de `usuarios` y elimina la tabla antigua.
Despues ejecuta `sql/055_apoyo_sin_puntaje.sql` para dejar en cero los puntos
historicos de apoyo y mantenerlos en cero en registros futuros.

## Temas por usuario

Ejecuta `sql/053_preferencias_tema_usuario.sql` en el editor SQL de Supabase.
Cada usuario conserva su tema y sus colores personalizados al volver a ingresar,
incluso desde otro dispositivo.

## Reportes automaticos de notificaciones

1. Ejecuta, en orden, `sql/017_reporte_asistencia_automatico.sql`, `sql/018_multiples_programaciones_reporte_asistencia.sql`, `sql/019_reporte_actividades_por_turno.sql` y `sql/022_multiples_programaciones_reporte_actividad.sql` en el editor SQL de Supabase.
2. Activa la verificacion en dos pasos de `calzado661@gmail.com` y crea una contrasena de aplicacion para el sistema.
3. Guarda `GMAIL_USER` y `GMAIL_APP_PASSWORD` como variables privadas con alcance **Functions** en Netlify.
4. Publica el sitio. La funcion programada revisa cada minuto la hora configurada en el apartado **Notificaciones** (zona horaria `America/Lima`).

Cada programacion de asistencia puede tener su propio nombre, horario, destinatarios y seleccion de trabajadores activos. La pestaña **Registros de actividades** admite de la misma forma varias programaciones, cada una con su propio nombre, horarios de mañana y tarde, destinatarios y seleccion de operantes activos. Cada correo de asistencia incluye dos reportes (asistieron / no asistieron) y cada correo de actividades incluye dos reportes (registraron actividad / no registraron). Las programaciones eliminadas se archivan para conservar su historial de envios. La contrasena de Gmail nunca se guarda en Supabase ni se envia al navegador.
