-- Fase 2 · D1 (D-055). Todo profesional que trabaja en el DAI ("DAI" o "Centro y DAI") tiene perfil DAI,
-- así aparece en el directorio aunque se haya cargado en la Fase 1 o desde la pantalla del Centro.
-- Aditiva: no cambia datos existentes de la Fase 1, solo suma perfiles vacíos.

-- Up Migration

INSERT INTO perfil_dai (profesional_id)
SELECT persona_id FROM profesional WHERE tipo IN ('DAI', 'AMBOS')
ON CONFLICT (profesional_id) DO NOTHING;

CREATE FUNCTION perfil_dai_automatico() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO perfil_dai (profesional_id) VALUES (NEW.persona_id)
  ON CONFLICT (profesional_id) DO NOTHING;
  RETURN NULL;
END;
$$;
COMMENT ON FUNCTION perfil_dai_automatico() IS
  'D-055: crea el perfil DAI vacío cuando un profesional pasa a trabajar en el DAI. Si vuelve a "Centro", el perfil queda y el directorio lo muestra inactivo.';

CREATE TRIGGER profesional_perfil_dai
AFTER INSERT OR UPDATE OF tipo ON profesional
FOR EACH ROW WHEN (NEW.tipo IN ('DAI', 'AMBOS'))
EXECUTE FUNCTION perfil_dai_automatico();

-- Down Migration

DROP TRIGGER profesional_perfil_dai ON profesional;
DROP FUNCTION perfil_dai_automatico();
-- Los perfiles creados quedan: los quita el Down de 20261222100000 junto con la tabla.
