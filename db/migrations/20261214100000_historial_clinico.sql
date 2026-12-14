-- Up Migration
-- Etapa 6 · Historial clínico (RF-30 a RF-37, RN-07, RN-08 con D-046 #8, RN-15 a RN-18, RF-07).
-- El contenido clínico (texto de las entradas, del plan y de los adjuntos) se guarda CIFRADO por la
-- aplicación (AES-256-GCM, clave fuera de la base). Formato de `contenido`: versión de clave (1 byte) |
-- iv (12) | etiqueta (16) | cifrado. La base solo ve bytes opacos: los filtros usan columnas no clínicas.

-- Entradas del historial: evolutivas (sobre un turno finalizado, RN-07) e informes.
CREATE TABLE entrada_clinica (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paciente_id uuid NOT NULL REFERENCES paciente (persona_id),
  tipo text NOT NULL CHECK (tipo IN ('EVOLUTIVA', 'INFORME')),
  turno_id uuid REFERENCES turno (id),
  profesional_id uuid NOT NULL REFERENCES profesional (persona_id),
  especialidad_id uuid REFERENCES especialidad (id),
  fecha date NOT NULL,
  version_actual integer NOT NULL DEFAULT 1 CHECK (version_actual >= 1),
  creada_por uuid NOT NULL REFERENCES usuario (id),
  creada_en timestamptz NOT NULL DEFAULT now(),
  actualizada_en timestamptz NOT NULL DEFAULT now(),
  archivada_en timestamptz,
  archivada_por uuid REFERENCES usuario (id),
  motivo_archivo text CHECK (motivo_archivo IS NULL OR length(trim(motivo_archivo)) BETWEEN 3 AND 500),
  CHECK ((tipo = 'EVOLUTIVA') = (turno_id IS NOT NULL)),
  CHECK ((archivada_en IS NULL) = (archivada_por IS NULL)),
  CHECK ((archivada_en IS NULL) = (motivo_archivo IS NULL)),
  -- La evolutiva es de un participante del turno (A8).
  FOREIGN KEY (turno_id, paciente_id) REFERENCES turno_participante (turno_id, paciente_id)
);
-- Una evolutiva vigente por paciente y sesión.
CREATE UNIQUE INDEX entrada_clinica_una_evolutiva ON entrada_clinica (turno_id, paciente_id)
  WHERE tipo = 'EVOLUTIVA' AND archivada_en IS NULL;
CREATE INDEX entrada_clinica_paciente ON entrada_clinica (paciente_id, fecha DESC);
CREATE INDEX entrada_clinica_profesional ON entrada_clinica (profesional_id);

-- RF-34: cada edición es una versión nueva; ninguna se modifica ni se borra.
CREATE TABLE version_entrada (
  entrada_id uuid NOT NULL REFERENCES entrada_clinica (id),
  numero integer NOT NULL CHECK (numero >= 1),
  contenido bytea NOT NULL CHECK (octet_length(contenido) BETWEEN 30 AND 200000),
  autor_id uuid NOT NULL REFERENCES usuario (id),
  creada_en timestamptz NOT NULL DEFAULT now(),
  motivo text CHECK (motivo IS NULL OR length(trim(motivo)) BETWEEN 3 AND 500),
  PRIMARY KEY (entrada_id, numero)
);

-- RF-33: un plan terapéutico por paciente, con versiones (objetivos, estado y revisión).
CREATE TABLE plan_terapeutico (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paciente_id uuid NOT NULL UNIQUE REFERENCES paciente (persona_id),
  version_actual integer NOT NULL DEFAULT 1 CHECK (version_actual >= 1),
  fecha_revision date,
  creado_por uuid NOT NULL REFERENCES usuario (id),
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE version_plan (
  plan_id uuid NOT NULL REFERENCES plan_terapeutico (id),
  numero integer NOT NULL CHECK (numero >= 1),
  -- El plan inicial de una admisión (Etapa 4) es una versión del plan con su admisión.
  admision_id uuid REFERENCES admision (id),
  contenido bytea NOT NULL CHECK (octet_length(contenido) BETWEEN 30 AND 200000),
  fecha_revision date,
  autor_id uuid NOT NULL REFERENCES usuario (id),
  creada_en timestamptz NOT NULL DEFAULT now(),
  motivo text CHECK (motivo IS NULL OR length(trim(motivo)) BETWEEN 3 AND 500),
  PRIMARY KEY (plan_id, numero)
);
CREATE UNIQUE INDEX version_plan_una_por_admision ON version_plan (admision_id)
  WHERE admision_id IS NOT NULL;

CREATE FUNCTION impedir_cambio_version_clinica() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Las versiones clínicas son de solo agregado (RF-34, RN-18)'; END;
$$;
CREATE TRIGGER version_entrada_inmutable BEFORE UPDATE OR DELETE ON version_entrada
  FOR EACH ROW EXECUTE FUNCTION impedir_cambio_version_clinica();
CREATE TRIGGER version_plan_inmutable BEFORE UPDATE OR DELETE ON version_plan
  FOR EACH ROW EXECUTE FUNCTION impedir_cambio_version_clinica();

-- Adjuntos: vínculo opcional con una entrada (RF-32) y cifrado en la aplicación (D-040, D-043).
ALTER TABLE adjunto
  ADD COLUMN entrada_id uuid REFERENCES entrada_clinica (id),
  ADD COLUMN cifrado boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT adjunto_entrada_clinica CHECK (entrada_id IS NULL OR categoria = 'CLINICO');
CREATE INDEX adjunto_entrada ON adjunto (entrada_id) WHERE entrada_id IS NOT NULL;
ALTER TABLE adjunto
  DROP CONSTRAINT adjunto_texto_check,
  DROP CONSTRAINT adjunto_contenido_check,
  DROP CONSTRAINT adjunto_check2,
  ADD CONSTRAINT adjunto_texto_check CHECK (
    texto IS NULL
    OR (cifrado AND length(texto) BETWEEN 40 AND 60000)
    OR (NOT cifrado AND length(trim(texto)) BETWEEN 1 AND 10000)
  ),
  ADD CONSTRAINT adjunto_contenido_check CHECK (
    contenido IS NULL OR octet_length(contenido) BETWEEN 1 AND 20971520 + 29
  ),
  -- `tamano` es el del archivo original: el cifrado suma 29 bytes.
  ADD CONSTRAINT adjunto_tamano_check CHECK (
    tamano IS NULL
    OR (tamano BETWEEN 1 AND 20971520
        AND tamano = octet_length(contenido) - CASE WHEN cifrado THEN 29 ELSE 0 END)
  );

-- El plan inicial de la Etapa 4 pasa al plan terapéutico (cifrado) con `npm run db:cifrar-legado`;
-- la fila queda con su fecha de migración y sin el texto en claro. Para la API es de solo lectura.
ALTER TABLE plan_inicial_admision
  DROP CONSTRAINT plan_inicial_admision_contenido_check,
  ALTER COLUMN contenido DROP NOT NULL,
  ADD COLUMN migrado_en timestamptz,
  ADD CONSTRAINT plan_inicial_admision_contenido_check CHECK (
    (contenido IS NULL) = (migrado_en IS NOT NULL)
    AND (contenido IS NULL OR length(trim(contenido)) BETWEEN 3 AND 4000)
  );
REVOKE INSERT, UPDATE ON plan_inicial_admision FROM ciep_app;

-- Nada clínico se elimina (RN-18); las versiones tampoco se modifican.
REVOKE DELETE, TRUNCATE ON entrada_clinica, plan_terapeutico, adjunto FROM ciep_app;
REVOKE UPDATE, DELETE, TRUNCATE ON version_entrada, version_plan FROM ciep_app;

-- Down Migration
-- Bajar pierde las entradas y planes de la Etapa 6 (están cifrados: la base no puede reconstruirlos).
GRANT INSERT, UPDATE ON plan_inicial_admision TO ciep_app;
UPDATE plan_inicial_admision SET contenido = '[migrado al plan terapéutico]' WHERE contenido IS NULL;
ALTER TABLE plan_inicial_admision
  DROP CONSTRAINT plan_inicial_admision_contenido_check,
  DROP COLUMN migrado_en,
  ALTER COLUMN contenido SET NOT NULL,
  ADD CONSTRAINT plan_inicial_admision_contenido_check CHECK (length(trim(contenido)) BETWEEN 3 AND 4000);
ALTER TABLE adjunto
  DROP CONSTRAINT adjunto_tamano_check,
  DROP CONSTRAINT adjunto_contenido_check,
  DROP CONSTRAINT adjunto_texto_check,
  DROP CONSTRAINT adjunto_entrada_clinica,
  DROP COLUMN entrada_id,
  DROP COLUMN cifrado,
  ADD CONSTRAINT adjunto_texto_check CHECK (texto IS NULL OR length(trim(texto)) BETWEEN 1 AND 10000),
  ADD CONSTRAINT adjunto_contenido_check CHECK (contenido IS NULL OR octet_length(contenido) BETWEEN 1 AND 20971520),
  ADD CONSTRAINT adjunto_check2 CHECK (tamano IS NULL OR tamano = octet_length(contenido)) NOT VALID;
DROP TABLE version_plan, plan_terapeutico, version_entrada, entrada_clinica;
DROP FUNCTION impedir_cambio_version_clinica();
