-- Up Migration
INSERT INTO configuracion(clave,valor,descripcion) VALUES
 ('admision_consentimientos_requeridos','["TRATAMIENTO"]'::jsonb,'Tipos de consentimiento requeridos al ingreso. Lista provisoria a validar con CIEP.');

-- Down Migration
DELETE FROM configuracion WHERE clave='admision_consentimientos_requeridos';
