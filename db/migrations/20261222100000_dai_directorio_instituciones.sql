-- Up Migration
-- Fase 2 · Etapa D1 · Directorio DAI e instituciones (RF-D01 a RF-D08, RF-D10 a RF-D14; RN-D05,
-- RN-D15, RN-D16, RN-D18; plan en docs/fase-2-plan.md, D-054). Aditiva: la Fase 1 no cambia de
-- comportamiento. Nada se borra: perfiles, documentos, instituciones, contactos y requisitos se archivan.

-- Catálogo de zonas (barrios o localidades). Se edita desde Configuración.
CREATE TABLE zona (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre     citext NOT NULL UNIQUE CHECK (char_length(btrim(nombre)) BETWEEN 2 AND 80),
  activa     boolean NOT NULL DEFAULT true,
  creada_en  timestamptz NOT NULL DEFAULT now()
);

-- AD-D02: el DAI es un profesional (tipo DAI o AMBOS) con perfil extendido. Los datos personales,
-- el domicilio (RN-D15), las especialidades (= perfil) y la disponibilidad (AD-D09) siguen en la Fase 1.
CREATE TABLE perfil_dai (
  profesional_id     uuid PRIMARY KEY REFERENCES profesional (persona_id),
  formacion          text CHECK (char_length(formacion) <= 300),
  titulo             text CHECK (char_length(titulo) <= 150),
  experiencia_anios  smallint CHECK (experiencia_anios BETWEEN 0 AND 70),
  experiencia        text CHECK (char_length(experiencia) <= 1000),
  radio_km           smallint CHECK (radio_km BETWEEN 0 AND 500),
  observaciones      text CHECK (char_length(observaciones) <= 1000),
  archivado_en       timestamptz,
  archivado_por      uuid REFERENCES usuario (id),
  motivo_archivo     text CHECK (char_length(btrim(motivo_archivo)) BETWEEN 3 AND 300),
  creado_en          timestamptz NOT NULL DEFAULT now(),
  actualizado_en     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT perfil_dai_archivo CHECK ((archivado_en IS NULL) = (archivado_por IS NULL)
    AND (archivado_en IS NULL) = (motivo_archivo IS NULL))
);
COMMENT ON TABLE perfil_dai IS 'AD-D02, RF-D01: perfil DAI del profesional. RF-D08/RN-D18: se archiva, no se borra. El estado del DAI se calcula (RN-D05).';

CREATE TABLE zona_dai (
  profesional_id  uuid NOT NULL REFERENCES perfil_dai (profesional_id),
  zona_id         uuid NOT NULL REFERENCES zona (id),
  PRIMARY KEY (profesional_id, zona_id)
);
CREATE INDEX zona_dai_zona_idx ON zona_dai (zona_id);

-- RF-D06: documentación con vencimiento. El archivo va cifrado en la aplicación (como los adjuntos, D-048).
CREATE TABLE documento_dai (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profesional_id   uuid NOT NULL REFERENCES perfil_dai (profesional_id),
  tipo             text NOT NULL CHECK (tipo IN ('TITULO', 'CERTIFICADO', 'SEGURO', 'ANTECEDENTES', 'OTRO')),
  descripcion      text NOT NULL CHECK (char_length(btrim(descripcion)) BETWEEN 2 AND 150),
  vence_el         date,
  nombre_archivo   text NOT NULL CHECK (char_length(nombre_archivo) BETWEEN 1 AND 150),
  mime             text NOT NULL,
  tamano           integer NOT NULL CHECK (tamano BETWEEN 1 AND 20971520),
  contenido        bytea NOT NULL,
  cargado_por      uuid NOT NULL REFERENCES usuario (id),
  cargado_en       timestamptz NOT NULL DEFAULT now(),
  avisado_en       timestamptz,
  archivado_en     timestamptz,
  archivado_por    uuid REFERENCES usuario (id),
  motivo_archivo   text CHECK (char_length(btrim(motivo_archivo)) BETWEEN 3 AND 300),
  CONSTRAINT documento_dai_archivo CHECK ((archivado_en IS NULL) = (archivado_por IS NULL))
);
CREATE INDEX documento_dai_profesional_idx ON documento_dai (profesional_id, cargado_en DESC);
CREATE INDEX documento_dai_vence_idx ON documento_dai (vence_el) WHERE archivado_en IS NULL AND vence_el IS NOT NULL;
COMMENT ON COLUMN documento_dai.contenido IS 'Cifrado con CLINICAL_ENCRYPTION_KEY (contexto documento_dai:<id>).';
COMMENT ON COLUMN documento_dai.avisado_en IS 'RN-D16: cuándo se avisó del vencimiento (un aviso por documento).';

-- AD-D08, RF-D10 a RF-D14: instituciones como entidad propia.
CREATE TABLE institucion (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre                text NOT NULL CHECK (char_length(btrim(nombre)) BETWEEN 2 AND 150),
  tipo                  text NOT NULL DEFAULT 'SIN_CLASIFICAR'
                          CHECK (tipo IN ('JARDIN', 'ESCUELA_COMUN', 'ESCUELA_ESPECIAL', 'OTRA', 'SIN_CLASIFICAR')),
  domicilio             text CHECK (char_length(domicilio) <= 200),
  zona_id               uuid REFERENCES zona (id),
  observaciones         text CHECK (char_length(observaciones) <= 1000),
  creada_por_migracion  boolean NOT NULL DEFAULT false,
  creada_por            uuid REFERENCES usuario (id),
  creada_en             timestamptz NOT NULL DEFAULT now(),
  actualizada_en        timestamptz NOT NULL DEFAULT now(),
  archivada_en          timestamptz,
  archivada_por         uuid REFERENCES usuario (id),
  motivo_archivo        text CHECK (char_length(btrim(motivo_archivo)) BETWEEN 3 AND 300),
  CONSTRAINT institucion_archivo CHECK ((archivada_en IS NULL) = (archivada_por IS NULL)
    AND (archivada_en IS NULL) = (motivo_archivo IS NULL))
);
CREATE INDEX institucion_nombre_idx ON institucion (lower(nombre));
CREATE INDEX institucion_zona_idx ON institucion (zona_id);

CREATE TABLE contacto_institucion (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institucion_id  uuid NOT NULL REFERENCES institucion (id),
  nombre          text NOT NULL CHECK (char_length(btrim(nombre)) BETWEEN 2 AND 150),
  cargo           text CHECK (char_length(cargo) <= 100),
  telefono        text CHECK (char_length(telefono) <= 40),
  correo          citext CHECK (char_length(correo) <= 254),
  creado_en       timestamptz NOT NULL DEFAULT now(),
  archivado_en    timestamptz,
  archivado_por   uuid REFERENCES usuario (id),
  CONSTRAINT contacto_institucion_archivo CHECK ((archivado_en IS NULL) = (archivado_por IS NULL))
);
CREATE INDEX contacto_institucion_idx ON contacto_institucion (institucion_id);

CREATE TABLE requisito_institucion (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institucion_id  uuid NOT NULL REFERENCES institucion (id),
  descripcion     text NOT NULL CHECK (char_length(btrim(descripcion)) BETWEEN 2 AND 300),
  creado_en       timestamptz NOT NULL DEFAULT now(),
  archivado_en    timestamptz,
  archivado_por   uuid REFERENCES usuario (id),
  CONSTRAINT requisito_institucion_archivo CHECK ((archivado_en IS NULL) = (archivado_por IS NULL))
);
CREATE INDEX requisito_institucion_idx ON requisito_institucion (institucion_id);

REVOKE DELETE, TRUNCATE ON zona, perfil_dai, documento_dai, institucion, contacto_institucion,
  requisito_institucion FROM ciep_app;

-- El paciente pasa a referenciar una institución registrada (ajuste de la Fase 2). El texto de la
-- Fase 1 se migra sin pérdida: una institución por nombre distinto (sin distinguir mayúsculas ni
-- espacios) y la columna de texto queda como registro del valor original.
ALTER TABLE paciente ADD COLUMN institucion_id uuid REFERENCES institucion (id);
CREATE INDEX paciente_institucion_idx ON paciente (institucion_id) WHERE institucion_id IS NOT NULL;
COMMENT ON COLUMN paciente.institucion_id IS 'Fase 2 (AD-D08): institución registrada. Reemplaza al texto de RF-22.';
COMMENT ON COLUMN paciente.institucion_educativa IS 'RF-22: texto libre de la Fase 1. Desde la Fase 2 queda de solo lectura como registro del valor original migrado a institucion_id.';

INSERT INTO institucion (nombre, creada_por_migracion)
SELECT DISTINCT ON (lower(btrim(institucion_educativa))) btrim(institucion_educativa), true
FROM paciente
WHERE char_length(btrim(institucion_educativa)) >= 2
ORDER BY lower(btrim(institucion_educativa)), btrim(institucion_educativa);

UPDATE paciente p
SET institucion_id = i.id
FROM institucion i
WHERE i.creada_por_migracion
  AND lower(btrim(p.institucion_educativa)) = lower(i.nombre);

-- Portal DAI habilitado y rol nuevo (D-054 §3.2).
UPDATE portal SET disponible = true WHERE codigo = 'DAI';
INSERT INTO rol (codigo, nombre, descripcion, es_sistema)
VALUES ('PROFESIONAL_DAI', 'Profesional DAI',
        'Acompaña a sus pacientes en la institución: agenda, jornadas, plan e informes de sus asignaciones', true);

-- Recursos del portal DAI (catálogo en @ciep/shared). Se crean todos ahora para que la matriz sea
-- editable desde el principio; cada etapa usa los suyos.
INSERT INTO permiso (recurso, accion)
SELECT v.recurso, v.accion
FROM (VALUES
  ('dai_directorio', 'ver'), ('dai_directorio', 'crear'), ('dai_directorio', 'editar'), ('dai_directorio', 'archivar'),
  ('dai_domicilio', 'ver'),
  ('dai_documentacion', 'ver'), ('dai_documentacion', 'crear'), ('dai_documentacion', 'archivar'),
  ('instituciones', 'ver'), ('instituciones', 'crear'), ('instituciones', 'editar'), ('instituciones', 'archivar'),
  ('dai_solicitudes', 'ver'), ('dai_solicitudes', 'crear'), ('dai_solicitudes', 'editar'), ('dai_solicitudes', 'archivar'),
  ('dai_asignaciones', 'ver'), ('dai_asignaciones', 'crear'), ('dai_asignaciones', 'editar'), ('dai_asignaciones', 'archivar'),
  ('dai_cronograma', 'ver'), ('dai_cronograma', 'crear'), ('dai_cronograma', 'editar'),
  ('dai_acompanamientos', 'ver'), ('dai_acompanamientos', 'crear'), ('dai_acompanamientos', 'editar'),
  ('dai_pacientes', 'ver'),
  ('dai_plan', 'ver'), ('dai_plan', 'crear'), ('dai_plan', 'editar'),
  ('dai_informes', 'ver'), ('dai_informes', 'crear'), ('dai_informes', 'editar'),
  ('dai_informes_revision', 'editar'),
  ('dai_informes_envio', 'ver'), ('dai_informes_envio', 'crear'),
  ('dai_comunicaciones', 'ver'), ('dai_comunicaciones', 'crear'), ('dai_comunicaciones', 'archivar'),
  ('dai_reportes', 'ver')
) AS v (recurso, accion)
ON CONFLICT (recurso, accion) DO NOTHING;

-- Matriz por defecto del portal DAI (docs/fase-2-plan.md §5.2). Editable desde Roles.
-- El Administrador recibe todo (D-029). Los roles son los mismos en ambos portales: los recursos dai_*
-- solo se usan en rutas del portal DAI, así que no cambian nada en el Centro.
INSERT INTO rol_permiso (rol_id, permiso_id, alcance)
SELECT r.id, p.id, 'todos'
FROM rol r JOIN permiso p ON p.recurso LIKE 'dai\_%' OR p.recurso = 'instituciones'
WHERE r.codigo = 'ADMINISTRADOR'
ON CONFLICT (rol_id, permiso_id) DO NOTHING;

INSERT INTO rol_permiso (rol_id, permiso_id, alcance)
SELECT r.id, p.id, v.alcance
FROM (VALUES
  -- Dirección: lectura de todo, también lo clínico con auditoría (A1); sin domicilios (RN-D15).
  ('DIRECCION', 'dai_directorio', 'ver', 'todos'),
  ('DIRECCION', 'dai_documentacion', 'ver', 'todos'),
  ('DIRECCION', 'instituciones', 'ver', 'todos'),
  ('DIRECCION', 'dai_solicitudes', 'ver', 'todos'),
  ('DIRECCION', 'dai_asignaciones', 'ver', 'todos'),
  ('DIRECCION', 'dai_cronograma', 'ver', 'todos'),
  ('DIRECCION', 'dai_acompanamientos', 'ver', 'todos'),
  ('DIRECCION', 'dai_pacientes', 'ver', 'todos'),
  ('DIRECCION', 'dai_plan', 'ver', 'todos'),
  ('DIRECCION', 'dai_informes', 'ver', 'todos'),
  ('DIRECCION', 'dai_informes_envio', 'ver', 'todos'),
  ('DIRECCION', 'dai_comunicaciones', 'ver', 'todos'),
  ('DIRECCION', 'dai_reportes', 'ver', 'todos'),
  -- Profesional Líder = Coordinación del DAI (D-054 §3.1).
  ('PROFESIONAL_LIDER', 'dai_directorio', 'ver', 'todos'),
  ('PROFESIONAL_LIDER', 'dai_directorio', 'crear', 'todos'),
  ('PROFESIONAL_LIDER', 'dai_directorio', 'editar', 'todos'),
  ('PROFESIONAL_LIDER', 'dai_directorio', 'archivar', 'todos'),
  ('PROFESIONAL_LIDER', 'dai_domicilio', 'ver', 'todos'),
  ('PROFESIONAL_LIDER', 'dai_documentacion', 'ver', 'todos'),
  ('PROFESIONAL_LIDER', 'dai_documentacion', 'crear', 'todos'),
  ('PROFESIONAL_LIDER', 'dai_documentacion', 'archivar', 'todos'),
  ('PROFESIONAL_LIDER', 'instituciones', 'ver', 'todos'),
  ('PROFESIONAL_LIDER', 'instituciones', 'crear', 'todos'),
  ('PROFESIONAL_LIDER', 'instituciones', 'editar', 'todos'),
  ('PROFESIONAL_LIDER', 'instituciones', 'archivar', 'todos'),
  ('PROFESIONAL_LIDER', 'dai_solicitudes', 'ver', 'todos'),
  ('PROFESIONAL_LIDER', 'dai_solicitudes', 'crear', 'todos'),
  ('PROFESIONAL_LIDER', 'dai_solicitudes', 'editar', 'todos'),
  ('PROFESIONAL_LIDER', 'dai_solicitudes', 'archivar', 'todos'),
  ('PROFESIONAL_LIDER', 'dai_asignaciones', 'ver', 'propio'),
  ('PROFESIONAL_LIDER', 'dai_asignaciones', 'crear', 'propio'),
  ('PROFESIONAL_LIDER', 'dai_asignaciones', 'editar', 'propio'),
  ('PROFESIONAL_LIDER', 'dai_asignaciones', 'archivar', 'propio'),
  ('PROFESIONAL_LIDER', 'dai_cronograma', 'ver', 'propio'),
  ('PROFESIONAL_LIDER', 'dai_cronograma', 'crear', 'propio'),
  ('PROFESIONAL_LIDER', 'dai_cronograma', 'editar', 'propio'),
  ('PROFESIONAL_LIDER', 'dai_acompanamientos', 'ver', 'propio'),
  ('PROFESIONAL_LIDER', 'dai_acompanamientos', 'editar', 'propio'),
  ('PROFESIONAL_LIDER', 'dai_pacientes', 'ver', 'propio'),
  ('PROFESIONAL_LIDER', 'dai_plan', 'ver', 'propio'),
  ('PROFESIONAL_LIDER', 'dai_plan', 'crear', 'propio'),
  ('PROFESIONAL_LIDER', 'dai_plan', 'editar', 'propio'),
  ('PROFESIONAL_LIDER', 'dai_informes', 'ver', 'propio'),
  ('PROFESIONAL_LIDER', 'dai_informes_revision', 'editar', 'propio'),
  ('PROFESIONAL_LIDER', 'dai_informes_envio', 'ver', 'propio'),
  ('PROFESIONAL_LIDER', 'dai_informes_envio', 'crear', 'propio'),
  ('PROFESIONAL_LIDER', 'dai_comunicaciones', 'ver', 'propio'),
  ('PROFESIONAL_LIDER', 'dai_comunicaciones', 'crear', 'propio'),
  ('PROFESIONAL_LIDER', 'dai_comunicaciones', 'archivar', 'propio'),
  ('PROFESIONAL_LIDER', 'dai_reportes', 'ver', 'propio'),
  -- Recepción: carga sin contenido clínico.
  ('ADMINISTRATIVO', 'dai_directorio', 'ver', 'todos'),
  ('ADMINISTRATIVO', 'dai_directorio', 'crear', 'todos'),
  ('ADMINISTRATIVO', 'dai_directorio', 'editar', 'todos'),
  ('ADMINISTRATIVO', 'dai_domicilio', 'ver', 'todos'),
  ('ADMINISTRATIVO', 'dai_documentacion', 'ver', 'todos'),
  ('ADMINISTRATIVO', 'dai_documentacion', 'crear', 'todos'),
  ('ADMINISTRATIVO', 'dai_documentacion', 'archivar', 'todos'),
  ('ADMINISTRATIVO', 'instituciones', 'ver', 'todos'),
  ('ADMINISTRATIVO', 'instituciones', 'crear', 'todos'),
  ('ADMINISTRATIVO', 'instituciones', 'editar', 'todos'),
  ('ADMINISTRATIVO', 'dai_solicitudes', 'ver', 'todos'),
  ('ADMINISTRATIVO', 'dai_solicitudes', 'crear', 'todos'),
  ('ADMINISTRATIVO', 'dai_solicitudes', 'editar', 'todos'),
  ('ADMINISTRATIVO', 'dai_asignaciones', 'ver', 'todos'),
  ('ADMINISTRATIVO', 'dai_cronograma', 'ver', 'todos'),
  ('ADMINISTRATIVO', 'dai_acompanamientos', 'ver', 'todos'),
  ('ADMINISTRATIVO', 'dai_pacientes', 'ver', 'todos'),
  ('ADMINISTRATIVO', 'dai_comunicaciones', 'ver', 'todos'),
  ('ADMINISTRATIVO', 'dai_comunicaciones', 'crear', 'todos'),
  -- Profesional DAI: solo lo suyo (RN-D14). Edita de su ficha la disponibilidad y el contacto.
  ('PROFESIONAL_DAI', 'dai_directorio', 'ver', 'todos'),
  ('PROFESIONAL_DAI', 'dai_directorio', 'editar', 'propio'),
  ('PROFESIONAL_DAI', 'dai_domicilio', 'ver', 'propio'),
  ('PROFESIONAL_DAI', 'dai_documentacion', 'ver', 'propio'),
  ('PROFESIONAL_DAI', 'dai_documentacion', 'crear', 'propio'),
  ('PROFESIONAL_DAI', 'instituciones', 'ver', 'propio'),
  ('PROFESIONAL_DAI', 'dai_asignaciones', 'ver', 'propio'),
  ('PROFESIONAL_DAI', 'dai_cronograma', 'ver', 'propio'),
  ('PROFESIONAL_DAI', 'dai_acompanamientos', 'ver', 'propio'),
  ('PROFESIONAL_DAI', 'dai_acompanamientos', 'crear', 'propio'),
  ('PROFESIONAL_DAI', 'dai_acompanamientos', 'editar', 'propio'),
  ('PROFESIONAL_DAI', 'dai_pacientes', 'ver', 'propio'),
  ('PROFESIONAL_DAI', 'dai_plan', 'ver', 'propio'),
  ('PROFESIONAL_DAI', 'dai_plan', 'crear', 'propio'),
  ('PROFESIONAL_DAI', 'dai_plan', 'editar', 'propio'),
  ('PROFESIONAL_DAI', 'dai_informes', 'ver', 'propio'),
  ('PROFESIONAL_DAI', 'dai_informes', 'crear', 'propio'),
  ('PROFESIONAL_DAI', 'dai_informes', 'editar', 'propio'),
  ('PROFESIONAL_DAI', 'dai_comunicaciones', 'ver', 'propio'),
  ('PROFESIONAL_DAI', 'dai_comunicaciones', 'crear', 'propio'),
  ('PROFESIONAL_DAI', 'dai_reportes', 'ver', 'propio'),
  ('PROFESIONAL_DAI', 'equipos', 'ver', 'todos'),
  ('PROFESIONAL_DAI', 'mensajes', 'ver', 'todos'),
  ('PROFESIONAL_DAI', 'mensajes', 'crear', 'todos')
) AS v (rol, recurso, accion, alcance)
JOIN rol r ON r.codigo = v.rol
JOIN permiso p ON p.recurso = v.recurso AND p.accion = v.accion
ON CONFLICT (rol_id, permiso_id) DO NOTHING;

INSERT INTO configuracion (clave, valor, descripcion) VALUES
  ('dai_documento_aviso_dias', '30'::jsonb,
   'RN-D16: días de anticipación con que se avisa el vencimiento de la documentación de un DAI. Provisorio (D-054).'),
  ('dai_bloquear_doc_vencida', 'false'::jsonb,
   'RN-D16: si es verdadero, un DAI con documentación vencida no recibe asignaciones nuevas (desde la Etapa D2). Provisorio (D-054).');

-- Down Migration
DELETE FROM configuracion WHERE clave IN ('dai_documento_aviso_dias', 'dai_bloquear_doc_vencida');
DELETE FROM rol_permiso WHERE permiso_id IN (
  SELECT id FROM permiso WHERE recurso LIKE 'dai\_%' OR recurso = 'instituciones');
DELETE FROM rol_permiso WHERE rol_id = (SELECT id FROM rol WHERE codigo = 'PROFESIONAL_DAI');
DELETE FROM permiso WHERE recurso LIKE 'dai\_%' OR recurso = 'instituciones';
DELETE FROM acceso_usuario WHERE rol_id = (SELECT id FROM rol WHERE codigo = 'PROFESIONAL_DAI');
DELETE FROM rol WHERE codigo = 'PROFESIONAL_DAI';
UPDATE portal SET disponible = false WHERE codigo = 'DAI';
ALTER TABLE paciente DROP COLUMN institucion_id;
COMMENT ON COLUMN paciente.institucion_educativa IS 'RF-22: texto libre. La Fase 2 (DAI) lo reemplaza por una institución del catálogo sin romper este campo.';
DROP TABLE requisito_institucion;
DROP TABLE contacto_institucion;
DROP TABLE institucion;
DROP TABLE documento_dai;
DROP TABLE zona_dai;
DROP TABLE perfil_dai;
DROP TABLE zona;
