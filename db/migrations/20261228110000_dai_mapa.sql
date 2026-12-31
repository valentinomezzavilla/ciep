-- Up Migration
-- Fase 2 · Mapa de DAI e instituciones (pedido del usuario, 2026-12-28, D-060).
-- `direccion` es el texto que se buscó: el punto vale solo mientras coincida con el domicilio actual,
-- así un cambio de domicilio lo invalida sin tocar los módulos que editan personas o instituciones.
CREATE TABLE ubicacion_mapa (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institucion_id  uuid UNIQUE REFERENCES institucion (id),
  profesional_id  uuid UNIQUE REFERENCES perfil_dai (profesional_id),
  direccion       text NOT NULL,
  latitud         double precision CHECK (latitud BETWEEN -90 AND 90),
  longitud        double precision CHECK (longitud BETWEEN -180 AND 180),
  precision_punto text NOT NULL
                    CHECK (precision_punto IN ('EXACTA', 'APROXIMADA', 'MANUAL', 'SIN_RESULTADO')),
  actualizada_en  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ubicacion_mapa_de_uno CHECK (num_nonnulls(institucion_id, profesional_id) = 1),
  CONSTRAINT ubicacion_mapa_punto CHECK (
    (precision_punto = 'SIN_RESULTADO') = (latitud IS NULL) AND (latitud IS NULL) = (longitud IS NULL))
);
REVOKE DELETE, TRUNCATE ON ubicacion_mapa FROM ciep_app;

INSERT INTO permiso (recurso, accion) VALUES ('dai_mapa', 'ver'), ('dai_mapa', 'editar');

-- El mapa es de Dirección (y del Administrador, que tiene todo: D-029). Dirección pasa a ver el
-- domicilio de los DAI, que el mapa muestra (cambia RN-D15).
INSERT INTO rol_permiso (rol_id, permiso_id, alcance)
SELECT r.id, p.id, 'todos'
FROM rol r JOIN permiso p ON p.recurso = 'dai_mapa'
  OR (r.codigo = 'DIRECCION' AND p.recurso = 'dai_domicilio')
WHERE r.codigo IN ('ADMINISTRADOR', 'DIRECCION')
ON CONFLICT (rol_id, permiso_id) DO UPDATE SET alcance = 'todos';

-- Down Migration
DELETE FROM rol_permiso WHERE permiso_id IN (SELECT id FROM permiso WHERE recurso = 'dai_mapa')
  OR (rol_id = (SELECT id FROM rol WHERE codigo = 'DIRECCION')
      AND permiso_id IN (SELECT id FROM permiso WHERE recurso = 'dai_domicilio'));
DELETE FROM permiso WHERE recurso = 'dai_mapa';
DROP TABLE ubicacion_mapa;
