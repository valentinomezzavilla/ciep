-- Up Migration
-- Fase 2 · D4 · Celular y sin conexión (RNF-D02, RNF-D03, D-058).
-- Las columnas `sin_conexion` y `hora_dispositivo` de `acompanamiento` ya existen (D3); acá solo se suma
-- el vencimiento de lo que el celular guarda sin señal (plan §6.4).
INSERT INTO configuracion (clave, valor, descripcion) VALUES
  ('dai_sin_conexion_vencimiento_horas', '12'::jsonb,
   'RNF-D02: horas que el celular conserva un registro hecho sin señal antes de descartarlo.');

-- Down Migration
DELETE FROM configuracion WHERE clave = 'dai_sin_conexion_vencimiento_horas';
