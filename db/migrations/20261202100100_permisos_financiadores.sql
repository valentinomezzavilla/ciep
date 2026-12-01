-- Up Migration
-- Etapa 3 · Recurso "financiadores" (A5). La matriz de la sección 11 no lo traía: se agrega con permisos
-- análogos a los de consultorios. El Administrador tiene todo (D-029); el resto se edita desde la interfaz.

INSERT INTO permiso (recurso, accion) VALUES
  ('financiadores', 'ver'),
  ('financiadores', 'crear'),
  ('financiadores', 'editar'),
  ('financiadores', 'archivar')
ON CONFLICT (recurso, accion) DO NOTHING;

INSERT INTO rol_permiso (rol_id, permiso_id, alcance)
SELECT r.id, p.id, m.alcance
FROM (VALUES
  ('ADMINISTRADOR', 'ver', 'todos'),
  ('ADMINISTRADOR', 'crear', 'todos'),
  ('ADMINISTRADOR', 'editar', 'todos'),
  ('ADMINISTRADOR', 'archivar', 'todos'),
  ('DIRECCION', 'ver', 'todos'),
  ('COORDINACION', 'ver', 'todos'),
  ('COORDINACION', 'crear', 'todos'),
  ('COORDINACION', 'editar', 'todos'),
  ('ADMINISTRATIVO', 'ver', 'todos')
) AS m (rol, accion, alcance)
JOIN rol r ON r.codigo = m.rol
JOIN permiso p ON p.recurso = 'financiadores' AND p.accion = m.accion
ON CONFLICT (rol_id, permiso_id) DO NOTHING;

-- Down Migration
DELETE FROM rol_permiso WHERE permiso_id IN (SELECT id FROM permiso WHERE recurso = 'financiadores');
DELETE FROM permiso WHERE recurso = 'financiadores';
