import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { buildUserExport } from '../src/lib/userExport.js';
import { buildExcelWorkbook } from '../src/lib/excelExport.js';

const users = [
  { id: 1, nombre: 'Administradora de prueba', rol: 'administrador', activo: true, dni: '00123456', telefono: '012345678', sueldo: '1500.50', hijos: 0, sexo: 'Mujer', grado_academico: 'Universitario', puesto: 'Administración', fecha_ingreso: '2026-01-15', created_at: '2026-01-15T15:30:00Z', alergia: 'Ninguna', password_hash: 'NO_EXPORTAR', token: 'NO_EXPORTAR', es_sistema: false, nuevo_campo: 'Dato adicional' },
  { id: 2, nombre: 'Operante de prueba', rol: 'operante', activo: false, sueldo: null, hijos: null, talla_polo: 'M' }
];

test('Exporta toda la ficha y todos los roles sin credenciales; conserva ceros y datos vacíos', () => {
  const { columns, rows } = buildUserExport(users);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].Rol, 'administrador');
  assert.equal(rows[0].Estado, 'Activo');
  assert.equal(rows[1].Estado, 'Inactivo');
  assert.equal(rows[0]['Número de hijos'], 0);
  assert.equal(rows[1]['Número de hijos'], '');
  assert.equal(rows[0]['Sueldo (S/)'], 1500.5);
  assert.equal(rows[1]['Sueldo (S/)'], '');
  assert.equal(rows[0].DNI, '00123456');
  assert.equal(rows[0]['Nuevo campo'], 'Dato adicional');
  assert.ok(columns.includes('Puesto') && columns.includes('Fecha de salida') && columns.includes('Condición de salud'));
  assert.ok(!columns.includes('Activo'));
  assert.ok(!JSON.stringify({ columns, rows }).includes('NO_EXPORTAR'));
  for (const activo of [false, 0, '0', 'false', 'no', 'Inactivo']) assert.equal(buildUserExport([{ activo }]).rows[0].Estado, 'Inactivo');
});

test('XLSX reabierto conserva tabla, filtros, fechas, formatos, estados y otras hojas', async () => {
  const dataset = { key: 'usuarios', label: 'Usuarios', ...buildUserExport(users) };
  const workbook = await buildExcelWorkbook([dataset, { label: 'Actividades', columns: ['Cantidad'], rows: [{ Cantidad: 0 }] }]);
  const reopened = new ExcelJS.Workbook();
  await reopened.xlsx.load(await workbook.xlsx.writeBuffer());
  const sheet = reopened.getWorksheet('Usuarios');
  const col = (label) => dataset.columns.indexOf(label) + 1;
  assert.equal(sheet.getCell('A1').value, 'DIRECTORIO DE USUARIOS');
  assert.match(sheet.getCell('A2').value, /Total: 2.*Activos: 1.*Inactivos: 1/);
  assert.equal(sheet.getCell(5, col('Estado')).value, 'Estado');
  assert.equal(sheet.getCell(6, col('DNI')).value, '00123456');
  assert.equal(sheet.getCell(6, col('DNI')).numFmt, '@');
  assert.equal(sheet.getCell(6, col('Estado')).value, 'Activo');
  assert.equal(sheet.getCell(7, col('Estado')).value, 'Inactivo');
  assert.equal(sheet.getCell(6, col('Sueldo (S/)')).value, 1500.5);
  assert.equal(sheet.getCell(6, col('Fecha de ingreso')).value.toISOString(), '2026-01-15T00:00:00.000Z');
  assert.equal(sheet.getCell(6, col('Fecha de creación')).value.toISOString(), '2026-01-15T10:30:00.000Z');
  assert.equal(sheet.getCell(6, col('DNI')).alignment.horizontal, 'center');
  assert.equal(sheet.getCell(6, col('Nombre')).alignment.horizontal, 'center');
  assert.equal(sheet.getCell(6, col('Sueldo (S/)')).alignment.vertical, 'middle');
  assert.equal(sheet.views[0].ySplit, 5);
  assert.equal(sheet.views[0].xSplit, 3);
  assert.equal(sheet.getTables()[0].table.tableRef, `A5:AF7`);
  assert.equal(sheet.conditionalFormattings.length, 1);
  assert.equal(reopened.getWorksheet('Actividades').getCell('A2').value, 0);
});

test('Exportación sin usuarios genera una tabla válida sin fallar', async () => {
  const workbook = await buildExcelWorkbook([{ label: 'Usuarios', ...buildUserExport([]) }]);
  assert.ok((await workbook.xlsx.writeBuffer()).byteLength > 0);
});


test('Omite columnas adicionales vacías sin perder datos de otros usuarios, ceros o booleanos', () => {
  const { columns, rows } = buildUserExport([
    { apellidos: null, nombres: "  ", datos_legado_apoyo: {}, extra: "", saldo_extra: 0, otra_bandera: false },
    { apellidos: "", nombres: null, datos_legado_apoyo: { vacio: [] }, extra: "Dato registrado" }
  ]);
  for (const label of ['Apellidos', 'Nombres', 'Datos legado apoyo']) assert.ok(!columns.includes(label));
  assert.ok(columns.includes('Extra'));
  assert.equal(rows[1].Extra, 'Dato registrado');
  assert.equal(rows[0]['Saldo extra'], 0);
  assert.equal(rows[0]['Otra bandera'], 'No');
  assert.ok(columns.includes('DNI')); // Keep the standard personnel form stable.
});
