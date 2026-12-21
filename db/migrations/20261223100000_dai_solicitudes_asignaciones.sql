-- Fase 2 · D2: solicitudes de acompañamiento, asignaciones por tramos y cronograma semanal
-- (RF-D20 a RF-D27, RF-D30; RN-D01, RN-D03, RN-D04, RN-D06, RN-D10, RN-D11, RN-D14, RN-D17; AD-D03).
-- Aditiva. Nada se borra: las solicitudes se cancelan, las asignaciones se cierran, los tramos
-- terminan y el cronograma cierra su vigencia (o se anula si nunca rigió).

-- Up Migration

CREATE TABLE solicitud_acompanamiento (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paciente_id         uuid NOT NULL REFERENCES paciente (persona_id),
  institucion_id      uuid NOT NULL REFERENCES institucion (id),
  origen              text NOT NULL CHECK (origen IN ('FAMILIA', 'INSTITUCION', 'CENTRO', 'OTRO')),
  recibida_el         date NOT NULL,
  -- La necesidad puede tener datos clínicos: cifrada en la aplicación (contexto solicitud_dai:<id>).
  necesidad_cifrada   bytea NOT NULL,
  especialidad_id     uuid REFERENCES especialidad (id),
  -- Franjas pedidas: [{diaSemana, desde, hasta}] en hora de Córdoba. Las valida la aplicación.
  franjas_pedidas     jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(franjas_pedidas) = 'array'),
  -- 1 = la más urgente, como la lista de espera del Centro (RF-25).
  prioridad           smallint NOT NULL DEFAULT 3 CHECK (prioridad BETWEEN 1 AND 5),
  estado              text NOT NULL DEFAULT 'ABIERTA' CHECK (estado IN ('ABIERTA', 'CUBIERTA', 'CANCELADA')),
  motivo_cancelacion  text CHECK (char_length(btrim(motivo_cancelacion)) BETWEEN 3 AND 300),
  cancelada_por       uuid REFERENCES usuario (id),
  cancelada_en        timestamptz,
  creada_por          uuid REFERENCES usuario (id),
  creada_en           timestamptz NOT NULL DEFAULT now(),
  actualizada_en      timestamptz NOT NULL DEFAULT now(),
  sede_id             uuid,
  CONSTRAINT solicitud_cancelacion CHECK (
    (estado = 'CANCELADA') = (cancelada_en IS NOT NULL)
    AND (cancelada_en IS NULL) = (motivo_cancelacion IS NULL))
);
CREATE INDEX solicitud_acompanamiento_abiertas ON solicitud_acompanamiento (prioridad, recibida_el)
  WHERE estado = 'ABIERTA';
CREATE INDEX solicitud_acompanamiento_paciente ON solicitud_acompanamiento (paciente_id);
COMMENT ON TABLE solicitud_acompanamiento IS 'RF-D20, RF-D26, RN-D17: pedido de acompañamiento. Se cancela con motivo; no se borra.';

CREATE TABLE asignacion_dai (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  solicitud_id    uuid NOT NULL REFERENCES solicitud_acompanamiento (id),
  paciente_id     uuid NOT NULL REFERENCES paciente (persona_id),
  institucion_id  uuid NOT NULL REFERENCES institucion (id),
  desde           date NOT NULL,
  hasta           date,
  -- SIN_COBERTURA: el último tramo terminó sin reemplazo (RN-D17, figura en "sin cubrir").
  estado          text NOT NULL DEFAULT 'ACTIVA' CHECK (estado IN ('ACTIVA', 'SIN_COBERTURA', 'CERRADA')),
  motivo_cierre   text CHECK (char_length(btrim(motivo_cierre)) BETWEEN 3 AND 300),
  cerrada_por     uuid REFERENCES usuario (id),
  cerrada_en      timestamptz,
  creada_por      uuid REFERENCES usuario (id),
  creada_en       timestamptz NOT NULL DEFAULT now(),
  sede_id         uuid,
  CONSTRAINT asignacion_orden CHECK (hasta IS NULL OR hasta >= desde),
  -- RN-D11: cerrar exige fecha y motivo.
  CONSTRAINT asignacion_cierre CHECK (
    (estado = 'CERRADA') = (hasta IS NOT NULL)
    AND (hasta IS NULL) = (motivo_cierre IS NULL)
    AND (hasta IS NULL) = (cerrada_en IS NULL))
);
CREATE INDEX asignacion_dai_paciente ON asignacion_dai (paciente_id);
CREATE INDEX asignacion_dai_institucion ON asignacion_dai (institucion_id);
COMMENT ON TABLE asignacion_dai IS 'RN-D04: paciente + institución + DAI (por tramos) durante un período. Un paciente puede tener varias.';

CREATE TABLE tramo_asignacion (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  asignacion_id   uuid NOT NULL REFERENCES asignacion_dai (id),
  profesional_id  uuid NOT NULL REFERENCES perfil_dai (profesional_id),
  -- Fechas de Córdoba, ambas incluidas. El DAI accede al paciente solo dentro del tramo (RN-D10, RN-D14).
  desde           date NOT NULL,
  hasta           date,
  motivo_inicio   text NOT NULL CHECK (char_length(btrim(motivo_inicio)) BETWEEN 3 AND 300),
  motivo_fin      text CHECK (char_length(btrim(motivo_fin)) BETWEEN 3 AND 300),
  -- RN-D03: si hubo advertencias, quedan sus códigos y la justificación.
  advertencias    text[] NOT NULL DEFAULT '{}',
  justificacion   text CHECK (char_length(btrim(justificacion)) BETWEEN 10 AND 500),
  creado_por      uuid REFERENCES usuario (id),
  creado_en       timestamptz NOT NULL DEFAULT now(),
  cerrado_por     uuid REFERENCES usuario (id),
  CONSTRAINT tramo_orden CHECK (hasta IS NULL OR hasta >= desde),
  CONSTRAINT tramo_fin CHECK ((hasta IS NULL) = (motivo_fin IS NULL)),
  CONSTRAINT tramo_justificado CHECK (cardinality(advertencias) = 0 OR justificacion IS NOT NULL),
  -- AD-D03: los tramos de una asignación no se superponen.
  CONSTRAINT tramo_sin_superposicion EXCLUDE USING gist (
    asignacion_id WITH =, daterange(desde, hasta, '[]') WITH &&)
);
CREATE INDEX tramo_asignacion_profesional ON tramo_asignacion (profesional_id, desde);
COMMENT ON TABLE tramo_asignacion IS 'AD-D03, RN-D10: cada DAI de una asignación con su período. Al reemplazar se cierra el tramo y se abre otro.';

CREATE TABLE cronograma_asignacion (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  asignacion_id   uuid NOT NULL REFERENCES asignacion_dai (id),
  dia_semana      smallint NOT NULL CHECK (dia_semana BETWEEN 1 AND 7),
  minuto_desde    smallint NOT NULL CHECK (minuto_desde BETWEEN 0 AND 1439),
  minuto_hasta    smallint NOT NULL CHECK (minuto_hasta BETWEEN 1 AND 1440),
  vigente_desde   date NOT NULL,
  vigente_hasta   date,
  -- Una franja que nunca llegó a regir se anula (no se borra).
  anulada_en      timestamptz,
  -- RN-D03: un cambio de cronograma con advertencias guarda los códigos y la justificación.
  advertencias    text[] NOT NULL DEFAULT '{}',
  justificacion   text CHECK (char_length(btrim(justificacion)) BETWEEN 10 AND 500),
  creado_por      uuid REFERENCES usuario (id),
  creado_en       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cronograma_justificado CHECK (cardinality(advertencias) = 0 OR justificacion IS NOT NULL),
  CONSTRAINT cronograma_orden CHECK (minuto_hasta > minuto_desde),
  CONSTRAINT cronograma_vigencia CHECK (vigente_hasta IS NULL OR vigente_hasta >= vigente_desde),
  -- RF-D30: dentro de una asignación, las franjas vigentes de un mismo día no se superponen.
  CONSTRAINT cronograma_sin_superposicion EXCLUDE USING gist (
    asignacion_id WITH =,
    dia_semana WITH =,
    int4range(minuto_desde, minuto_hasta) WITH &&,
    daterange(vigente_desde, vigente_hasta, '[]') WITH &&) WHERE (anulada_en IS NULL)
);
CREATE INDEX cronograma_asignacion_asignacion ON cronograma_asignacion (asignacion_id);
COMMENT ON TABLE cronograma_asignacion IS 'RF-D30: franjas semanales de la asignación (no del tramo: al reemplazar pasan al nuevo DAI). Un cambio cierra la vigencia y crea filas nuevas.';

-- RN-D11, RN-D18: la aplicación no borra.
REVOKE DELETE, TRUNCATE ON solicitud_acompanamiento, asignacion_dai, tramo_asignacion,
  cronograma_asignacion FROM ciep_app;

-- Un tramo cerrado no se reabre ni cambia de DAI; sus fechas de inicio no se mueven (RN-D10).
CREATE FUNCTION tramo_asignacion_inmutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.asignacion_id <> OLD.asignacion_id OR NEW.profesional_id <> OLD.profesional_id
     OR NEW.desde <> OLD.desde OR NEW.motivo_inicio <> OLD.motivo_inicio
     OR NEW.advertencias <> OLD.advertencias
     OR NEW.justificacion IS DISTINCT FROM OLD.justificacion THEN
    RAISE EXCEPTION 'Un tramo no cambia de asignación, DAI, inicio ni justificación'
      USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.hasta IS NOT NULL THEN
    RAISE EXCEPTION 'Un tramo cerrado no se modifica' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER tramo_asignacion_inmutable BEFORE UPDATE ON tramo_asignacion
FOR EACH ROW EXECUTE FUNCTION tramo_asignacion_inmutable();

-- Down Migration

DROP TRIGGER tramo_asignacion_inmutable ON tramo_asignacion;
DROP FUNCTION tramo_asignacion_inmutable();
DROP TABLE cronograma_asignacion;
DROP TABLE tramo_asignacion;
DROP TABLE asignacion_dai;
DROP TABLE solicitud_acompanamiento;
