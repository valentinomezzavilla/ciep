# Faltantes · decisiones que conviene mirar

Cuando el usuario pregunta **"qué falta"** o **"qué quedó pendiente"**, la respuesta es el contenido de este archivo (decisiones abiertas que conviene revisar). El detalle técnico de pendientes y deuda está en `docs/PROGRESO.md`. Se actualiza al cerrar cada etapa.

Última actualización: 2026-12-14 (cierre de la Etapa 7, D-049).

## Decisiones que conviene que mires

1. **D-029 · Administrador con todos los permisos (incluido lo clínico).** Decidido por el usuario el 2026-12-01; A1 del prompt maestro y la sección 11 ya lo reflejan. Conviene que CIEP limite cuántas personas tienen ese rol y confirme P1.
2. **D-032 resuelta en Etapa 4:** el Profesional ve solo pacientes con asignación vigente. Finalizarla o cerrar la admisión corta el acceso; sin asignaciones la lista sigue vacía.
3. **D-045 · Profesional Líder y Recepción.** Coordinación desapareció: el Profesional Líder ve y edita todo (también lo clínico) de los pacientes de los equipos que lidera, y Dirección (dos personas) solo lee. Un paciente sin asignación solo lo ven Recepción, Dirección y Administrador hasta que lo asignan. Conviene confirmar con CIEP que cada equipo tenga un líder cargado.
4. **D-033 · Coberturas simultáneas:** confirmado por el usuario (D-046) e implementado en la Etapa 5: con más de una vigente se elige al agendar, y el turno guarda una copia completa de la cobertura usada (A6).
5. **Etapa 4:** validar con CIEP los tipos de consentimiento requeridos (provisorio: Tratamiento), su contenido y aceptación con asesor legal. Adjuntos cifrados en la aplicación desde la Etapa 6 (D-048); igual, no usar datos reales hasta la Etapa 9. Equipos con líder y sin jerarquías hasta la Etapa 8. El plan inicial lo carga un profesional asignado, su Líder o el Administrador; no Recepción.
6. **D-043/D-045 · Adjuntar otros.** Todos los roles cargan adjuntos administrativos (Profesional y Líder, de sus pacientes); archivan Recepción, Dirección y Administrador. Los clínicos los cargan el Profesional y el Líder de sus pacientes. Se cambia desde Roles sin tocar código. Los archivos (hasta 20 MB) siguen en la base, ahora cifrados en la aplicación (D-048); el tamaño de la base y de los respaldos se revisa en la Etapa 9.
7. **D-047 · CU-08 contra la matriz:** CU-08 dice que el Profesional reprograma **o cancela**, pero la matriz (D-045) le da agenda "ver, crear, editar (propio)" sin "archivar": hoy reprograma pero no cancela; cancelan Recepción, el Líder (su equipo) y el Administrador. Si querés que el Profesional cancele sus turnos, se habilita desde **Roles** (agenda → archivar, propio) sin tocar código.
8. **D-047 · Cerrar una admisión no cancela los turnos futuros.** Si un paciente pasa a alta, baja o derivación (también la **baja por abandono** desde una alerta), sus turnos siguen agendados hasta que alguien los cancele. Se dejó así (lo más simple). Opciones: avisar al cerrar, o cancelarlos solos con origen "centro". Decime si preferís otra.
9. **D-049 · Turnos de días pasados sin cerrar (resuelto en la Etapa 7).** Un turno de un día pasado que quedó sin cerrar se finaliza después con **Registrar que asistió**; la ausencia se registra como antes.
10. **Valores de la agenda (D-011, D-046):** horario de la sede (lunes a viernes 8 a 20, sábado 9 a 13), intervalo de 15 minutos, duraciones (individual 45, taller 90 con cupo 12, evaluación 60) y consultorios son ficticios: se cambian desde **Configuración** y **Consultorios**. El enlace de Meet se pega a mano; la integración con un calendario sigue sin hacerse (D-046 #6).
11. **D-046 · Pendientes de CIEP o del usuario para etapas futuras:** nombre visible ("CIEP Camenas"), dominio y SMTP (cuando se compre el dominio), destino del respaldo externo (recomendación: S3 compatible con cifrado previo y bloqueo de objetos; transferencia internacional a revisar con asesor legal) y valores reales del módulo "Configuración" (horarios, consultorios, lugares de talleres, umbrales).
12. **D-048 · Quién escribe en el historial.** Escribe quien tiene una ficha profesional vinculada a su usuario y el paciente en su caseload. Un tallerista que atiende un taller sin tener asignado al paciente no puede cargar su evolutiva: hay que asignarlo (o al equipo) o cambiar el alcance desde **Roles**. El Líder y el Administrador leen todo lo de su alcance, pero solo editan lo que escribieron ellos.
13. **D-048 · Integrantes de un mismo equipo.** RN-15 dice "sus pacientes y los de su equipo". Hoy solo el Líder ve los pacientes de los integrantes de sus equipos; un Profesional ve los suyos. Los equipos completos llegan en la Etapa 8: conviene definir ahí si los integrantes se ven entre sí.
14. **D-048/D-049 · Acceso de emergencia.** Dura lo que diga **Configuración** (provisorio: 120 minutos), es de solo lectura y no exporta. Desde la Etapa 7 avisa en la app al Líder de los equipos del paciente; si el paciente no tiene equipo con Líder, a quienes ven la auditoría (Administrador y Dirección).
15. **D-048 · Custodia de la clave clínica.** `CLINICAL_ENCRYPTION_KEY` cifra todo lo clínico. Si se pierde, lo clínico no se puede leer, ni desde los respaldos. Antes de usar datos reales hay que generar una propia (`openssl rand -base64 32`) y guardarla en un lugar seguro, aparte del servidor y de los respaldos de la base. La rotación de la clave no está implementada (el formato la prevé).
16. **D-049 · Umbrales de las alertas (P2).** Las reglas iniciales ("Tres faltas seguidas" y "Un mes sin asistir") son provisorias: CIEP tiene que decir cuántas faltas o días son riesgo y si varía por especialidad (hoy las reglas son iguales para todos). Se cambian desde **Alertas → Reglas**. Los días sin asistir no descuentan las licencias del profesional (las faltas sí): si un profesional se toma un mes, sus pacientes pueden abrir esa alerta y se cierra "sin efecto".
17. **D-049 · Notificación de alertas (D-046 #2).** Pediste que el aviso se viera en el panel del paciente y no como notificación en el inicio; el prompt maestro pide alerta **y** notificación (RF-53). Quedó así: la alerta se ve en la ficha y en **Alertas**, no en el inicio, y además llega a la campanita del profesional y su Líder. Si no la querés, se apaga en **Configuración → Alertas**.
18. **D-049 · Gestiones de alertas.** El resultado se guarda cifrado y la consulta se audita. Quién gestiona y quién cierra sigue la matriz: el Profesional registra gestiones; el Líder (su equipo) y el Administrador cierran o dan de baja por abandono. Se cambia desde **Roles**.

## Resueltas

- **D-022 (cadena de hashes):** el usuario decidió no implementarla por ahora (D-046).
- **D-031 (auditar cada apertura de ficha):** se mantiene (D-046).
- **Matriz de la sección 11:** archivar pacientes lo pueden todos los roles dentro de su alcance; el Profesional ve solo datos básicos de los demás profesionales; `financiadores` queda (D-045).

- **D-025 (regla del rol propio):** el usuario decidió el 2026-12-01 que quien tenga rol Administrador puede editar esos roles. Eliminada en D-029.

Detalle en `docs/DECISIONES.md` (D-021 a D-049).
