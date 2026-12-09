-- Up Migration
-- D-043: "Adjuntar otros". Adjuntos del paciente (nota de texto y/o archivo) con categoría:
-- ADMINISTRATIVO y CONSENTIMIENTO se rigen por el permiso `adjuntos`; CLINICO por `historial_clinico`.
-- El consentimiento conserva su registro propio (firmante, tipo, vigencia, revocación; RF-26, RN-12)
-- y su archivo pasa a ser un adjunto de categoría CONSENTIMIENTO. Nada se borra: archivo lógico.
CREATE TABLE adjunto (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paciente_id uuid NOT NULL REFERENCES paciente (persona_id),
  categoria text NOT NULL CHECK (categoria IN ('ADMINISTRATIVO', 'CLINICO', 'CONSENTIMIENTO')),
  titulo text NOT NULL CHECK (length(trim(titulo)) BETWEEN 2 AND 150),
  texto text CHECK (texto IS NULL OR length(trim(texto)) BETWEEN 1 AND 10000),
  nombre_archivo text CHECK (nombre_archivo IS NULL OR length(nombre_archivo) BETWEEN 1 AND 150),
  mime text,
  tamano integer,
  contenido bytea CHECK (contenido IS NULL OR octet_length(contenido) BETWEEN 1 AND 20971520),
  registrado_por uuid NOT NULL REFERENCES usuario (id),
  registrado_en timestamptz NOT NULL DEFAULT now(),
  archivado_en timestamptz,
  archivado_por uuid REFERENCES usuario (id),
  motivo_archivo text,
  CHECK (texto IS NOT NULL OR contenido IS NOT NULL),
  CHECK (
    (contenido IS NULL) = (nombre_archivo IS NULL)
    AND (contenido IS NULL) = (mime IS NULL)
    AND (contenido IS NULL) = (tamano IS NULL)
  ),
  CHECK (tamano IS NULL OR tamano = octet_length(contenido)),
  CHECK (categoria <> 'CONSENTIMIENTO' OR contenido IS NOT NULL),
  CHECK ((archivado_en IS NULL) = (archivado_por IS NULL))
);
CREATE INDEX adjunto_por_paciente ON adjunto (paciente_id, registrado_en DESC);
REVOKE DELETE ON adjunto FROM ciep_app;

-- El archivo de cada consentimiento existente pasa a `adjunto` (mismo id, para trazabilidad).
ALTER TABLE consentimiento ADD COLUMN adjunto_id uuid UNIQUE REFERENCES adjunto (id);
INSERT INTO adjunto (id, paciente_id, categoria, titulo, nombre_archivo, mime, tamano, contenido, registrado_por, registrado_en)
SELECT id, paciente_id, 'CONSENTIMIENTO', left('Consentimiento: ' || tipo, 150), left(nombre_adjunto, 150), mime,
       octet_length(contenido), contenido, registrado_por, registrado_en
FROM consentimiento;
UPDATE consentimiento SET adjunto_id = id;
ALTER TABLE consentimiento
  ALTER COLUMN adjunto_id SET NOT NULL,
  DROP COLUMN nombre_adjunto,
  DROP COLUMN mime,
  DROP COLUMN contenido;

-- El recurso `consentimientos` pasa a ser `adjuntos` (mismos roles y alcances; editable desde la interfaz).
UPDATE permiso SET recurso = 'adjuntos' WHERE recurso = 'consentimientos';

-- Down Migration
UPDATE permiso SET recurso = 'consentimientos' WHERE recurso = 'adjuntos';
ALTER TABLE consentimiento
  ADD COLUMN nombre_adjunto text,
  ADD COLUMN mime text,
  ADD COLUMN contenido bytea;
UPDATE consentimiento c
SET nombre_adjunto = a.nombre_archivo, mime = a.mime, contenido = a.contenido
FROM adjunto a
WHERE a.id = c.adjunto_id;
-- Los consentimientos con archivos de tipos que la versión anterior no admitía no se pueden volver atrás.
ALTER TABLE consentimiento
  ALTER COLUMN nombre_adjunto SET NOT NULL,
  ALTER COLUMN mime SET NOT NULL,
  ALTER COLUMN contenido SET NOT NULL,
  ADD CHECK (mime IN ('application/pdf', 'image/png', 'image/jpeg')),
  ADD CHECK (octet_length(contenido) BETWEEN 1 AND 5242880),
  DROP COLUMN adjunto_id;
DROP TABLE adjunto;
