# Faltantes · decisiones que conviene mirar

Cuando el usuario pregunta **"qué falta"** o **"qué quedó pendiente"**, la respuesta es el contenido de este archivo (decisiones abiertas que conviene revisar). El detalle técnico de pendientes y deuda está en `docs/PROGRESO.md`. Se actualiza al cerrar cada etapa.

Última actualización: 2026-12-11 (roles D-045 y respuestas del usuario D-046).

## Decisiones que conviene que mires

1. **D-029 · Administrador con todos los permisos (incluido lo clínico).** Decidido por el usuario el 2026-12-01; A1 del prompt maestro y la sección 11 ya lo reflejan. Conviene que CIEP limite cuántas personas tienen ese rol y confirme P1.
2. **D-032 resuelta en Etapa 4:** el Profesional ve solo pacientes con asignación vigente. Finalizarla o cerrar la admisión corta el acceso; sin asignaciones la lista sigue vacía.
3. **D-045 · Profesional Líder y Recepción.** Coordinación desapareció: el Profesional Líder ve y edita todo (también lo clínico) de los pacientes de los equipos que lidera, y Dirección (dos personas) solo lee. Un paciente sin asignación solo lo ven Recepción, Dirección y Administrador hasta que lo asignan. Conviene confirmar con CIEP que cada equipo tenga un líder cargado.
4. **D-033 · Coberturas simultáneas:** confirmado por el usuario (D-046); cada turno guardará la cobertura completa usada (Etapa 5, A6).
5. **Etapa 4:** validar con CIEP los tipos de consentimiento requeridos (provisorio: Tratamiento), su contenido y aceptación con asesor legal. Adjuntos cifrados en la aplicación pendientes de Etapa 6; no usar datos reales. Equipos con líder y sin jerarquías hasta la Etapa 8. El plan inicial lo carga un profesional asignado, su Líder o el Administrador; no Recepción.
6. **D-043/D-045 · Adjuntar otros.** Todos los roles cargan adjuntos administrativos (Profesional y Líder, de sus pacientes); archivan Recepción, Dirección y Administrador. Los clínicos los cargan el Profesional y el Líder de sus pacientes. Se cambia desde Roles sin tocar código. Los archivos (hasta 20 MB) siguen en la base y sin cifrar en la aplicación: revisar en las Etapas 6 y 9.

7. **D-046 · Pendientes de CIEP o del usuario para etapas futuras:** nombre visible ("CIEP Camenas"), dominio y SMTP (cuando se compre el dominio), destino del respaldo externo (recomendación: S3 compatible con cifrado previo y bloqueo de objetos; transferencia internacional a revisar con asesor legal) y valores reales del módulo "Configuración" (horarios, consultorios, lugares de talleres, umbrales).

## Resueltas

- **D-022 (cadena de hashes):** el usuario decidió no implementarla por ahora (D-046).
- **D-031 (auditar cada apertura de ficha):** se mantiene (D-046).
- **Matriz de la sección 11:** archivar pacientes lo pueden todos los roles dentro de su alcance; el Profesional ve solo datos básicos de los demás profesionales; `financiadores` queda (D-045).

- **D-025 (regla del rol propio):** el usuario decidió el 2026-12-01 que quien tenga rol Administrador puede editar esos roles. Eliminada en D-029.

Detalle en `docs/DECISIONES.md` (D-021 a D-046).
