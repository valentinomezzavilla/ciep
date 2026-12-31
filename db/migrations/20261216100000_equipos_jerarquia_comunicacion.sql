-- Up Migration
-- Etapa 8 · Equipos, jerarquía, organigrama y comunicación (RF-60 a RF-66, RN-19, RN-20). Criterios en D-050.

-- RF-60: el equipo suma tipo, descripción y estado. Archivar un equipo le quita efectos (alcance del
-- Líder, jerarquía, conversación) sin borrar nada.
ALTER TABLE equipo
  ADD COLUMN tipo text NOT NULL DEFAULT 'AREA' CHECK (tipo IN ('ESPECIALIDAD', 'CASO', 'AREA')),
  ADD COLUMN descripcion text CHECK (char_length(descripcion) <= 300),
  ADD COLUMN estado text NOT NULL DEFAULT 'ACTIVO' CHECK (estado IN ('ACTIVO', 'ARCHIVADO')),
  ADD COLUMN archivado_en timestamptz,
  ADD COLUMN actualizado_en timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT equipo_archivado CHECK ((estado = 'ARCHIVADO') = (archivado_en IS NOT NULL));

-- RF-61, RN-19: cada integrante tiene a lo sumo un superior directo (una sola columna) dentro del
-- mismo equipo (clave foránea compuesta). Quitar a alguien no borra la fila: se marca `hasta`.
ALTER TABLE integrante_equipo
  ADD COLUMN cargo text CHECK (char_length(btrim(cargo)) BETWEEN 2 AND 60),
  ADD COLUMN superior_id uuid,
  ADD COLUMN desde timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN hasta timestamptz,
  ADD CONSTRAINT integrante_superior_fk FOREIGN KEY (equipo_id, superior_id)
    REFERENCES integrante_equipo (equipo_id, profesional_id),
  ADD CONSTRAINT integrante_no_es_su_superior CHECK (superior_id IS DISTINCT FROM profesional_id),
  ADD CONSTRAINT integrante_lider_sin_superior CHECK (NOT es_lider OR superior_id IS NULL),
  ADD CONSTRAINT integrante_baja CHECK (hasta IS NULL OR (NOT es_lider AND superior_id IS NULL));
CREATE INDEX integrante_equipo_profesional_idx ON integrante_equipo (profesional_id) WHERE hasta IS NULL;

-- RN-19: el superior es un integrante vigente y la cadena de superiores no vuelve al integrante.
-- La API bloquea el equipo antes de cambiar la jerarquía, así dos cambios simultáneos no arman un ciclo.
CREATE FUNCTION integrante_jerarquia_valida() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.superior_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM integrante_equipo
    WHERE equipo_id = NEW.equipo_id AND profesional_id = NEW.superior_id AND hasta IS NULL
  ) THEN
    RAISE EXCEPTION 'RN-19: el superior tiene que ser un integrante vigente del equipo'
      USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (
    WITH RECURSIVE cadena (id, n) AS (
      SELECT NEW.superior_id, 1
      UNION ALL
      SELECT i.superior_id, c.n + 1
      FROM cadena c
      JOIN integrante_equipo i ON i.equipo_id = NEW.equipo_id AND i.profesional_id = c.id
      WHERE i.superior_id IS NOT NULL AND c.n < 500
    )
    SELECT 1 FROM cadena WHERE id = NEW.profesional_id
  ) THEN
    RAISE EXCEPTION 'RN-19: la jerarquía no admite ciclos' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER integrante_jerarquia
  BEFORE INSERT OR UPDATE OF superior_id, equipo_id, profesional_id ON integrante_equipo
  FOR EACH ROW EXECUTE FUNCTION integrante_jerarquia_valida();

-- RF-62: acciones del superior sobre sus integrantes, por equipo. Sin fila = valor inicial (D-050).
CREATE TABLE accion_equipo (
  equipo_id        uuid NOT NULL REFERENCES equipo (id),
  accion           text NOT NULL CHECK (accion IN (
                     'VER_AGENDA', 'REASIGNAR_PACIENTES', 'APROBAR_LICENCIA', 'VER_EVOLUTIVAS', 'EDITAR_EVOLUTIVAS')),
  permitida        boolean NOT NULL,
  actualizada_por  uuid REFERENCES usuario (id),
  actualizada_en   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (equipo_id, accion)
);

-- RF-64: conversación del equipo (una por equipo) o directa entre dos usuarios (una por par, ordenado).
CREATE TABLE conversacion (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo               text NOT NULL CHECK (tipo IN ('EQUIPO', 'DIRECTA')),
  equipo_id          uuid UNIQUE REFERENCES equipo (id),
  usuario_a          uuid REFERENCES usuario (id),
  usuario_b          uuid REFERENCES usuario (id),
  creada_en          timestamptz NOT NULL DEFAULT now(),
  ultimo_mensaje_en  timestamptz,
  CONSTRAINT conversacion_forma CHECK (
    (tipo = 'EQUIPO' AND equipo_id IS NOT NULL AND usuario_a IS NULL AND usuario_b IS NULL)
    OR (tipo = 'DIRECTA' AND equipo_id IS NULL AND usuario_a IS NOT NULL AND usuario_b IS NOT NULL
        AND usuario_a < usuario_b)
  )
);
CREATE UNIQUE INDEX conversacion_directa_unica ON conversacion (usuario_a, usuario_b) WHERE tipo = 'DIRECTA';
CREATE INDEX conversacion_usuario_b_idx ON conversacion (usuario_b) WHERE tipo = 'DIRECTA';

-- Los mensajes pueden hablar de pacientes: el texto va cifrado en la aplicación (AES-256-GCM, como lo
-- clínico, D-048). El id lo genera la API porque forma parte del contexto del cifrado. Solo agregado.
CREATE TABLE mensaje (
  id               uuid PRIMARY KEY,
  conversacion_id  uuid NOT NULL REFERENCES conversacion (id),
  autor_id         uuid NOT NULL REFERENCES usuario (id),
  texto            bytea NOT NULL,
  creado_en        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX mensaje_conversacion_idx ON mensaje (conversacion_id, creado_en DESC);

CREATE TABLE lectura_conversacion (
  conversacion_id  uuid NOT NULL REFERENCES conversacion (id),
  usuario_id       uuid NOT NULL REFERENCES usuario (id),
  leido_hasta      timestamptz NOT NULL,
  PRIMARY KEY (conversacion_id, usuario_id)
);

-- RF-65: avisos generales a todo el centro (sin equipo) o a un equipo. Se archivan, no se borran.
CREATE TABLE aviso (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  equipo_id      uuid REFERENCES equipo (id),
  titulo         text NOT NULL CHECK (char_length(btrim(titulo)) BETWEEN 3 AND 120),
  cuerpo         text NOT NULL CHECK (char_length(btrim(cuerpo)) BETWEEN 1 AND 4000),
  autor_id       uuid NOT NULL REFERENCES usuario (id),
  creado_en      timestamptz NOT NULL DEFAULT now(),
  archivado_en   timestamptz,
  archivado_por  uuid REFERENCES usuario (id),
  CONSTRAINT aviso_archivado CHECK ((archivado_en IS NULL) = (archivado_por IS NULL))
);
CREATE INDEX aviso_vigente_idx ON aviso (creado_en DESC) WHERE archivado_en IS NULL;

REVOKE DELETE, TRUNCATE ON accion_equipo, conversacion, mensaje, lectura_conversacion, aviso FROM ciep_app;
REVOKE UPDATE ON mensaje FROM ciep_app;

-- Archivar avisos de otros (el autor archiva los suyos). Solo el Administrador por defecto (D-029).
INSERT INTO permiso (recurso, accion) VALUES ('mensajes', 'archivar') ON CONFLICT DO NOTHING;
INSERT INTO rol_permiso (rol_id, permiso_id, alcance)
SELECT r.id, p.id, 'todos'
FROM rol r JOIN permiso p ON p.recurso = 'mensajes' AND p.accion = 'archivar'
WHERE r.codigo = 'ADMINISTRADOR'
ON CONFLICT DO NOTHING;

-- Down Migration
DELETE FROM rol_permiso WHERE permiso_id IN (SELECT id FROM permiso WHERE recurso = 'mensajes' AND accion = 'archivar');
DELETE FROM permiso WHERE recurso = 'mensajes' AND accion = 'archivar';
DROP TABLE aviso, lectura_conversacion, mensaje, conversacion, accion_equipo;
DROP TRIGGER integrante_jerarquia ON integrante_equipo;
DROP FUNCTION integrante_jerarquia_valida();
DELETE FROM integrante_equipo WHERE hasta IS NOT NULL;
DROP INDEX integrante_equipo_profesional_idx;
ALTER TABLE integrante_equipo
  DROP CONSTRAINT integrante_baja,
  DROP CONSTRAINT integrante_lider_sin_superior,
  DROP CONSTRAINT integrante_no_es_su_superior,
  DROP CONSTRAINT integrante_superior_fk,
  DROP COLUMN hasta,
  DROP COLUMN desde,
  DROP COLUMN superior_id,
  DROP COLUMN cargo;
ALTER TABLE equipo
  DROP CONSTRAINT equipo_archivado,
  DROP COLUMN actualizado_en,
  DROP COLUMN archivado_en,
  DROP COLUMN estado,
  DROP COLUMN descripcion,
  DROP COLUMN tipo;
