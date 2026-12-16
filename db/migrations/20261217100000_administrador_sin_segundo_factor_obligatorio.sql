-- Up Migration
-- Decisión del usuario (2026-12-16, D-053): el Administrador ingresa solo con correo y contraseña.
-- Cambia A10 del prompt maestro para este rol; Dirección lo sigue exigiendo. Se puede volver a exigir
-- desde Roles. Quien ya lo activó por su cuenta lo sigue usando hasta que otro Administrador se lo
-- reinicie desde Usuarios.

UPDATE rol SET requiere_2fa = false WHERE codigo = 'ADMINISTRADOR';

COMMENT ON COLUMN rol.requiere_2fa IS 'A10: TOTP obligatorio (siempre en Dirección; el Administrador desde D-053 es opcional).';

-- Down Migration

UPDATE rol SET requiere_2fa = true WHERE codigo = 'ADMINISTRADOR';

COMMENT ON COLUMN rol.requiere_2fa IS 'A10: TOTP obligatorio. Se hace cumplir desde la Etapa 2.';
