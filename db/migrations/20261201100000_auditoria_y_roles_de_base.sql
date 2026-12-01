-- Up Migration
-- Etapa 2 · Auditoría de solo agregado (RNF-05, AD-05, RF-08) y separación de usuarios de base (D-019).

-- Rol de grupo de la aplicación. No inicia sesión: el usuario con contraseña lo crea
-- `npm run db:rol-app` (la contraseña no se guarda en migraciones). Sin DDL, sin dueño de tablas.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ciep_app') THEN
    CREATE ROLE ciep_app NOLOGIN;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO ciep_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ciep_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ciep_app;
-- Las tablas que creen las próximas migraciones heredan estos permisos; las de solo agregado los revocan.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ciep_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ciep_app;
-- La aplicación no toca el control de migraciones.
REVOKE ALL ON TABLE pgmigrations FROM ciep_app;

-- Auditoría: quién, qué, sobre qué, desde dónde y cuándo. Sin datos clínicos ni personales en `detalle`.
-- `usuario_id` y `paciente_id` son referencias lógicas, sin clave foránea: el registro tiene que
-- sobrevivir a cualquier cambio en esas tablas (y `paciente` llega recién en la Etapa 3).
CREATE TABLE evento_auditoria (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ocurrio_en   timestamptz NOT NULL DEFAULT now(),
  usuario_id   uuid,
  accion       text NOT NULL CHECK (accion ~ '^[A-Z0-9_]{3,60}$'),
  categoria    text NOT NULL CHECK (categoria IN ('ACCESO', 'CAMBIO', 'LECTURA_CLINICA', 'EXPORTACION', 'EMERGENCIA', 'SEGURIDAD')),
  resultado    text NOT NULL DEFAULT 'OK' CHECK (resultado IN ('OK', 'FALLIDO', 'DENEGADO')),
  portal       text,
  recurso      text,
  recurso_id   uuid,
  paciente_id  uuid,
  ip           inet,
  detalle      jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(detalle) = 'object' AND pg_column_size(detalle) <= 4096)
);
COMMENT ON TABLE evento_auditoria IS 'AD-05: solo agregado. El trigger frena UPDATE, DELETE y TRUNCATE incluso al dueño; el rol de la aplicación además no tiene esos permisos.';
COMMENT ON COLUMN evento_auditoria.detalle IS 'Solo identificadores y nombres de campos. Nunca contenido clínico ni datos personales (RNF-04).';

CREATE INDEX evento_auditoria_fecha_idx ON evento_auditoria (ocurrio_en DESC, id DESC);
CREATE INDEX evento_auditoria_usuario_idx ON evento_auditoria (usuario_id, ocurrio_en DESC);
CREATE INDEX evento_auditoria_paciente_idx ON evento_auditoria (paciente_id, ocurrio_en DESC) WHERE paciente_id IS NOT NULL;
CREATE INDEX evento_auditoria_accion_idx ON evento_auditoria (accion, ocurrio_en DESC);

CREATE FUNCTION rechazar_modificacion() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'La tabla % es de solo agregado: no admite % (AD-05)', TG_TABLE_NAME, TG_OP
    USING ERRCODE = '42501';
END
$$;

CREATE TRIGGER evento_auditoria_solo_agregado
  BEFORE UPDATE OR DELETE ON evento_auditoria
  FOR EACH ROW EXECUTE FUNCTION rechazar_modificacion();
CREATE TRIGGER evento_auditoria_sin_truncate
  BEFORE TRUNCATE ON evento_auditoria
  FOR EACH STATEMENT EXECUTE FUNCTION rechazar_modificacion();

REVOKE UPDATE, DELETE, TRUNCATE ON evento_auditoria FROM ciep_app;

-- Down Migration
DROP TABLE IF EXISTS evento_auditoria;
DROP FUNCTION IF EXISTS rechazar_modificacion();
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM ciep_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM ciep_app;
