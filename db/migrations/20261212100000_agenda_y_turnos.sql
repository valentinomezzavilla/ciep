-- Up Migration
-- Etapa 5 · Agenda y turnos (RF-40 a RF-49, RN-01 a RN-06, RN-09, A6, A7, A8) y primer tramo del
-- módulo "Configuración" (D-046). Todo es dato administrativo: lo clínico (evolutivas) llega en la Etapa 6.

-- D-046 (3): una sede con consultorios y lugares externos para talleres. `sede_id` reservado (AD-10).
CREATE TABLE lugar (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre      citext NOT NULL UNIQUE CHECK (char_length(btrim(nombre)) BETWEEN 2 AND 80),
  tipo        text NOT NULL CHECK (tipo IN ('SEDE', 'EXTERNO')),
  direccion   text CHECK (char_length(direccion) <= 200),
  activo      boolean NOT NULL DEFAULT true,
  sede_id     uuid,
  creado_en   timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN lugar.sede_id IS 'AD-10: reservado, sin lógica activa.';

-- RF-45: consultorios y salas. Se desactivan, no se borran.
CREATE TABLE consultorio (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lugar_id        uuid NOT NULL REFERENCES lugar (id),
  nombre          text NOT NULL CHECK (char_length(btrim(nombre)) BETWEEN 1 AND 80),
  tipo            text NOT NULL DEFAULT 'CONSULTORIO' CHECK (tipo IN ('CONSULTORIO', 'SALA')),
  capacidad       smallint NOT NULL DEFAULT 1 CHECK (capacidad BETWEEN 1 AND 100),
  observaciones   text CHECK (char_length(observaciones) <= 300),
  estado          text NOT NULL DEFAULT 'ACTIVO' CHECK (estado IN ('ACTIVO', 'INACTIVO')),
  sede_id         uuid,
  creado_en       timestamptz NOT NULL DEFAULT now(),
  actualizado_en  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX consultorio_nombre_por_lugar ON consultorio (lugar_id, lower(nombre));
COMMENT ON COLUMN consultorio.sede_id IS 'AD-10: reservado, sin lógica activa.';

-- P4 / D-046 (1): tipos de turno configurables. A7: la evaluación de admisión es un tipo de turno.
CREATE TABLE tipo_turno (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo            text NOT NULL UNIQUE CHECK (codigo ~ '^[A-Z][A-Z0-9_]{1,39}$'),
  nombre            citext NOT NULL UNIQUE CHECK (char_length(btrim(nombre)) BETWEEN 2 AND 80),
  grupal            boolean NOT NULL DEFAULT false,
  es_evaluacion     boolean NOT NULL DEFAULT false,
  duracion_minutos  smallint NOT NULL CHECK (duracion_minutos BETWEEN 10 AND 480),
  cupo_maximo       smallint CHECK (cupo_maximo BETWEEN 2 AND 100),
  activo            boolean NOT NULL DEFAULT true,
  es_sistema        boolean NOT NULL DEFAULT false,
  creado_en         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tipo_turno_evaluacion_individual CHECK (NOT (grupal AND es_evaluacion)),
  CONSTRAINT tipo_turno_cupo_solo_grupal CHECK (grupal = (cupo_maximo IS NOT NULL))
);
-- Duraciones y cupo provisorios hasta la respuesta de CIEP (D-011); se cambian desde Configuración.
INSERT INTO tipo_turno (codigo, nombre, grupal, es_evaluacion, duracion_minutos, cupo_maximo, es_sistema) VALUES
  ('SESION_INDIVIDUAL', 'Sesión individual', false, false, 45, NULL, true),
  ('TALLER', 'Taller grupal', true, false, 90, 12, true),
  ('EVALUACION_ADMISION', 'Evaluación de admisión', false, true, 60, NULL, true);

-- RF-41, RN-06: una serie agrupa las ocurrencias de un turno recurrente.
CREATE TABLE serie_turnos (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  frecuencia_semanas  smallint NOT NULL CHECK (frecuencia_semanas BETWEEN 1 AND 4),
  fecha_fin           date NOT NULL,
  creada_por          uuid NOT NULL REFERENCES usuario (id),
  creada_en           timestamptz NOT NULL DEFAULT now()
);

-- RF-40 a RF-48. Estados del turno (sección 12.2): programado → en espera → en atención → finalizado;
-- ausente; cancelado y reprogramado liberan el horario. Un turno nunca se borra (RN-05).
CREATE TABLE turno (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo_turno_id           uuid NOT NULL REFERENCES tipo_turno (id),
  profesional_id          uuid NOT NULL REFERENCES profesional (persona_id),
  especialidad_id         uuid REFERENCES especialidad (id),
  modalidad               text NOT NULL CHECK (modalidad IN ('PRESENCIAL', 'VIRTUAL')),
  consultorio_id          uuid REFERENCES consultorio (id),
  enlace                  text CHECK (char_length(enlace) <= 500 AND enlace ~ '^https://'),
  inicio                  timestamptz NOT NULL,
  fin                     timestamptz NOT NULL,
  estado                  text NOT NULL DEFAULT 'PROGRAMADO' CHECK (estado IN
                            ('PROGRAMADO', 'EN_ESPERA', 'EN_ATENCION', 'FINALIZADO', 'AUSENTE', 'CANCELADO', 'REPROGRAMADO')),
  serie_id                uuid REFERENCES serie_turnos (id),
  admision_id             uuid REFERENCES admision (id),
  observaciones           text CHECK (char_length(observaciones) <= 300),
  -- RN-05: cancelación y reprogramación con motivo; el turno nuevo apunta al original.
  reprogramado_desde      uuid UNIQUE REFERENCES turno (id),
  motivo_cambio           text CHECK (char_length(btrim(motivo_cambio)) BETWEEN 3 AND 500),
  origen_cancelacion      text CHECK (origen_cancelacion IN ('CENTRO', 'PACIENTE')),
  cambio_por              uuid REFERENCES usuario (id),
  cambio_en               timestamptz,
  -- RF-48 y A6: momentos de la atención y profesional que efectivamente atendió.
  iniciado_en             timestamptz,
  finalizado_en           timestamptz,
  profesional_atendio_id  uuid REFERENCES profesional (persona_id),
  sede_id                 uuid,
  creado_por              uuid NOT NULL REFERENCES usuario (id),
  creado_en               timestamptz NOT NULL DEFAULT now(),
  actualizado_en          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT turno_orden CHECK (fin > inicio AND fin - inicio <= interval '12 hours'),
  CONSTRAINT turno_consultorio_presencial CHECK ((modalidad = 'PRESENCIAL') = (consultorio_id IS NOT NULL)),
  CONSTRAINT turno_motivo CHECK (estado NOT IN ('CANCELADO', 'REPROGRAMADO') OR motivo_cambio IS NOT NULL),
  CONSTRAINT turno_origen CHECK ((estado = 'CANCELADO') = (origen_cancelacion IS NOT NULL)),
  -- RN-01: un profesional no tiene dos turnos superpuestos.
  CONSTRAINT turno_profesional_sin_superposicion EXCLUDE USING gist (
    profesional_id WITH =, tstzrange(inicio, fin) WITH &&
  ) WHERE (estado NOT IN ('CANCELADO', 'REPROGRAMADO')),
  -- RN-02: un consultorio no aloja dos turnos superpuestos (un turno grupal es un único turno).
  CONSTRAINT turno_consultorio_sin_superposicion EXCLUDE USING gist (
    consultorio_id WITH =, tstzrange(inicio, fin) WITH &&
  ) WHERE (consultorio_id IS NOT NULL AND estado NOT IN ('CANCELADO', 'REPROGRAMADO'))
);
CREATE INDEX turno_inicio_idx ON turno (inicio);
CREATE INDEX turno_serie_idx ON turno (serie_id, inicio) WHERE serie_id IS NOT NULL;
CREATE INDEX turno_admision_idx ON turno (admision_id) WHERE admision_id IS NOT NULL;
COMMENT ON COLUMN turno.sede_id IS 'AD-10: reservado, sin lógica activa.';
COMMENT ON COLUMN turno.enlace IS 'RF-46 / D-046: enlace de la videollamada (Google Meet). Sin nombres de pacientes.';

-- A8: participantes del turno (uno en los individuales). Asistencia (RN-09) y cobertura (A6) por paciente.
-- `rango` y `vigente` copian el turno (trigger) para que la base garantice RN-03.
CREATE TABLE turno_participante (
  turno_id                     uuid NOT NULL REFERENCES turno (id),
  paciente_id                  uuid NOT NULL REFERENCES paciente (persona_id),
  estado                       text NOT NULL DEFAULT 'ACTIVO' CHECK (estado IN ('ACTIVO', 'QUITADO')),
  motivo_quitado               text CHECK (char_length(btrim(motivo_quitado)) BETWEEN 3 AND 500),
  rango                        tstzrange NOT NULL,
  vigente                      boolean NOT NULL,
  llegada_en                   timestamptz,
  asistencia                   text CHECK (asistencia IN ('PRESENTE', 'AUSENTE_CON_AVISO', 'AUSENTE_SIN_AVISO', 'CANCELADO_CENTRO')),
  asistencia_por               uuid REFERENCES usuario (id),
  asistencia_en                timestamptz,
  -- A6 / D-046 (10): cobertura elegida y copia completa al registrar la asistencia.
  cobertura_paciente_id        uuid REFERENCES cobertura_paciente (id),
  cobertura_financiador_id     uuid REFERENCES financiador (id),
  cobertura_financiador_nombre text,
  cobertura_plan               text,
  cobertura_numero_afiliado    text,
  cobertura_registrada_en      timestamptz,
  agregado_por                 uuid NOT NULL REFERENCES usuario (id),
  agregado_en                  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (turno_id, paciente_id),
  CONSTRAINT participante_motivo CHECK ((estado = 'QUITADO') = (motivo_quitado IS NOT NULL)),
  -- RN-03: un paciente no tiene dos turnos superpuestos.
  CONSTRAINT participante_sin_superposicion EXCLUDE USING gist (
    paciente_id WITH =, rango WITH &&
  ) WHERE (vigente)
);
CREATE INDEX turno_participante_paciente_idx ON turno_participante (paciente_id, rango);

CREATE FUNCTION turno_participante_sincronizar() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE t record;
BEGIN
  SELECT inicio, fin, estado INTO t FROM turno WHERE id = NEW.turno_id;
  NEW.rango := tstzrange(t.inicio, t.fin);
  NEW.vigente := t.estado NOT IN ('CANCELADO', 'REPROGRAMADO') AND NEW.estado = 'ACTIVO';
  RETURN NEW;
END $$;
CREATE TRIGGER turno_participante_sincronizar BEFORE INSERT OR UPDATE ON turno_participante
  FOR EACH ROW EXECUTE FUNCTION turno_participante_sincronizar();

CREATE FUNCTION turno_propagar_a_participantes() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.inicio IS DISTINCT FROM OLD.inicio OR NEW.fin IS DISTINCT FROM OLD.fin
     OR NEW.estado IS DISTINCT FROM OLD.estado THEN
    UPDATE turno_participante SET estado = estado WHERE turno_id = NEW.id;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER turno_propagar_a_participantes AFTER UPDATE ON turno
  FOR EACH ROW EXECUTE FUNCTION turno_propagar_a_participantes();

-- Nada de la agenda se borra (RN-05): se cancela, reprograma o desactiva.
REVOKE DELETE, TRUNCATE ON lugar, consultorio, tipo_turno, serie_turnos, turno, turno_participante FROM ciep_app;

-- D-046 (1): parámetros de agenda editables desde Configuración. Valores provisorios (D-011, P3).
INSERT INTO configuracion (clave, valor, descripcion) VALUES
  ('agenda_horario_centro',
   '[{"dia":1,"desde":"08:00","hasta":"20:00"},{"dia":2,"desde":"08:00","hasta":"20:00"},{"dia":3,"desde":"08:00","hasta":"20:00"},{"dia":4,"desde":"08:00","hasta":"20:00"},{"dia":5,"desde":"08:00","hasta":"20:00"},{"dia":6,"desde":"09:00","hasta":"13:00"}]'::jsonb,
   'Horario de atención de la sede por día de la semana (RN-04). Valor provisorio hasta la respuesta de CIEP (P3).'),
  ('agenda_intervalo_minutos', '15'::jsonb,
   'Cada cuántos minutos se ofrecen horarios libres al agendar.');

-- Recurso nuevo "configuracion" (D-046): el Administrador la edita, Dirección la consulta.
INSERT INTO permiso (recurso, accion) VALUES ('configuracion', 'ver'), ('configuracion', 'editar');
INSERT INTO rol_permiso (rol_id, permiso_id, alcance)
SELECT r.id, p.id, 'todos' FROM rol r JOIN permiso p ON p.recurso = 'configuracion'
WHERE r.codigo = 'ADMINISTRADOR';
INSERT INTO rol_permiso (rol_id, permiso_id, alcance)
SELECT r.id, p.id, 'todos' FROM rol r JOIN permiso p ON p.recurso = 'configuracion' AND p.accion = 'ver'
WHERE r.codigo = 'DIRECCION';

-- Down Migration
DELETE FROM rol_permiso WHERE permiso_id IN (SELECT id FROM permiso WHERE recurso = 'configuracion');
DELETE FROM permiso WHERE recurso = 'configuracion';
DELETE FROM configuracion WHERE clave IN ('agenda_horario_centro', 'agenda_intervalo_minutos');
DROP TRIGGER IF EXISTS turno_propagar_a_participantes ON turno;
DROP FUNCTION IF EXISTS turno_propagar_a_participantes();
DROP TABLE IF EXISTS turno_participante;
DROP FUNCTION IF EXISTS turno_participante_sincronizar();
DROP TABLE IF EXISTS turno;
DROP TABLE IF EXISTS serie_turnos;
DROP TABLE IF EXISTS tipo_turno;
DROP TABLE IF EXISTS consultorio;
DROP TABLE IF EXISTS lugar;
