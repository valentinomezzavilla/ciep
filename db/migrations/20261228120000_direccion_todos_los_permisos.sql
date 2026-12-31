-- Up Migration
-- Decisión del usuario (2026-12-28, D-061): Dirección puede hacer todo en los dos portales, igual que
-- el Administrador (D-029). Reemplaza la lectura de A1. Se puede acotar desde Roles.
INSERT INTO rol_permiso (rol_id, permiso_id, alcance)
SELECT r.id, p.id, 'todos'
FROM rol r
CROSS JOIN permiso p
WHERE r.codigo = 'DIRECCION'
ON CONFLICT (rol_id, permiso_id) DO UPDATE SET alcance = 'todos';

UPDATE rol SET descripcion = 'Dirige el centro: puede hacer todo en los dos portales'
WHERE codigo = 'DIRECCION';

-- Down Migration
-- Vuelve a la matriz por defecto anterior.
UPDATE rol SET descripcion = 'Supervisa la operación completa y los reportes' WHERE codigo = 'DIRECCION';
DELETE FROM rol_permiso
WHERE rol_id = (SELECT id FROM rol WHERE codigo = 'DIRECCION')
  AND permiso_id IN (
    SELECT id FROM permiso
    WHERE (recurso, accion) NOT IN (
    ('adjuntos', 'crear'),
    ('adjuntos', 'editar'),
    ('adjuntos', 'ver'),
    ('admisiones', 'ver'),
    ('agenda', 'ver'),
    ('alertas', 'ver'),
    ('asistencia', 'ver'),
    ('auditoria', 'ver'),
    ('configuracion', 'ver'),
    ('consultorios', 'ver'),
    ('dai_acompanamientos', 'ver'),
    ('dai_asignaciones', 'ver'),
    ('dai_comunicaciones', 'ver'),
    ('dai_cronograma', 'ver'),
    ('dai_directorio', 'ver'),
    ('dai_documentacion', 'ver'),
    ('dai_domicilio', 'ver'),
    ('dai_informes', 'ver'),
    ('dai_informes_envio', 'ver'),
    ('dai_mapa', 'editar'),
    ('dai_mapa', 'ver'),
    ('dai_pacientes', 'ver'),
    ('dai_plan', 'ver'),
    ('dai_reportes', 'ver'),
    ('dai_solicitudes', 'ver'),
    ('equipos', 'ver'),
    ('financiadores', 'ver'),
    ('historial_clinico', 'ver'),
    ('instituciones', 'ver'),
    ('mensajes', 'crear'),
    ('mensajes', 'ver'),
    ('pacientes', 'archivar'),
    ('pacientes', 'ver'),
    ('plan_terapeutico', 'ver'),
    ('profesionales', 'ver'),
    ('reglas_alerta', 'ver'),
    ('reportes', 'ver'),
    ('usuarios', 'ver')
    )
  );
