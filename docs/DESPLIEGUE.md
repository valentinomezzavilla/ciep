# Despliegue en producción, respaldo y restauración (Etapa 9, D-051)

> ¿Con **Coolify**? Seguí `docs/COOLIFY.md` (D-052). Esta guía es la instalación sin panel; las
> secciones de claves (§2) y del bucket (§4) valen para las dos.

Guía para instalar CIEP en el VPS de Hostinger con Docker Compose y Caddy (HTTPS), dejar los
respaldos funcionando y restaurarlos. Probada de punta a punta en un entorno de prueba el
2026-12-14 (ver "Cierre de la Etapa 9" en `PROGRESO.md`). Los valores entre `<…>` se reemplazan.

> Los secretos (contraseñas, claves, credenciales del bucket, SMTP) van **solo** en el archivo `.env`
> del servidor. No se mandan por chat ni por correo y no se suben al repositorio.

## 0. Antes de empezar (lo decide o consigue CIEP)

| Qué                       | Para qué                                                                                   |
| ------------------------- | ------------------------------------------------------------------------------------------ |
| VPS Ubuntu 24.04, 2 GB+   | Servidor. 2 vCPU y 4 GB recomendados; 40 GB de disco o más.                                  |
| Dominio o subdominio      | Por ejemplo `sistema.ciep.com.ar`, con un registro **A** apuntando a la IP del VPS.          |
| Cuenta de correo SMTP     | Invitaciones y recuperación de contraseña.                                                  |
| Bucket S3 compatible      | Copia de los respaldos fuera del servidor (ver §4). Ver `faltantes.md` por la cuestión legal. |
| Monitor externo           | Aviso si el sistema se cae (ver `infra/monitoring/README.md`).                              |
| Gestor de contraseñas     | Guardar la clave clínica y la clave privada de respaldo **fuera** del servidor.              |

## 1. Preparar el servidor

```bash
apt-get update && apt-get -y upgrade
apt-get install -y ca-certificates curl git ufw unattended-upgrades
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp && ufw --force enable
```

Docker desde el repositorio oficial (https://docs.docker.com/engine/install/ubuntu/):

```bash
curl -fsSL https://get.docker.com | sh
```

Recomendado: entrar por SSH solo con clave (`PasswordAuthentication no` en `/etc/ssh/sshd_config`).
La base de datos **no** expone puertos: solo la ven los contenedores por la red interna.

## 2. Código y configuración

```bash
git clone <url-del-repositorio> /opt/ciep && cd /opt/ciep
cp .env.produccion.example .env && chmod 600 .env
```

Completar `.env` siguiendo los comentarios del archivo. Comandos para generar los secretos:

```bash
openssl rand -hex 24      # POSTGRES_PASSWORD y APP_DB_PASSWORD (cada uno el suyo)
openssl rand -base64 32   # TOTP_ENCRYPTION_KEY y CLINICAL_ENCRYPTION_KEY (distintas)
```

**Clave de respaldo** (en una computadora de CIEP, no en el servidor):

```bash
age-keygen -o clave-respaldo-ciep.txt   # imprime "Public key: age1…"
```

La línea `age1…` va en `RESPALDO_AGE_DESTINATARIO`. El archivo `clave-respaldo-ciep.txt` es la clave
**privada**: se guarda en el gestor de contraseñas y en un segundo lugar seguro. El servidor solo
tiene la pública, así que puede cifrar respaldos pero **no leerlos**: si alguien entra al servidor o
al bucket, los respaldos le sirven de nada.

**Custodia de claves** (sin ellas los datos no se recuperan):

| Clave                     | Dónde vive                     | Copia obligatoria                          |
| ------------------------- | ------------------------------ | ------------------------------------------ |
| `CLINICAL_ENCRYPTION_KEY` | `.env` del servidor            | Gestor de contraseñas de CIEP              |
| Clave privada de age      | **Nunca** en el servidor       | Gestor de contraseñas + segundo resguardo  |
| `TOTP_ENCRYPTION_KEY`     | `.env` del servidor            | Gestor (si se pierde, cada usuario reconfigura su TOTP) |
| Contraseñas de la base    | `.env` del servidor            | Gestor (se pueden regenerar)               |

El respaldo de la base **no** contiene `.env`: para leer el historial de un respaldo hace falta la
misma `CLINICAL_ENCRYPTION_KEY` de cuando se hizo.

## 3. Primer arranque

```bash
cd /opt/ciep
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml ps        # db, api (healthy) y web arriba; migrate "Exited (0)"
curl -fsS https://<dominio>/health                  # {"estado":"ok","base":"ok"}
```

`migrate` corre en cada `up`: aplica migraciones, crea o actualiza el usuario `ciep_api` (sin permiso
sobre la auditoría) y cifra lo clínico heredado si lo hubiera. Caddy saca el certificado de Let's
Encrypt solo (necesita el DNS apuntando y los puertos 80 y 443 abiertos).

**Primer Administrador** (una sola vez; imprime un enlace de invitación válido por 72 horas):

```bash
docker compose -f docker-compose.prod.yml run --rm migrate npm run --silent db:crear-admin -- --correo <correo> --nombre <nombre> --apellido <apellido>
```

Con el enlace, la persona define su contraseña (el segundo factor del Administrador es opcional, D-053). Si el
enlace vence, el mismo comando lo vuelve a emitir mientras la cuenta siga pendiente. Desde ahí, los
demás usuarios se crean desde **Usuarios** en la interfaz. El sistema arranca **sin datos**: el seed
ficticio no se carga en producción.

## 4. Respaldos (RNF-08)

Qué hace `infra/backup/respaldo.sh` en cada corrida: `pg_dump` en formato comprimido, cifrado con
la clave pública de age, archivo `ciep-<fecha>.dump.age` en el volumen `respaldos`, copia al bucket
con `rclone --immutable` (nunca reemplaza un archivo existente), borra las copias **locales** de más de
`RESPALDO_DIAS_LOCAL` días y avisa a `RESPALDO_PING_URL`.

**Bucket** (Backblaze B2, Wasabi, AWS S3 u otro compatible):

1. Crear el bucket **con bloqueo de objetos** (object lock) activado y retención por defecto de 30 días
   en modo _governance_ o _compliance_.
2. Regla de ciclo de vida: conservar 30 días de copias diarias y una copia por mes durante 12 meses
   (si el proveedor no distingue, retener 365 días).
3. Credencial de aplicación limitada a ese bucket con permiso de **listar y escribir, sin borrar**.
   Va en `RESPALDO_S3_ACCESS_KEY` y `RESPALDO_S3_SECRET_KEY`; `RESPALDO_REMOTO=remoto:<bucket>/ciep`.

Probar a mano y programar dos veces por día (D-046 #7):

```bash
docker compose -f docker-compose.prod.yml --profile respaldo run --rm respaldo
cat > /etc/cron.d/ciep-respaldo <<'EOF'
15 3,13 * * * root cd /opt/ciep && docker compose -f docker-compose.prod.yml --profile respaldo run --rm -T respaldo >> /var/log/ciep-respaldo.log 2>&1
EOF
```

(Horario del servidor en UTC: 3:15 y 13:15 UTC son 0:15 y 10:15 en Córdoba.)

## 5. Restaurar

La restauración necesita la clave privada de age. Se copia al servidor **solo** para esto, legible
por el usuario del contenedor (uid 10001), y se borra al terminar.

```bash
install -m 0400 -o 10001 -g 10001 /dev/stdin /root/identidad-age.txt   # pegar la clave y Ctrl-D
```

**Prueba de restauración** (no toca la base en uso; restaura en una base aparte, compara filas por
tabla, permisos y triggers contra la base actual, y la borra). Hacerla **cada tres meses** y anotar
el resultado:

```bash
docker compose -f docker-compose.prod.yml --profile respaldo run --rm -T \
  -v /root/identidad-age.txt:/clave/identidad.txt:ro -e RESPALDO_AGE_IDENTIDAD=/clave/identidad.txt \
  --entrypoint probar-restauracion.sh respaldo
# prueba de restauración: OK (ciep-…dump.age: 52 tablas, … filas, 11 triggers y los permisos iguales a ciep)
```

Sin argumentos usa el respaldo local más reciente; se le puede pasar `/respaldos/<archivo>`. Las
diferencias de filas son normales si hubo actividad después del respaldo; las de permisos o triggers
no lo son.

**Recuperación ante desastre** (servidor nuevo):

1. Pasos 1 y 2 en el servidor nuevo, con **la misma** `CLINICAL_ENCRYPTION_KEY` y `TOTP_ENCRYPTION_KEY`.
2. Traer el respaldo del bucket al volumen y levantar solo la base:

   ```bash
   docker compose -f docker-compose.prod.yml up -d db
   docker compose -f docker-compose.prod.yml --profile respaldo run --rm -T --entrypoint rclone respaldo copy remoto:<bucket>/ciep/<archivo> /respaldos/
   ```

3. Restaurar y completar:

   ```bash
   docker compose -f docker-compose.prod.yml --profile respaldo run --rm -T \
     -v /root/identidad-age.txt:/clave/identidad.txt:ro -e RESPALDO_AGE_IDENTIDAD=/clave/identidad.txt \
     --entrypoint restaurar.sh respaldo /respaldos/<archivo> ciep
   docker compose -f docker-compose.prod.yml up -d --build   # migrate recrea ciep_api con su contraseña
   rm /root/identidad-age.txt
   ```

4. Apuntar el DNS al servidor nuevo y verificar `/health` y el ingreso.

## 6. Actualizar a una versión nueva

```bash
cd /opt/ciep
docker compose -f docker-compose.prod.yml --profile respaldo run --rm -T respaldo   # respaldo antes
git pull
docker compose -f docker-compose.prod.yml up -d --build
docker image prune -f
```

Las migraciones son aditivas (AD-10): una versión nueva no borra datos. Si algo falla, volver al commit
anterior con `git checkout <commit>` y `up -d --build`; si la migración ya había corrido, restaurar el
respaldo del paso 1.

## 7. Seguridad del despliegue (RNF-01, RNF-03)

- HTTPS obligatorio: Caddy redirige HTTP a HTTPS y envía HSTS (1 año), CSP sin `unsafe-eval` ni
  scripts en línea, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`.
- Cookie de sesión `Secure`, `HttpOnly`, `SameSite=Lax`, con CSRF; la API confía solo en el proxy
  propio (`TRUST_PROXY=1`) para tomar la IP real que se audita.
- La base no tiene puertos publicados; la API usa un usuario sin permiso de modificar la auditoría.
- Caddy no guarda log de accesos y la API no registra datos clínicos ni personales.
- Las exportaciones (CSV, PDF) se auditan y se envían con `Cache-Control: no-store`.
- Mantener el sistema operativo al día (`unattended-upgrades`) y actualizar las imágenes con el paso 6.

Monitoreo y aviso de caídas: `infra/monitoring/README.md`.
