# Monitoreo y aviso de caídas (A11, D-046 #7, D-051)

El sistema no manda alertas por su cuenta cuando se cae: un sistema caído no avisa. El aviso lo da
un **servicio externo** que consulta al sistema desde afuera. Esto es lo que hay que configurar y lo
que ya hace el sistema.

## Lo que ya hace el sistema

| Pieza                     | Qué hace                                                                                                                                             |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /health`             | Responde `{"estado":"ok","base":"ok"}` con 200 si la API y la base andan; 503 si la base no responde. No devuelve datos de pacientes ni de usuarios. |
| Healthcheck de Docker     | El contenedor `api` se marca `unhealthy` si `/health` falla; `web` arranca solo cuando la API está sana.                                             |
| `restart: unless-stopped` | `db`, `api` y `web` se reinician solos si el proceso cae o si se reinicia el servidor.                                                               |
| Logs con tope             | Cada contenedor guarda hasta 5 archivos de 10 MB (`x-logs` en `docker-compose.prod.yml`): los logs no llenan el disco.                               |
| Logs sin datos personales | La API registra con pino sin datos clínicos ni personales; Caddy no guarda log de accesos.                                                           |
| `RESPALDO_PING_URL`       | El respaldo avisa a un monitor de tareas al empezar, al terminar bien y si falla (`/start`, URL sola, `/fail`).                                      |

## Lo que hay que configurar al instalar

1. **Monitor de disponibilidad** (por ejemplo UptimeRobot, Better Stack o Healthchecks con chequeo
   HTTP; todos tienen plan gratuito):
   - URL: `https://DOMINIO/health`, cada 1 a 5 minutos.
   - Condición de caída: código distinto de 200, o que la respuesta no contenga `"base":"ok"`.
   - Avisar tras 2 fallas seguidas, por correo y, si el servicio lo permite, por SMS o aplicación,
     a por lo menos dos personas (VM Software Solutions y un responsable de CIEP).
   - El mismo monitor avisa si el certificado HTTPS está por vencer (Caddy lo renueva solo; si no
     pudo, hay que mirar el DNS o el puerto 80).
2. **Monitor del respaldo** (Healthchecks u otro con "cron job monitoring"): crear un chequeo que
   espere un ping cada 12 horas con 2 horas de gracia y poner su URL en `RESPALDO_PING_URL`. Avisa si
   un respaldo falla **o si deja de correr** (por ejemplo, si se borró el cron).
3. **Espacio en disco**: agregar al cron del servidor (ver `docs/DESPLIEGUE.md`) el chequeo de
   abajo, que avisa al mismo monitor de tareas cuando el disco pasa el 85 %:

   ```bash
   # /etc/cron.d/ciep-disco: cada hora
   0 * * * * root uso=$(df --output=pcent / | tail -1 | tr -dc 0-9); [ "$uso" -lt 85 ] && curl -fsS -m 10 https://hc-ping.com/<UUID-DISCO> >/dev/null || curl -fsS -m 10 https://hc-ping.com/<UUID-DISCO>/fail >/dev/null
   ```

## Qué hacer ante un aviso

| Aviso                  | Primer paso                                                                                                                               |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `/health` no responde  | `docker compose -f docker-compose.prod.yml ps` y `… logs --tail 100 api web`. Si el servidor no responde, revisar el panel de Hostinger.  |
| `"base":"error"` (503) | `… logs --tail 100 db`; revisar espacio en disco (`df -h`).                                                                               |
| Respaldo falló         | `docker compose -f docker-compose.prod.yml --profile respaldo run --rm respaldo` a mano y leer el error (credenciales del bucket, disco). |
| Disco al 85 %          | `docker system df`; borrar imágenes viejas con `docker image prune`; revisar `RESPALDO_DIAS_LOCAL`.                                       |

Los pasos completos de instalación, respaldo y restauración están en `docs/DESPLIEGUE.md`.
