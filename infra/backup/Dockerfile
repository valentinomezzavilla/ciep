# Imagen de respaldo (RNF-08, D-051): pg_dump 16, age (cifrado) y rclone (copia fuera del servidor).
# Se usa con: docker compose -f docker-compose.prod.yml --profile respaldo run --rm respaldo
FROM ubuntu:24.04

# Detrás de un proxy con certificado propio (opcional, solo para compilar): --secret id=ca,src=ca.crt
RUN --mount=type=secret,id=ca,mode=0444 \
    set -e; \
    if [ -f /run/secrets/ca ]; then \
      sed -i 's#http://#https://#' /etc/apt/sources.list.d/ubuntu.sources; \
      echo 'Acquire::https::CAInfo "/run/secrets/ca";' > /etc/apt/apt.conf.d/99ca; \
    fi; \
    apt-get update; \
    apt-get install -y --no-install-recommends postgresql-client-16 age rclone ca-certificates curl; \
    rm -f /etc/apt/apt.conf.d/99ca; \
    rm -rf /var/lib/apt/lists/*; \
    useradd --system --uid 10001 --home-dir /respaldos respaldo; \
    mkdir -p /respaldos; chown respaldo /respaldos

COPY --chmod=755 respaldo.sh restaurar.sh probar-restauracion.sh /usr/local/bin/
USER respaldo
WORKDIR /respaldos
ENTRYPOINT ["respaldo.sh"]
