-- Up Migration
-- Núcleo mínimo para RF-27. Jerarquías, organigrama y comunicación se implementan en la Etapa 8.
CREATE TABLE equipo (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nombre text NOT NULL CHECK(length(trim(nombre)) BETWEEN 2 AND 100),
 creado_en timestamptz NOT NULL DEFAULT now(), creado_por uuid NOT NULL REFERENCES usuario(id)
);
CREATE TABLE integrante_equipo (
 equipo_id uuid NOT NULL REFERENCES equipo(id), profesional_id uuid NOT NULL REFERENCES profesional(persona_id),
 PRIMARY KEY(equipo_id,profesional_id)
);
ALTER TABLE asignacion_paciente ADD COLUMN equipo_id uuid REFERENCES equipo(id);
REVOKE DELETE ON equipo, integrante_equipo FROM ciep_app;

-- Down Migration
ALTER TABLE asignacion_paciente DROP COLUMN equipo_id;
DROP TABLE integrante_equipo, equipo;
