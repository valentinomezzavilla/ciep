-- Up Migration
-- Etapa 7 · Asistencia, alertas y notificaciones en la app con outbox (RF-50 a RF-56, RN-13, RN-14, A3, A4).

-- A3/A4: notificación genérica que además es la bandeja de salida (outbox). Se crea en la misma
-- transacción que el hecho que la origina. La Fase 1 usa solo el canal "en la app", que se entrega al
-- crearse; los reintentos y el contacto externo quedan listos para los canales de la Fase 3.
-- Título y cuerpo los arma el servidor y nunca llevan contenido clínico ni datos del paciente: el
-- nombre del paciente se resuelve al listar, solo para el destinatario.
CREATE TABLE notificacion (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id          uuid REFERENCES usuario (id),
  contacto_externo    text CHECK (char_length(btrim(contacto_externo)) BETWEEN 3 AND 200),
  canal               text NOT NULL DEFAULT 'APP' CHECK (canal IN ('APP', 'CORREO', 'WHATSAPP')),
  tipo                text NOT NULL CHECK (tipo ~ '^[A-Z][A-Z0-9_]{1,59}$'),
  titulo              text NOT NULL CHECK (char_length(btrim(titulo)) BETWEEN 1 AND 150),
  cuerpo              text CHECK (char_length(cuerpo) <= 500),
  enlace              text CHECK (char_length(enlace) <= 300 AND enlace ~ '^/[A-Za-z0-9/_?=&.-]*$'),
  paciente_id         uuid REFERENCES paciente (persona_id),
  recurso             text CHECK (char_length(recurso) <= 60),
  recurso_id          uuid,
  estado              text NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE', 'ENVIADA', 'FALLIDA')),
  intentos            smallint NOT NULL DEFAULT 0 CHECK (intentos >= 0),
  proximo_intento_en  timestamptz NOT NULL DEFAULT now(),
  ultimo_error        text CHECK (char_length(ultimo_error) <= 300),
  enviada_en          timestamptz,
  leida_en            timestamptz,
  clave_idempotencia  text NOT NULL UNIQUE CHECK (char_length(clave_idempotencia) BETWEEN 8 AND 200),
  creada_en           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notificacion_destinatario CHECK ((usuario_id IS NOT NULL) <> (contacto_externo IS NOT NULL)),
  CONSTRAINT notificacion_app_a_usuario CHECK (canal <> 'APP' OR usuario_id IS NOT NULL),
  CONSTRAINT notificacion_enviada CHECK ((estado = 'ENVIADA') = (enviada_en IS NOT NULL))
);
CREATE INDEX notificacion_bandeja_idx ON notificacion (usuario_id, creada_en DESC) WHERE canal = 'APP';
CREATE INDEX notificacion_pendiente_idx ON notificacion (proximo_intento_en) WHERE estado = 'PENDIENTE';
COMMENT ON TABLE notificacion IS 'A3/A4: notificaciones y outbox. Sin contenido clínico. Fase 1: solo canal APP.';

-- RF-52: reglas de alerta configurables desde la interfaz. Valores iniciales provisorios (P2).
CREATE TABLE regla_alerta (
  id                          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre                      citext NOT NULL UNIQUE CHECK (char_length(btrim(nombre)) BETWEEN 2 AND 80),
  tipo                        text NOT NULL CHECK (tipo IN ('FALTAS_CONSECUTIVAS', 'DIAS_SIN_ASISTIR')),
  umbral                      smallint NOT NULL,
  -- Solo para faltas consecutivas: si las ausencias con aviso suman (las cancelaciones del centro nunca, RN-13).
  cuenta_ausencias_con_aviso  boolean NOT NULL DEFAULT true,
  activa                      boolean NOT NULL DEFAULT true,
  creada_por                  uuid REFERENCES usuario (id),
  creada_en                   timestamptz NOT NULL DEFAULT now(),
  actualizada_por             uuid REFERENCES usuario (id),
  actualizada_en              timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT regla_alerta_umbral CHECK (
    (tipo = 'FALTAS_CONSECUTIVAS' AND umbral BETWEEN 1 AND 20)
    OR (tipo = 'DIAS_SIN_ASISTIR' AND umbral BETWEEN 7 AND 365)
  )
);

-- RF-53, RF-54, RF-56: la alerta abierta marca al paciente "en riesgo de abandono" (se deriva, no se guarda aparte).
CREATE TABLE alerta (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paciente_id    uuid NOT NULL REFERENCES paciente (persona_id),
  regla_id       uuid NOT NULL REFERENCES regla_alerta (id),
  -- Faltas consecutivas o días sin asistir al abrirse.
  valor          smallint NOT NULL CHECK (valor >= 0),
  estado         text NOT NULL DEFAULT 'ABIERTA' CHECK (estado IN ('ABIERTA', 'CERRADA')),
  abierta_en     timestamptz NOT NULL DEFAULT now(),
  cierre         text CHECK (cierre IN ('RETOMO_ASISTENCIA', 'BAJA_POR_ABANDONO', 'SIN_EFECTO')),
  motivo_cierre  text CHECK (char_length(btrim(motivo_cierre)) BETWEEN 3 AND 500),
  cerrada_en     timestamptz,
  cerrada_por    uuid REFERENCES usuario (id),
  CONSTRAINT alerta_cerrada CHECK ((estado = 'CERRADA') = (cierre IS NOT NULL AND cerrada_en IS NOT NULL)),
  CONSTRAINT alerta_motivo CHECK (cierre IS NULL OR cierre = 'RETOMO_ASISTENCIA' OR motivo_cierre IS NOT NULL)
);
-- RN-14: una sola alerta abierta por paciente y regla, garantizado por la base.
CREATE UNIQUE INDEX alerta_abierta_unica ON alerta (paciente_id, regla_id) WHERE estado = 'ABIERTA';
CREATE INDEX alerta_paciente_idx ON alerta (paciente_id, abierta_en DESC);

-- Una alerta solo cambia para cerrarse, una vez; lo demás no se toca.
CREATE FUNCTION alerta_solo_se_cierra() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.estado = 'CERRADA' OR NEW.estado <> 'CERRADA'
     OR NEW.paciente_id IS DISTINCT FROM OLD.paciente_id
     OR NEW.regla_id IS DISTINCT FROM OLD.regla_id
     OR NEW.valor IS DISTINCT FROM OLD.valor
     OR NEW.abierta_en IS DISTINCT FROM OLD.abierta_en THEN
    RAISE EXCEPTION 'Una alerta solo se cierra, y una sola vez' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER alerta_solo_se_cierra BEFORE UPDATE ON alerta
  FOR EACH ROW EXECUTE FUNCTION alerta_solo_se_cierra();

-- RF-55: gestiones ante una alerta (medio, fecha, resultado). De solo agregado; el resultado va cifrado en
-- la aplicación (D-048), porque puede contener datos sensibles del paciente.
CREATE TABLE gestion_alerta (
  id              uuid PRIMARY KEY,
  alerta_id       uuid NOT NULL REFERENCES alerta (id),
  medio           text NOT NULL CHECK (medio IN ('LLAMADO', 'MENSAJE', 'CORREO', 'ENTREVISTA', 'OTRO')),
  resultado       bytea NOT NULL CHECK (octet_length(resultado) BETWEEN 30 AND 8192),
  realizada_en    timestamptz NOT NULL,
  registrada_por  uuid NOT NULL REFERENCES usuario (id),
  registrada_en   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX gestion_alerta_idx ON gestion_alerta (alerta_id, realizada_en);

-- RN-13: la evaluación diaria corre una sola vez por día aunque haya varias instancias de la API.
CREATE TABLE tarea_diaria (
  tarea         text NOT NULL CHECK (tarea ~ '^[a-z_]{3,60}$'),
  fecha         date NOT NULL,
  iniciada_en   timestamptz NOT NULL DEFAULT now(),
  terminada_en  timestamptz,
  PRIMARY KEY (tarea, fecha)
);

REVOKE DELETE, TRUNCATE ON notificacion, regla_alerta, alerta, gestion_alerta, tarea_diaria FROM ciep_app;
REVOKE UPDATE ON gestion_alerta FROM ciep_app;

INSERT INTO regla_alerta (nombre, tipo, umbral) VALUES
  ('Tres faltas seguidas', 'FALTAS_CONSECUTIVAS', 3),
  ('Un mes sin asistir', 'DIAS_SIN_ASISTIR', 30);

-- D-046 #2: el aviso se ve en el panel del paciente; la notificación en la app se puede apagar.
INSERT INTO configuracion (clave, valor, descripcion) VALUES
  ('alertas_notificar', 'true', 'Notificar en la app a los profesionales y Líderes cuando se abre una alerta');

-- Down Migration
DELETE FROM configuracion WHERE clave = 'alertas_notificar';
DROP TABLE tarea_diaria;
DROP TABLE gestion_alerta;
DROP TRIGGER alerta_solo_se_cierra ON alerta;
DROP FUNCTION alerta_solo_se_cierra();
DROP TABLE alerta;
DROP TABLE regla_alerta;
DROP TABLE notificacion;
