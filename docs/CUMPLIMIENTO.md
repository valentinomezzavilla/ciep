# CUMPLIMIENTO

Este documento lista las **medidas técnicas** del sistema relacionadas con la normativa argentina de referencia. **No afirma que el sistema cumpla la ley.** Lo que necesita validación del asesor legal o del contador de CIEP está marcado con ⚖ (legal) o 🧮 (contable).

Se completa al cerrar cada fase. Estado actual: esqueleto de la Etapa 0 (2026-11-30); ninguna medida está implementada todavía.

## Normas de referencia

| Norma | Tema |
| --- | --- |
| Ley 25.326 | Protección de datos personales |
| Ley 26.529 | Derechos del paciente e historia clínica |
| Ley 26.657 | Salud mental |
| ARCA | Facturación electrónica (desde la Fase 4) |

## Medidas técnicas previstas en la Fase 1

| Tema | Medida prevista | Etapa | Estado | Validación |
| --- | --- | --- | --- | --- |
| Datos sensibles | Clasificación de datos en cuatro niveles; lo clínico solo en la ficha | 2 a 6 | Pendiente | ⚖ |
| Acceso | Permisos por rol, portal y vínculo, validados en el servidor | 2 | Pendiente | |
| Segundo factor | TOTP obligatorio para Administrador y Dirección | 2 | Pendiente | |
| Auditoría | Registro de solo agregado de accesos, cambios, exportaciones y accesos de emergencia | 2 | Pendiente | |
| Integridad | Borrado lógico y versionado de lo clínico; sin eliminación física | 3 a 6 | Pendiente | |
| Consentimiento | Registro de consentimientos con fecha, responsable y adjunto | 3, 4 | Pendiente | ⚖ formato y contenido |
| Conservación de la historia clínica | El sistema no borra; el plazo mínimo de conservación lo define CIEP | 6 | **Abierto (P6)** | ⚖ |
| Acceso del paciente o su responsable a su historia | Exportación a PDF con auditoría; el procedimiento lo define CIEP | 6 | **Abierto (P6)** | ⚖ |
| Registro de la base de datos | Revisar la inscripción ante la autoridad de aplicación (Ley 25.326) | Cierre | **Abierto** | ⚖ |
| Cifrado | HTTPS en tránsito; adjuntos cifrados en la aplicación; cifrado de disco y de copias | 1, 6, 9 | Pendiente | |
| Minimización | Listados con identificación mínima; sin contenido clínico en logs ni mensajes | Todas | Pendiente | |
| Sesión | Expira a los 30 minutos de inactividad; cierre remoto | 1 | Pendiente | |
| Respaldo | Volcado diario, copia fuera del servidor, restauración probada | 9 | Pendiente | |
| Monitoreo | `/health`, logs estructurados sin datos personales, alerta documentada | 1, 9 | Pendiente | |
| Datos de prueba | Solo datos ficticios en desarrollo y pruebas | Todas | Pendiente | |

## Fases siguientes

Las medidas de las Fases 2 a 4 (cesión de datos a instituciones, WhatsApp como canal de terceros, portal de familias, facturación electrónica y credenciales de ARCA) se agregan al activar cada fase. Los puntos de ARCA y de comprobantes requieren validación 🧮.
