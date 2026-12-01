-- Up Migration
-- Etapa 3 · Personas, profesionales, pacientes, vínculos (A2) y coberturas (A5)
-- (RF-10 a RF-13, RF-15, RF-20 a RF-22, RF-28, RF-29). Todo es dato personal o administrativo, no clínico.

-- Base común de pacientes, profesionales y responsables. El documento no es único (RF-28: se advierte, no se bloquea).
CREATE TABLE persona (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre            text NOT NULL CHECK (char_length(btrim(nombre)) BETWEEN 1 AND 100),
  apellido          text NOT NULL CHECK (char_length(btrim(apellido)) BETWEEN 1 AND 100),
  documento_tipo    text CHECK (documento_tipo IN ('DNI', 'LC', 'LE', 'CI', 'PASAPORTE', 'OTRO')),
  documento_numero  text CHECK (char_length(documento_numero) BETWEEN 3 AND 20),
  fecha_nacimiento  date CHECK (fecha_nacimiento >= DATE '1900-01-01'),
  email             citext CHECK (char_length(email) <= 254),
  telefono          text CHECK (char_length(telefono) <= 40),
  domicilio         text CHECK (char_length(domicilio) <= 200),
  creado_en         timestamptz NOT NULL DEFAULT now(),
  actualizado_en    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT persona_documento_completo CHECK ((documento_tipo IS NULL) = (documento_numero IS NULL))
);
CREATE INDEX persona_documento_idx ON persona (documento_tipo, documento_numero) WHERE documento_numero IS NOT NULL;
CREATE INDEX persona_apellido_idx ON persona (lower(apellido), lower(nombre));

CREATE TABLE especialidad (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre     citext NOT NULL UNIQUE CHECK (char_length(btrim(nombre)) BETWEEN 2 AND 80),
  activo     boolean NOT NULL DEFAULT true,
  creado_en  timestamptz NOT NULL DEFAULT now()
);

-- RF-10. Un profesional que trabaja en Centro y en DAI es una sola ficha (tipo AMBOS).
-- RF-15: la modalidad de pago (Fase 4) se agrega como tabla propia que referencia profesional(persona_id).
CREATE TABLE profesional (
  persona_id      uuid PRIMARY KEY REFERENCES persona (id),
  usuario_id      uuid UNIQUE REFERENCES usuario (id),
  matricula       text CHECK (char_length(matricula) <= 40),
  tipo            text NOT NULL CHECK (tipo IN ('CENTRO', 'DAI', 'AMBOS')),
  estado          text NOT NULL DEFAULT 'ACTIVO' CHECK (estado IN ('ACTIVO', 'INACTIVO')),
  inactivado_en   timestamptz,
  sede_id         uuid,
  creado_en       timestamptz NOT NULL DEFAULT now(),
  actualizado_en  timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN profesional.usuario_id IS 'Usuario que se vincula a la ficha. Habilita el alcance "propio" (agenda, caseload, datos de contacto).';
COMMENT ON COLUMN profesional.sede_id IS 'AD-10: reservado, sin lógica activa.';

CREATE TABLE profesional_especialidad (
  profesional_id  uuid NOT NULL REFERENCES profesional (persona_id),
  especialidad_id uuid NOT NULL REFERENCES especialidad (id),
  PRIMARY KEY (profesional_id, especialidad_id)
);
CREATE INDEX profesional_especialidad_esp_idx ON profesional_especialidad (especialidad_id);

-- RF-11: franjas semanales (1 = lunes ... 7 = domingo) en minutos desde las 00:00 (hora de Córdoba).
-- Dos franjas del mismo profesional el mismo día no pueden superponerse.
CREATE TABLE disponibilidad (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profesional_id  uuid NOT NULL REFERENCES profesional (persona_id),
  dia_semana      smallint NOT NULL CHECK (dia_semana BETWEEN 1 AND 7),
  minuto_desde    smallint NOT NULL CHECK (minuto_desde BETWEEN 0 AND 1439),
  minuto_hasta    smallint NOT NULL CHECK (minuto_hasta BETWEEN 1 AND 1440),
  CONSTRAINT disponibilidad_orden CHECK (minuto_hasta > minuto_desde),
  CONSTRAINT disponibilidad_sin_superposicion EXCLUDE USING gist (
    profesional_id WITH =,
    dia_semana WITH =,
    (int4range(minuto_desde::int, minuto_hasta::int)) WITH &&
  )
);

-- RF-12: licencias, vacaciones y excepciones que bloquean la agenda (Etapa 5). Se anulan, no se borran.
CREATE TABLE licencia (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profesional_id  uuid NOT NULL REFERENCES profesional (persona_id),
  tipo            text NOT NULL CHECK (tipo IN ('LICENCIA', 'VACACIONES', 'EXCEPCION')),
  desde           date NOT NULL,
  hasta           date NOT NULL,
  motivo          text CHECK (char_length(motivo) <= 300),
  creada_por      uuid REFERENCES usuario (id),
  creada_en       timestamptz NOT NULL DEFAULT now(),
  anulada_en      timestamptz,
  anulada_por     uuid REFERENCES usuario (id),
  CONSTRAINT licencia_orden CHECK (hasta >= desde)
);
CREATE INDEX licencia_profesional_idx ON licencia (profesional_id, desde, hasta) WHERE anulada_en IS NULL;

-- RF-20, RF-22, RF-29. El paciente se archiva (baja lógica), nunca se elimina (RN-18).
-- El estado de admisión (RF-23) lo agrega la Etapa 4 sobre `admision`.
CREATE TABLE paciente (
  persona_id            uuid PRIMARY KEY REFERENCES persona (id),
  institucion_educativa text CHECK (char_length(institucion_educativa) <= 150),
  observaciones         text CHECK (char_length(observaciones) <= 1000),
  sede_id               uuid,
  archivado_en          timestamptz,
  archivado_por         uuid REFERENCES usuario (id),
  motivo_archivo        text CHECK (char_length(motivo_archivo) <= 300),
  creado_en             timestamptz NOT NULL DEFAULT now(),
  actualizado_en        timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN paciente.institucion_educativa IS 'RF-22: texto libre. La Fase 2 (DAI) lo reemplaza por una institución del catálogo sin romper este campo.';
COMMENT ON COLUMN paciente.observaciones IS 'Observaciones ADMINISTRATIVAS. Lo clínico vive en el historial (Etapa 6), nunca acá.';

-- A5: catálogo mínimo de financiadores. "Particular" es parte del sistema.
CREATE TABLE financiador (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre      citext NOT NULL UNIQUE CHECK (char_length(btrim(nombre)) BETWEEN 2 AND 100),
  tipo        text NOT NULL CHECK (tipo IN ('OBRA_SOCIAL', 'PREPAGA', 'PROGRAMA_ESTATAL', 'PARTICULAR')),
  cuit        text CHECK (cuit ~ '^[0-9]{11}$'),
  activo      boolean NOT NULL DEFAULT true,
  es_sistema  boolean NOT NULL DEFAULT false,
  creado_en   timestamptz NOT NULL DEFAULT now()
);
INSERT INTO financiador (nombre, tipo, es_sistema) VALUES ('Particular', 'PARTICULAR', true);

-- A5: cobertura con vigencia. Una sola vigente por paciente y financiador (no se superponen).
CREATE TABLE cobertura_paciente (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paciente_id      uuid NOT NULL REFERENCES paciente (persona_id),
  financiador_id   uuid NOT NULL REFERENCES financiador (id),
  plan             text CHECK (char_length(plan) <= 100),
  numero_afiliado  text CHECK (char_length(numero_afiliado) <= 40),
  vigente_desde    date NOT NULL,
  vigente_hasta    date,
  creada_en        timestamptz NOT NULL DEFAULT now(),
  actualizada_en   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cobertura_orden CHECK (vigente_hasta IS NULL OR vigente_hasta >= vigente_desde),
  CONSTRAINT cobertura_sin_superposicion EXCLUDE USING gist (
    paciente_id WITH =,
    financiador_id WITH =,
    (daterange(vigente_desde, vigente_hasta, '[]')) WITH &&
  )
);
CREATE INDEX cobertura_paciente_idx ON cobertura_paciente (paciente_id);

-- A2: un único vínculo persona–paciente, con marcas y vigencia. Lo usan las Fases 1, 3 y 4.
CREATE TABLE vinculo_paciente (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paciente_id           uuid NOT NULL REFERENCES paciente (persona_id),
  persona_id            uuid NOT NULL REFERENCES persona (id),
  tipo_vinculo          text NOT NULL CHECK (char_length(tipo_vinculo) BETWEEN 2 AND 40),
  es_responsable_legal  boolean NOT NULL DEFAULT false,
  es_responsable_pago   boolean NOT NULL DEFAULT false,
  accede_portal         boolean NOT NULL DEFAULT false,
  recibe_avisos         boolean NOT NULL DEFAULT false,
  desde                 date NOT NULL,
  hasta                 date,
  creado_en             timestamptz NOT NULL DEFAULT now(),
  actualizado_en        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT vinculo_orden CHECK (hasta IS NULL OR hasta >= desde),
  CONSTRAINT vinculo_no_consigo_mismo CHECK (persona_id <> paciente_id),
  CONSTRAINT vinculo_sin_superposicion EXCLUDE USING gist (
    paciente_id WITH =,
    persona_id WITH =,
    (daterange(desde, hasta, '[]')) WITH &&
  )
);
CREATE INDEX vinculo_paciente_paciente_idx ON vinculo_paciente (paciente_id);
CREATE INDEX vinculo_paciente_persona_idx ON vinculo_paciente (persona_id);

-- Down Migration
DROP TABLE IF EXISTS vinculo_paciente;
DROP TABLE IF EXISTS cobertura_paciente;
DROP TABLE IF EXISTS financiador;
DROP TABLE IF EXISTS paciente;
DROP TABLE IF EXISTS licencia;
DROP TABLE IF EXISTS disponibilidad;
DROP TABLE IF EXISTS profesional_especialidad;
DROP TABLE IF EXISTS profesional;
DROP TABLE IF EXISTS especialidad;
DROP TABLE IF EXISTS persona;
