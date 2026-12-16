# Instalar CIEP con Coolify (D-052)

Alternativa a la instalación "a mano" de `docs/DESPLIEGUE.md`: Coolify (un panel que se instala en
el VPS) baja el código de GitHub, construye las imágenes, pone el HTTPS y muestra logs, terminal y
tareas programadas desde el navegador. El sistema es el mismo; cambia el archivo de Compose
(`docker-compose.coolify.yml`). Lo de `DESPLIEGUE.md` que no depende de Coolify (claves, custodia,
bucket, monitoreo) vale igual y se cita abajo.

Probado el 2026-12-15 en un entorno que imita a Coolify (proxy con HTTPS adelante, comandos por
`docker exec` como la terminal de Coolify): despliegue, primer Administrador, ingreso con segundo
factor, reportes, IP real en la auditoría, respaldo, prueba de restauración y recuperación. Los
nombres de los menús de Coolify son los de la versión 4 y pueden cambiar entre versiones.

> Quien entra al panel de Coolify puede ver las variables (también la clave clínica) y abrir una
> terminal en el servidor. Tratalo como acceso de Administrador: contraseña fuerte, **segundo factor
> activado** y la menor cantidad de cuentas posible.

## 1. Coolify en el VPS

- En Hostinger se puede elegir el VPS con la plantilla de Coolify ya instalada. Si no, en un
  Ubuntu 24.04 limpio: `curl -fsSL https://cdn.coollabs.io/coolify/install.sh | bash`
  (instrucciones oficiales: https://coolify.io/docs).
- Entrar al panel (`http://IP:8000`), crear la cuenta de administración y activar el segundo factor
  (perfil → Two-factor). Conviene darle al panel su propio dominio con HTTPS (Settings).
- Firewall: abiertos solo 22, 80 y 443 (y 8000 hasta que el panel tenga dominio).
- **Logs del proxy:** en Servers → Proxy, revisar la configuración del proxy de Coolify y, si tiene
  log de accesos (`--accesslog`), quitarlo: guardaría IPs y direcciones con ids (D-051).

## 2. DNS

Registro **A** del dominio elegido (por ejemplo `sistema.ciep.com.ar`) apuntando a la IP del VPS.

## 3. Crear la aplicación

1. **Sources** → conectar GitHub con la GitHub App de Coolify y darle acceso solo al repositorio
   `ciep` (privado).
2. **Projects** → New → **Production** → **+ New Resource** → **Private Repository (with GitHub
   App)** → elegir el repositorio y la rama (la que tenga la versión aprobada; hoy
   `claude/trusting-noether-ov4ghj`, o `main` si se fusionó).
3. **Build Pack: Docker Compose**. Base Directory `/`. Docker Compose Location
   **`/docker-compose.coolify.yml`**.
4. En **Domains for web**: `https://sistema.ciep.com.ar` (el servicio `web` escucha en el puerto 80;
   los demás servicios **sin** dominio).

## 4. Variables

**Generarlas en tu computadora** (no en el servidor ni por chat), desde la carpeta del repositorio:

```bash
bash infra/coolify/generar-variables.sh sistema.ciep.com.ar
```

Deja en `~/Desktop/ciep-instalacion` el bloque `variables-coolify.txt` (para pegar en Coolify) y la
clave **privada** de respaldo `clave-respaldo-ciep.txt` (que **no** va a Coolify). Usa `age` si está
instalado y, si no, Docker. No pisa una carpeta existente. Después de pegar: guardar en el gestor de
contraseñas la clave privada y el valor de `CLINICAL_ENCRYPTION_KEY`, y borrar la carpeta.

En **Environment Variables** de la aplicación → "Developer view", pegar el bloque. Correo y bucket
quedan vacíos hasta tenerlos (sin correo no salen invitaciones ni recuperaciones; sin bucket el
respaldo queda solo en el servidor). **No** se copian los valores de desarrollo. Desmarcar
"Build Variable" en las secretas (no hacen falta para construir).

| Variable                       | Valor                                                                     |
| ------------------------------ | ------------------------------------------------------------------------- |
| `DOMINIO`                      | `sistema.ciep.com.ar` (el mismo de Domains, sin `https://`)              |
| `POSTGRES_USER`                | `ciep`                                                                    |
| `POSTGRES_PASSWORD`            | `openssl rand -hex 24`                                                    |
| `POSTGRES_DB`                  | `ciep`                                                                    |
| `APP_DB_USER`                  | `ciep_api`                                                                |
| `APP_DB_PASSWORD`              | `openssl rand -hex 24` (otra)                                             |
| `TOTP_ENCRYPTION_KEY`          | `openssl rand -base64 32`                                                 |
| `CLINICAL_ENCRYPTION_KEY`      | `openssl rand -base64 32` (otra; **copia en el gestor de contraseñas**)  |
| `RESPALDO_AGE_DESTINATARIO`    | la clave **pública** `age1…` (`DESPLIEGUE.md` §2)                        |
| `RESPALDO_REMOTO`              | `remoto:<bucket>/ciep`                                                    |
| `RESPALDO_S3_ENDPOINT`, `RESPALDO_S3_REGION`, `RESPALDO_S3_ACCESS_KEY`, `RESPALDO_S3_SECRET_KEY`, `RESPALDO_S3_PROVEEDOR` | las del bucket (`DESPLIEGUE.md` §4) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | la cuenta de correo                         |
| `RESPALDO_PING_URL`            | opcional: monitor del respaldo (`infra/monitoring/README.md`)             |

Opcionales con valor por defecto: `SESSION_IDLE_MINUTES` (30), `SESSION_ABSOLUTE_HOURS` (12),
`LOGIN_MAX_ATTEMPTS` (5), `LOGIN_LOCK_MINUTES` (15), `RESPALDO_DIAS_LOCAL` (7), `TRUST_PROXY` (2: el
proxy de Coolify y Caddy; no cambiarlo salvo que se agregue otro proxy, como Cloudflare, adelante).

## 5. Desplegar

**Deploy**. En los logs del despliegue: `migrate` termina con "Exited (0)" (migraciones, usuario de
la API y cifrado de legado), `api` queda **healthy** y `web` arriba. Coolify saca el certificado
HTTPS solo. Verificar `https://sistema.ciep.com.ar/health` → `{"estado":"ok","base":"ok"}`.

**Primer Administrador** (una sola vez): **Terminal** → contenedor `api` →

```bash
node apps/api/dist/crear-administrador.js --correo <correo> --nombre <nombre> --apellido <apellido>
```

Imprime un enlace de invitación (72 horas, un solo uso). Si vence antes de usarlo, el mismo comando
emite otro. Al entrar pide definir la contraseña (el segundo factor del Administrador es opcional desde D-053). Los demás usuarios se crean
desde **Usuarios**. El sistema arranca sin datos (el seed ficticio no se carga).

## 6. Respaldos

**Scheduled Tasks** de la aplicación → **Add**:

- Nombre: `Respaldo`
- Comando: `respaldo.sh`
- Contenedor (Service name): `respaldo`
- Frecuencia: `15 3,13 * * *` (0:15 y 10:15 en Córdoba si el servidor está en UTC)

Probarlo con "Execute now" y mirar el resultado en la tarea. Además del aviso de Coolify si la tarea
falla (Notifications), conviene `RESPALDO_PING_URL` para enterarse también si **deja** de correr.
El bucket se configura como en `DESPLIEGUE.md` §4 (bloqueo de objetos, credenciales sin borrar).

## 7. Prueba de restauración (cada tres meses)

**Terminal** → contenedor `respaldo`:

```bash
RESPALDO_AGE_IDENTIDAD=/dev/stdin probar-restauracion.sh
```

Pegar la clave **privada** de age (las tres líneas de `clave-respaldo-ciep.txt`) y apretar
**Ctrl-D**. La clave no queda guardada en ningún lado. Resultado esperado: `prueba de restauración:
OK (… tablas, … filas, 11 triggers y los permisos iguales a ciep)`. Anotar la fecha y el resultado.

## 8. Recuperación ante desastre (servidor nuevo)

1. Coolify en el VPS nuevo, misma aplicación (§3) y **las mismas variables** (§4), sobre todo
   `CLINICAL_ENCRYPTION_KEY` y `TOTP_ENCRYPTION_KEY`. Deploy (crea una base vacía).
2. **Terminal** → contenedor `respaldo`:

   ```bash
   rclone copy remoto:<bucket>/ciep/<archivo> /respaldos/
   dropdb --force "$PGDATABASE"
   RESPALDO_AGE_IDENTIDAD=/dev/stdin restaurar.sh /respaldos/<archivo> "$PGDATABASE"
   ```

   (pegar la clave privada y Ctrl-D, como en §7).
3. **Redeploy** de la aplicación (recrea el usuario de la API y reinicia todo). Verificar `/health`
   y el ingreso, y apuntar el DNS al servidor nuevo.

## 9. Actualizar

Correr la tarea **Respaldo** ("Execute now") y después **Redeploy** (o activar el despliegue
automático al hacer push en la rama). Las migraciones son aditivas (AD-10). Si algo falla, Coolify
permite volver a un despliegue anterior (Rollback); si la migración ya había corrido, restaurar el
respaldo previo (§8, paso 2).
