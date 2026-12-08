-- Up Migration
CREATE TABLE admision (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 paciente_id uuid NOT NULL REFERENCES paciente(persona_id),
 estado text NOT NULL CHECK (estado IN ('CONSULTA_INICIAL','EVALUACION','LISTA_ESPERA','INGRESO','ALTA','BAJA','DERIVACION')),
 prioridad integer NOT NULL DEFAULT 3 CHECK (prioridad BETWEEN 1 AND 5),
 espera_desde timestamptz,
 creada_en timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX admision_abierta ON admision(paciente_id) WHERE estado NOT IN ('ALTA','BAJA','DERIVACION');
CREATE TABLE cambio_estado_admision (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), admision_id uuid NOT NULL REFERENCES admision(id),
 estado text NOT NULL, fecha timestamptz NOT NULL DEFAULT now(),
 responsable_id uuid NOT NULL REFERENCES usuario(id), motivo text NOT NULL CHECK (length(trim(motivo)) >= 3)
);
CREATE TABLE asignacion_paciente (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), paciente_id uuid NOT NULL REFERENCES paciente(persona_id),
 profesional_id uuid NOT NULL REFERENCES profesional(persona_id),
 desde timestamptz NOT NULL DEFAULT now(), hasta timestamptz,
 responsable_id uuid NOT NULL REFERENCES usuario(id), CHECK (hasta IS NULL OR hasta >= desde)
);
CREATE UNIQUE INDEX asignacion_activa ON asignacion_paciente(paciente_id,profesional_id) WHERE hasta IS NULL;
CREATE INDEX asignacion_por_profesional ON asignacion_paciente(profesional_id,paciente_id) WHERE hasta IS NULL;
CREATE TABLE consentimiento (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), paciente_id uuid NOT NULL REFERENCES paciente(persona_id),
 firmante_id uuid NOT NULL REFERENCES persona(id), tipo text NOT NULL,
 desde date NOT NULL, hasta date, revocado_en timestamptz, motivo_revocacion text,
 registrado_por uuid NOT NULL REFERENCES usuario(id), registrado_en timestamptz NOT NULL DEFAULT now(),
 nombre_adjunto text NOT NULL, mime text NOT NULL CHECK(mime IN ('application/pdf','image/png','image/jpeg')),
 contenido bytea NOT NULL CHECK(octet_length(contenido) BETWEEN 1 AND 5242880), CHECK(hasta IS NULL OR hasta >= desde)
);
CREATE TABLE plan_inicial_admision (
 admision_id uuid PRIMARY KEY REFERENCES admision(id), contenido text NOT NULL CHECK(length(trim(contenido)) BETWEEN 3 AND 4000),
 registrado_por uuid NOT NULL REFERENCES usuario(id), registrado_en timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION impedir_cambio_admision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'El historial de admisiones es de solo agregado'; END;
$$;
CREATE TRIGGER cambio_admision_inmutable BEFORE UPDATE OR DELETE ON cambio_estado_admision FOR EACH ROW EXECUTE FUNCTION impedir_cambio_admision();
REVOKE UPDATE, DELETE ON cambio_estado_admision FROM ciep_app;
REVOKE DELETE ON admision, asignacion_paciente, consentimiento, plan_inicial_admision FROM ciep_app;

-- Down Migration
DROP TABLE plan_inicial_admision, consentimiento, asignacion_paciente, cambio_estado_admision, admision;
DROP FUNCTION impedir_cambio_admision();
