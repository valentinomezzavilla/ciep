-- Up Migration
-- Etapa 2 · Segundo factor TOTP (A10), parámetros del sistema y acceso de emergencia (RF-07, RN-15).

-- Secreto TOTP cifrado con AES-256-GCM desde la aplicación (clave fuera de la base).
-- Mientras `confirmado_en` es NULL el enrolamiento no terminó y el secreto no se acepta para ingresar.
CREATE TABLE usuario_totp (
  usuario_id      uuid PRIMARY KEY REFERENCES usuario (id),
  secreto_cifrado text NOT NULL,
  confirmado_en   timestamptz,
  ultimo_paso     bigint,
  creado_en       timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN usuario_totp.ultimo_paso IS 'Último paso de tiempo aceptado: un código no se puede usar dos veces (anti repetición).';

-- Códigos de respaldo de un solo uso, guardados con hash.
CREATE TABLE codigo_respaldo_2fa (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id  uuid NOT NULL REFERENCES usuario (id),
  codigo_hash text NOT NULL UNIQUE,
  usado_en    timestamptz,
  creado_en   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX codigo_respaldo_2fa_usuario_idx ON codigo_respaldo_2fa (usuario_id) WHERE usado_en IS NULL;

-- Una sesión creada con contraseña queda "a medias" hasta completar el segundo factor.
-- NULL = pendiente. Las sesiones que no lo necesitan nacen con la marca puesta.
ALTER TABLE sesion ADD COLUMN segundo_factor_en timestamptz;
ALTER TABLE sesion ADD COLUMN intentos_2fa integer NOT NULL DEFAULT 0;

-- Parámetros del sistema editables sin tocar código (D-011). Cada etapa agrega sus claves.
CREATE TABLE configuracion (
  clave            text PRIMARY KEY CHECK (clave ~ '^[a-z0-9_]{3,80}$'),
  valor            jsonb NOT NULL,
  descripcion      text NOT NULL,
  actualizado_en   timestamptz NOT NULL DEFAULT now(),
  actualizado_por  uuid
);
INSERT INTO configuracion (clave, valor, descripcion) VALUES
  ('acceso_emergencia_minutos', '120'::jsonb, 'Duración del acceso de emergencia a la historia de un paciente fuera del caseload (RF-07). Valor provisorio hasta la respuesta de CIEP (D-011).');

-- Acceso de emergencia (RF-07, CU-13): lectura temporal con motivo obligatorio. Se usa desde la Etapa 6.
-- Solo agregado, igual que la auditoría. `paciente_id` queda sin clave foránea hasta la Etapa 3.
CREATE TABLE acceso_emergencia (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id   uuid NOT NULL,
  paciente_id  uuid NOT NULL,
  motivo       text NOT NULL CHECK (char_length(btrim(motivo)) >= 10 AND char_length(motivo) <= 500),
  concedido_en timestamptz NOT NULL DEFAULT now(),
  expira_en    timestamptz NOT NULL,
  ip           inet,
  CONSTRAINT acceso_emergencia_vigencia CHECK (expira_en > concedido_en)
);
CREATE INDEX acceso_emergencia_vigente_idx ON acceso_emergencia (usuario_id, paciente_id, expira_en DESC);
COMMENT ON TABLE acceso_emergencia IS 'RF-07: solo lectura, con motivo y vencimiento. No habilita edición. La notificación a Coordinación sale por la outbox en la Etapa 7.';

CREATE TRIGGER acceso_emergencia_solo_agregado
  BEFORE UPDATE OR DELETE ON acceso_emergencia
  FOR EACH ROW EXECUTE FUNCTION rechazar_modificacion();
CREATE TRIGGER acceso_emergencia_sin_truncate
  BEFORE TRUNCATE ON acceso_emergencia
  FOR EACH STATEMENT EXECUTE FUNCTION rechazar_modificacion();
REVOKE UPDATE, DELETE, TRUNCATE ON acceso_emergencia FROM ciep_app;

-- Down Migration
DROP TABLE IF EXISTS acceso_emergencia;
DROP TABLE IF EXISTS configuracion;
ALTER TABLE sesion DROP COLUMN IF EXISTS intentos_2fa;
ALTER TABLE sesion DROP COLUMN IF EXISTS segundo_factor_en;
DROP TABLE IF EXISTS codigo_respaldo_2fa;
DROP TABLE IF EXISTS usuario_totp;
