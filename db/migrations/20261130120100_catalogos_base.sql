-- Up Migration
-- Etapa 1 · Catálogos del sistema (no son datos de ejemplo): portales, roles iniciales y
-- permisos sobre "usuarios". La Etapa 2 completa la matriz de la sección 11 (con A1).

INSERT INTO portal (codigo, nombre, disponible, orden) VALUES
  ('CENTRO', 'CENTRO CIEP', true, 1),
  ('DAI', 'DAI', false, 2);

INSERT INTO rol (codigo, nombre, descripcion, requiere_2fa, es_sistema) VALUES
  ('ADMINISTRADOR', 'Administrador', 'Configura el sistema, usuarios, roles y reglas', true, true),
  ('DIRECCION', 'Dirección', 'Supervisa la operación completa y los reportes', true, true),
  ('COORDINACION', 'Coordinación', 'Gestiona equipos, asignaciones, alertas y admisiones', false, true),
  ('ADMINISTRATIVO', 'Administrativo / Recepción', 'Carga pacientes, agenda turnos y hace check-in', false, true),
  ('PROFESIONAL', 'Profesional', 'Atiende a sus pacientes y registra evolutivas', false, true);

INSERT INTO permiso (recurso, accion) VALUES
  ('usuarios', 'ver'),
  ('usuarios', 'crear'),
  ('usuarios', 'editar'),
  ('usuarios', 'archivar');

-- Matriz sección 11, fila "Usuarios y roles": Administrador V C E A; Dirección V; el resto sin acceso.
INSERT INTO rol_permiso (rol_id, permiso_id, alcance)
SELECT r.id, p.id, 'todos'
FROM rol r
JOIN permiso p ON p.recurso = 'usuarios'
WHERE r.codigo = 'ADMINISTRADOR';

INSERT INTO rol_permiso (rol_id, permiso_id, alcance)
SELECT r.id, p.id, 'todos'
FROM rol r
JOIN permiso p ON p.recurso = 'usuarios' AND p.accion = 'ver'
WHERE r.codigo = 'DIRECCION';

-- Down Migration
DELETE FROM rol_permiso;
DELETE FROM permiso;
DELETE FROM rol;
DELETE FROM portal;
