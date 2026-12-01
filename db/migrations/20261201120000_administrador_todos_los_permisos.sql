-- Up Migration
-- Decisión del usuario (2026-12-01, D-029): el Administrador puede hacer todo. Reemplaza el valor por
-- defecto de A1 (Administrador sin contenido clínico). Sigue siendo configurable desde la interfaz.
-- Cada lectura clínica del Administrador queda auditada igual que la de cualquier rol (RN-17).

INSERT INTO rol_permiso (rol_id, permiso_id, alcance)
SELECT r.id, p.id, 'todos'
FROM rol r
CROSS JOIN permiso p
WHERE r.codigo = 'ADMINISTRADOR'
ON CONFLICT (rol_id, permiso_id) DO UPDATE SET alcance = 'todos';

-- Down Migration
-- Vuelve a la matriz de la Etapa 2 (A1 original): saca todo lo que esa matriz no daba al Administrador.
DELETE FROM rol_permiso
WHERE rol_id = (SELECT id FROM rol WHERE codigo = 'ADMINISTRADOR')
  AND permiso_id IN (
    SELECT id FROM permiso
    WHERE (recurso, accion) NOT IN (
    ('usuarios', 'ver'),
    ('usuarios', 'crear'),
    ('usuarios', 'editar'),
    ('usuarios', 'archivar'),
    ('auditoria', 'ver'),
    ('reglas_alerta', 'ver'),
    ('reglas_alerta', 'crear'),
    ('reglas_alerta', 'editar'),
    ('profesionales', 'ver'),
    ('profesionales', 'crear'),
    ('profesionales', 'editar'),
    ('profesionales', 'archivar'),
    ('pacientes', 'ver'),
    ('pacientes', 'crear'),
    ('pacientes', 'editar'),
    ('pacientes', 'archivar'),
    ('admisiones', 'ver'),
    ('consentimientos', 'ver'),
    ('agenda', 'ver'),
    ('asistencia', 'ver'),
    ('alertas', 'ver'),
    ('consultorios', 'ver'),
    ('consultorios', 'crear'),
    ('consultorios', 'editar'),
    ('consultorios', 'archivar'),
    ('equipos', 'ver'),
    ('equipos', 'crear'),
    ('equipos', 'editar'),
    ('equipos', 'archivar'),
    ('mensajes', 'ver'),
    ('mensajes', 'crear'),
    ('reportes', 'ver')
    )
  );
