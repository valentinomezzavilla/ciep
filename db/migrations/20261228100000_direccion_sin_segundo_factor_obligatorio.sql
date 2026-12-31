-- Up Migration
-- Decisión del usuario (2026-12-28, D-059): Dirección ingresa solo con correo y contraseña, como el
-- resto. Cambia A10 del prompt maestro. Se puede volver a exigir desde Roles. Quien ya lo activó lo
-- sigue usando hasta que un Administrador se lo reinicie desde Usuarios.

UPDATE rol SET requiere_2fa = false WHERE codigo = 'DIRECCION';

COMMENT ON COLUMN rol.requiere_2fa IS 'A10: TOTP obligatorio. Opcional por rol desde D-053 y D-059; se exige desde Roles.';

-- Down Migration

UPDATE rol SET requiere_2fa = true WHERE codigo = 'DIRECCION';

COMMENT ON COLUMN rol.requiere_2fa IS 'A10: TOTP obligatorio (siempre en Dirección; el Administrador desde D-053 es opcional).';
