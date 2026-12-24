-- Fase 2 · D3: ocupación compartida con la agenda del Centro, acompañamientos generados desde el
-- cronograma, registro de la jornada, suplencias, novedades y correcciones
-- (RF-D31 a RF-D37; RN-D02, RN-D07, RN-D08, RN-D09; AD-D04, AD-D09). Aditiva.
-- Único cambio de comportamiento en la Fase 1 (plan §3.6): a un profesional que trabaja en ambos portales
-- no se le puede dar un turno encima de un acompañamiento.

-- Up Migration

-- AD-D09 · RN-D02 · RF-D37: un solo registro del tiempo del profesional. Lo mantienen triggers desde
-- `turno` y desde `acompanamiento`; la aplicación solo lo lee. No guarda datos de nadie.
CREATE TABLE ocupacion_profesional (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profesional_id  uuid NOT NULL REFERENCES profesional (persona_id),
  rango           tstzrange NOT NULL,
  origen          text NOT NULL CHECK (origen IN ('TURNO', 'ACOMPANAMIENTO')),
  origen_id       uuid NOT NULL,
  CONSTRAINT ocupacion_origen_unico UNIQUE (origen, origen_id),
  CONSTRAINT ocupacion_sin_superposicion EXCLUDE USING gist (
    profesional_id WITH =, rango WITH &&)
);
COMMENT ON TABLE ocupacion_profesional IS 'AD-D09, RN-D02: tiempo ocupado del profesional (turnos y acompañamientos). Derivada: la mantienen triggers.';

-- Los turnos que ocupan el horario son los de ESTADOS_QUE_OCUPAN de la agenda (Etapa 5).
INSERT INTO ocupacion_profesional (profesional_id, rango, origen, origen_id)
SELECT profesional_id, tstzrange(inicio, fin), 'TURNO', id
FROM turno
WHERE estado IN ('PROGRAMADO', 'EN_ESPERA', 'EN_ATENCION', 'FINALIZADO', 'AUSENTE');

CREATE FUNCTION ocupacion_desde_turno() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.estado IN ('PROGRAMADO', 'EN_ESPERA', 'EN_ATENCION', 'FINALIZADO', 'AUSENTE') THEN
    INSERT INTO ocupacion_profesional (profesional_id, rango, origen, origen_id)
    VALUES (NEW.profesional_id, tstzrange(NEW.inicio, NEW.fin), 'TURNO', NEW.id)
    ON CONFLICT (origen, origen_id) DO UPDATE
      SET profesional_id = EXCLUDED.profesional_id, rango = EXCLUDED.rango;
  ELSE
    DELETE FROM ocupacion_profesional WHERE origen = 'TURNO' AND origen_id = NEW.id;
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER turno_ocupacion AFTER INSERT OR UPDATE OF profesional_id, inicio, fin, estado ON turno
FOR EACH ROW EXECUTE FUNCTION ocupacion_desde_turno();

-- AD-D04 · RN-D07 · RN-D08: cada jornada generada desde el cronograma. Lo planificado (PROGRAMADO) se
-- distingue de lo realizado (REGISTRADO con su resultado). Nada se borra: se cancela con motivo.
CREATE TABLE acompanamiento (
  id                            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  asignacion_id                 uuid NOT NULL REFERENCES asignacion_dai (id),
  tramo_id                      uuid NOT NULL REFERENCES tramo_asignacion (id),
  cronograma_id                 uuid NOT NULL REFERENCES cronograma_asignacion (id),
  -- Titular: el DAI del tramo.
  profesional_id                uuid NOT NULL REFERENCES perfil_dai (profesional_id),
  fecha                         date NOT NULL,
  inicio                        timestamptz NOT NULL,
  fin                           timestamptz NOT NULL,
  estado                        text NOT NULL DEFAULT 'PROGRAMADO'
                                  CHECK (estado IN ('PROGRAMADO', 'REGISTRADO', 'CANCELADO')),
  -- La generación no falla (plan §4.3): si el titular no puede, la jornada nace sin cobertura y sin ocupar.
  sin_cobertura_motivo          text CHECK (sin_cobertura_motivo IN
                                  ('LICENCIA', 'CONFLICTO_TURNO', 'CONFLICTO_ACOMPANAMIENTO')),
  -- RF-D35: suplente puntual de esta jornada.
  suplente_id                   uuid REFERENCES perfil_dai (profesional_id),
  suplente_por                  uuid REFERENCES usuario (id),
  suplente_en                   timestamptz,
  resultado                     text CHECK (resultado IN ('REALIZADO', 'PACIENTE_AUSENTE',
                                  'SUSPENDIDO_INSTITUCION', 'DAI_AUSENTE_CON_AVISO', 'DAI_AUSENTE_SIN_AVISO')),
  -- El motivo puede tener datos de salud: cifrado en la aplicación (contexto acompanamiento:<id>).
  motivo_resultado_cifrado      bytea,
  -- RF-D34 (P9): llegada y salida, opcionales.
  llegada_en                    timestamptz,
  salida_en                     timestamptz,
  -- NULL con registro_automatico: lo registró la tarea diaria (jornada sin cubrir, plan §4.3).
  registrado_por                uuid REFERENCES usuario (id),
  registrado_en                 timestamptz,
  registro_automatico           boolean NOT NULL DEFAULT false,
  -- Reservado para el registro sin conexión (D4, RNF-D02).
  sin_conexion                  boolean NOT NULL DEFAULT false,
  hora_dispositivo              timestamptz,
  -- P12 · A6: para liquidar en la Fase 4 sin migraciones destructivas.
  tipo_prestacion               text CHECK (char_length(tipo_prestacion) <= 100),
  cobertura_paciente_id         uuid REFERENCES cobertura_paciente (id),
  cobertura_financiador_id      uuid REFERENCES financiador (id),
  cobertura_financiador_nombre  text,
  cobertura_plan                text,
  cobertura_numero_afiliado     text,
  cobertura_registrada_en       timestamptz,
  motivo_cancelacion            text CHECK (char_length(btrim(motivo_cancelacion)) BETWEEN 3 AND 300),
  cancelado_por                 uuid REFERENCES usuario (id),
  cancelado_en                  timestamptz,
  generado_en                   timestamptz NOT NULL DEFAULT now(),
  sede_id                       uuid,
  CONSTRAINT acompanamiento_orden CHECK (fin > inicio),
  CONSTRAINT acompanamiento_registro CHECK (
    (estado = 'REGISTRADO') = (resultado IS NOT NULL)
    AND (resultado IS NULL) = (registrado_en IS NULL)),
  CONSTRAINT acompanamiento_quien_registra CHECK (
    resultado IS NULL OR registrado_por IS NOT NULL OR registro_automatico),
  -- RF-D33: todo resultado distinto de "realizado" lleva motivo (salvo el registro automático).
  CONSTRAINT acompanamiento_motivo CHECK (
    resultado IS NULL OR resultado = 'REALIZADO' OR motivo_resultado_cifrado IS NOT NULL
    OR registro_automatico),
  CONSTRAINT acompanamiento_cancelacion CHECK (
    (estado = 'CANCELADO') = (cancelado_en IS NOT NULL)
    AND (cancelado_en IS NULL) = (motivo_cancelacion IS NULL)),
  CONSTRAINT acompanamiento_suplente CHECK (suplente_id IS NULL OR suplente_id <> profesional_id),
  CONSTRAINT acompanamiento_salida CHECK (salida_en IS NULL OR llegada_en IS NULL OR salida_en >= llegada_en)
);
-- RF-D31: cada franja del cronograma genera a lo sumo una jornada por día (generar dos veces no duplica).
CREATE UNIQUE INDEX acompanamiento_unico ON acompanamiento (cronograma_id, fecha) WHERE estado <> 'CANCELADO';
CREATE INDEX acompanamiento_fecha ON acompanamiento (fecha);
CREATE INDEX acompanamiento_titular ON acompanamiento (profesional_id, fecha);
CREATE INDEX acompanamiento_suplente_idx ON acompanamiento (suplente_id, fecha) WHERE suplente_id IS NOT NULL;
CREATE INDEX acompanamiento_asignacion ON acompanamiento (asignacion_id, fecha);
COMMENT ON TABLE acompanamiento IS 'AD-D04, RN-D07, RN-D08: jornada programada desde el cronograma y su registro. Se cancela con motivo; no se borra.';

-- Lo que define la jornada no cambia; una cancelada no se toca y una registrada no vuelve atrás.
CREATE FUNCTION acompanamiento_proteger() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.asignacion_id <> OLD.asignacion_id OR NEW.tramo_id <> OLD.tramo_id
     OR NEW.cronograma_id <> OLD.cronograma_id OR NEW.profesional_id <> OLD.profesional_id
     OR NEW.fecha <> OLD.fecha OR NEW.inicio <> OLD.inicio OR NEW.fin <> OLD.fin THEN
    RAISE EXCEPTION 'Un acompañamiento no cambia de asignación, DAI, día ni horario'
      USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.estado = 'CANCELADO' THEN
    RAISE EXCEPTION 'Un acompañamiento cancelado no se modifica' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.estado = 'REGISTRADO' AND NEW.estado <> 'REGISTRADO' THEN
    RAISE EXCEPTION 'Un acompañamiento registrado no se cancela ni vuelve a programado'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER acompanamiento_proteger BEFORE UPDATE ON acompanamiento
FOR EACH ROW EXECUTE FUNCTION acompanamiento_proteger();

-- RN-D02: ocupa el horario quien cubre la jornada (el suplente si lo hay; si no, el titular cuando no
-- está sin cobertura). Una cancelada no ocupa.
CREATE FUNCTION ocupacion_desde_acompanamiento() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  ocupante uuid;
BEGIN
  ocupante := CASE
    WHEN NEW.estado = 'CANCELADO' THEN NULL
    WHEN NEW.suplente_id IS NOT NULL THEN NEW.suplente_id
    WHEN NEW.sin_cobertura_motivo IS NULL THEN NEW.profesional_id
  END;
  IF ocupante IS NULL THEN
    DELETE FROM ocupacion_profesional WHERE origen = 'ACOMPANAMIENTO' AND origen_id = NEW.id;
  ELSE
    INSERT INTO ocupacion_profesional (profesional_id, rango, origen, origen_id)
    VALUES (ocupante, tstzrange(NEW.inicio, NEW.fin), 'ACOMPANAMIENTO', NEW.id)
    ON CONFLICT (origen, origen_id) DO UPDATE
      SET profesional_id = EXCLUDED.profesional_id, rango = EXCLUDED.rango;
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER acompanamiento_ocupacion
AFTER INSERT OR UPDATE OF estado, suplente_id, sin_cobertura_motivo ON acompanamiento
FOR EACH ROW EXECUTE FUNCTION ocupacion_desde_acompanamiento();

-- RF-D36: novedades breves de la jornada, cifradas. Solo agregado: una corrección es una novedad nueva.
CREATE TABLE novedad_acompanamiento (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  acompanamiento_id  uuid NOT NULL REFERENCES acompanamiento (id),
  texto_cifrado      bytea NOT NULL,
  autor_id           uuid NOT NULL REFERENCES usuario (id),
  creada_en          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX novedad_acompanamiento_idx ON novedad_acompanamiento (acompanamiento_id, creada_en);
COMMENT ON TABLE novedad_acompanamiento IS 'RF-D36: novedades de la jornada (cifradas, contexto novedad_acompanamiento:<id>). Solo agregado.';

-- RN-D09: fuera de plazo, el Líder o el Administrador corrigen con motivo. Queda el resultado anterior.
CREATE TABLE correccion_acompanamiento (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  acompanamiento_id   uuid NOT NULL REFERENCES acompanamiento (id),
  resultado_anterior  text,
  resultado_nuevo     text NOT NULL,
  motivo              text NOT NULL CHECK (char_length(btrim(motivo)) BETWEEN 3 AND 300),
  corregido_por       uuid NOT NULL REFERENCES usuario (id),
  corregido_en        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX correccion_acompanamiento_idx ON correccion_acompanamiento (acompanamiento_id, corregido_en);
COMMENT ON TABLE correccion_acompanamiento IS 'RN-D09: correcciones de un registro (quién, cuándo, de qué a qué y por qué). Solo agregado.';

/*
 * RF-D31 · RN-D07: genera las jornadas de una asignación entre dos fechas de Córdoba (incluidas), según
 * el cronograma vigente cada día y el tramo que lo cubre. Nunca antes del inicio ni después del cierre.
 * No falla ni duplica: si el titular tiene licencia, un turno u otro acompañamiento, la jornada nace sin
 * cobertura con su motivo. Devuelve cuántas creó. La usan la API, la tarea diaria y el seed.
 */
CREATE FUNCTION generar_acompanamientos(p_asignacion uuid, p_desde date, p_hasta date)
RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  n integer;
BEGIN
  INSERT INTO acompanamiento
    (asignacion_id, tramo_id, cronograma_id, profesional_id, fecha, inicio, fin, sin_cobertura_motivo)
  SELECT k.asignacion_id, k.tramo_id, k.cronograma_id, k.profesional_id, k.fecha, k.inicio, k.fin,
    CASE
      WHEN EXISTS (SELECT 1 FROM licencia l
        WHERE l.profesional_id = k.profesional_id AND l.anulada_en IS NULL
          AND k.fecha BETWEEN l.desde AND l.hasta) THEN 'LICENCIA'
      WHEN EXISTS (SELECT 1 FROM ocupacion_profesional o
        WHERE o.profesional_id = k.profesional_id AND o.origen = 'TURNO'
          AND o.rango && tstzrange(k.inicio, k.fin)) THEN 'CONFLICTO_TURNO'
      WHEN EXISTS (SELECT 1 FROM ocupacion_profesional o
        WHERE o.profesional_id = k.profesional_id AND o.origen = 'ACOMPANAMIENTO'
          AND o.rango && tstzrange(k.inicio, k.fin)) THEN 'CONFLICTO_ACOMPANAMIENTO'
    END
  FROM (
    SELECT a.id AS asignacion_id, t.id AS tramo_id, c.id AS cronograma_id, t.profesional_id, d.fecha,
      (d.fecha + make_interval(mins => c.minuto_desde)) AT TIME ZONE 'America/Argentina/Cordoba' AS inicio,
      (d.fecha + make_interval(mins => c.minuto_hasta)) AT TIME ZONE 'America/Argentina/Cordoba' AS fin
    FROM asignacion_dai a
    CROSS JOIN LATERAL (
      SELECT g::date AS fecha FROM generate_series(p_desde, p_hasta, interval '1 day') g) d
    JOIN cronograma_asignacion c ON c.asignacion_id = a.id AND c.anulada_en IS NULL
      AND c.dia_semana = extract(isodow FROM d.fecha)
      AND d.fecha >= c.vigente_desde AND (c.vigente_hasta IS NULL OR d.fecha <= c.vigente_hasta)
    JOIN tramo_asignacion t ON t.asignacion_id = a.id
      AND d.fecha >= t.desde AND (t.hasta IS NULL OR d.fecha <= t.hasta)
    WHERE a.id = p_asignacion
      AND d.fecha >= a.desde AND (a.hasta IS NULL OR d.fecha <= a.hasta)
      AND NOT EXISTS (SELECT 1 FROM acompanamiento x
        WHERE x.cronograma_id = c.id AND x.fecha = d.fecha AND x.estado <> 'CANCELADO')
    ORDER BY d.fecha, c.minuto_desde
  ) k;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;

-- La aplicación no borra (RN-D11) y la ocupación solo la escriben los triggers.
REVOKE DELETE, TRUNCATE ON acompanamiento FROM ciep_app;
REVOKE UPDATE, DELETE, TRUNCATE ON novedad_acompanamiento, correccion_acompanamiento FROM ciep_app;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON ocupacion_profesional FROM ciep_app;

-- RN-D09 y RF-D31: parámetros editables en Configuración. Provisorios (D-054).
INSERT INTO configuracion (clave, valor, descripcion) VALUES
  ('dai_plazo_registro_horas', '48'::jsonb,
   'RN-D09: horas desde el fin de la jornada en que el DAI puede registrarla. Provisorio (D-054).'),
  ('dai_horizonte_semanas', '4'::jsonb,
   'RF-D31: semanas hacia adelante que se generan los acompañamientos desde el cronograma. Provisorio (D-054).');

-- Down Migration

DELETE FROM configuracion WHERE clave IN ('dai_plazo_registro_horas', 'dai_horizonte_semanas');
DROP FUNCTION generar_acompanamientos(uuid, date, date);
DROP TABLE correccion_acompanamiento;
DROP TABLE novedad_acompanamiento;
DROP TRIGGER acompanamiento_ocupacion ON acompanamiento;
DROP FUNCTION ocupacion_desde_acompanamiento();
DROP TRIGGER acompanamiento_proteger ON acompanamiento;
DROP FUNCTION acompanamiento_proteger();
DROP TABLE acompanamiento;
DROP TRIGGER turno_ocupacion ON turno;
DROP FUNCTION ocupacion_desde_turno();
DROP TABLE ocupacion_profesional;
