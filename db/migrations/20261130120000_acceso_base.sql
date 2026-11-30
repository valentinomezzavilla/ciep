-- Up Migration
-- Etapa 1 · Acceso: usuarios, portales, roles, accesos por portal, sesiones y tokens (RF-01 a RF-05, RN-21)

CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE portal (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo      text NOT NULL UNIQUE CHECK (codigo ~ '^[A-Z_]{2,30}$'),
  nombre      text NOT NULL,
  disponible  boolean NOT NULL DEFAULT false,
  orden       integer NOT NULL DEFAULT 0
);
COMMENT ON TABLE portal IS 'A9: admite códigos nuevos (ADMIN, FAMILIAS) sin rehacer el selector. disponible=false muestra "Próximamente".';

CREATE TABLE rol (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo        text NOT NULL UNIQUE CHECK (codigo ~ '^[A-Z_]{2,40}$'),
  nombre        text NOT NULL,
  descripcion   text,
  requiere_2fa  boolean NOT NULL DEFAULT false,
  es_sistema    boolean NOT NULL DEFAULT false,
  creado_en     timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN rol.requiere_2fa IS 'A10: TOTP obligatorio. Se hace cumplir desde la Etapa 2.';

CREATE TABLE usuario (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  correo             citext NOT NULL UNIQUE,
  nombre             text NOT NULL,
  apellido           text NOT NULL,
  password_hash      text,
  estado             text NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE', 'ACTIVO', 'INACTIVO')),
  intentos_fallidos  integer NOT NULL DEFAULT 0 CHECK (intentos_fallidos >= 0),
  bloqueado_hasta    timestamptz,
  ultimo_ingreso_en  timestamptz,
  creado_en          timestamptz NOT NULL DEFAULT now(),
  actualizado_en     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT usuario_activo_con_password CHECK (estado <> 'ACTIVO' OR password_hash IS NOT NULL)
);

-- AD-03: acceso modelado como usuario, portal y rol. Un rol por portal.
CREATE TABLE acceso_usuario (
  usuario_id  uuid NOT NULL REFERENCES usuario (id),
  portal_id   uuid NOT NULL REFERENCES portal (id),
  rol_id      uuid NOT NULL REFERENCES rol (id),
  creado_en   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_id, portal_id)
);
CREATE INDEX acceso_usuario_rol_idx ON acceso_usuario (rol_id);

-- Sesiones en servidor (D-003): el token solo se guarda con hash.
CREATE TABLE sesion (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id            uuid NOT NULL REFERENCES usuario (id),
  token_hash            text NOT NULL UNIQUE,
  csrf_token            text NOT NULL,
  ip                    inet,
  user_agent            text,
  creada_en             timestamptz NOT NULL DEFAULT now(),
  ultima_actividad_en   timestamptz NOT NULL DEFAULT now(),
  expira_absoluta_en    timestamptz NOT NULL,
  revocada_en           timestamptz
);
CREATE INDEX sesion_usuario_idx ON sesion (usuario_id) WHERE revocada_en IS NULL;

-- Recuperación de contraseña e invitación de usuarios nuevos (RF-01, RF-05).
CREATE TABLE codigo_recuperacion (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id  uuid NOT NULL REFERENCES usuario (id),
  tipo        text NOT NULL CHECK (tipo IN ('RECUPERACION', 'INVITACION')),
  token_hash  text NOT NULL UNIQUE,
  expira_en   timestamptz NOT NULL,
  usado_en    timestamptz,
  creado_en   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX codigo_recuperacion_usuario_idx ON codigo_recuperacion (usuario_id) WHERE usado_en IS NULL;

-- Permisos como dato (D-009): ausencia de fila = sin acceso.
CREATE TABLE permiso (
  id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recurso  text NOT NULL,
  accion   text NOT NULL CHECK (accion IN ('ver', 'crear', 'editar', 'archivar')),
  UNIQUE (recurso, accion)
);

CREATE TABLE rol_permiso (
  rol_id      uuid NOT NULL REFERENCES rol (id),
  permiso_id  uuid NOT NULL REFERENCES permiso (id),
  alcance     text NOT NULL CHECK (alcance IN ('todos', 'propio')),
  PRIMARY KEY (rol_id, permiso_id)
);

-- Down Migration
DROP TABLE IF EXISTS rol_permiso;
DROP TABLE IF EXISTS permiso;
DROP TABLE IF EXISTS codigo_recuperacion;
DROP TABLE IF EXISTS sesion;
DROP TABLE IF EXISTS acceso_usuario;
DROP TABLE IF EXISTS usuario;
DROP TABLE IF EXISTS rol;
DROP TABLE IF EXISTS portal;
