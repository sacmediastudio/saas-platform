#!/bin/sh
# Ensaya las migraciones pendientes sobre una copia real de la base, en este equipo.
# Uso: sh prisma/ensayo.sh <copia.dump.age> <llave.key>
#
# La llave solo entra en un contenedor sin red, y la copia descifrada no se guarda
# en el disco: pasa directo a una base temporal que se borra al terminar.
# Solo muestra nombres de tablas, cantidades y comparaciones, ningún dato de clientes.
set -eu
set -o pipefail

[ $# -eq 2 ] && [ -f "$1" ] && [ -f "$2" ] || { echo "Uso: sh prisma/ensayo.sh <copia.dump.age> <llave.key>"; exit 1; }
absoluta() { echo "$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"; }
copia=$(absoluta "$1")
llave=$(absoluta "$2")
cd "$(dirname "$0")/.."

export CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=1
cli=node_modules/prisma/build/index.js
[ -f "$cli" ] || { echo "Faltan las dependencias (node_modules)"; exit 1; }
docker image inspect zertoo-backup-test >/dev/null 2>&1 || { echo "Falta la imagen zertoo-backup-test (o Docker no está abierto)"; exit 1; }

nombre="zertoo-ensayo-$$"
puerto="${PUERTO_ENSAYO:-55432}"
clave=$(openssl rand -hex 16)
trabajo=$(mktemp -d)
limpiar() {
  docker rm -f -v "$nombre" >/dev/null 2>&1 || true
  rm -rf "$trabajo"
}
trap limpiar EXIT
trap 'exit 130' INT TERM

fallar() { echo; echo "ENSAYO FALLIDO: $1"; exit 1; }

echo "1/6 Creando una base temporal..."
docker run -d --name "$nombre" -p "127.0.0.1:$puerto:5432" \
  -e POSTGRES_PASSWORD="$clave" -e POSTGRES_DB=ensayo \
  --entrypoint docker-entrypoint.sh zertoo-backup-test postgres >/dev/null
intentos=0
until docker exec "$nombre" pg_isready -q -h 127.0.0.1 -U postgres -d ensayo; do
  intentos=$((intentos + 1))
  [ "$intentos" -lt 60 ] || fallar "la base temporal no arrancó"
  sleep 1
done
export DATABASE_URL="postgresql://postgres:$clave@127.0.0.1:$puerto/ensayo"

echo "2/6 Abriendo la copia y restaurándola..."
docker run --rm --network none --user root \
  -v "$llave":/llave.key:ro -v "$copia":/copia.age:ro \
  --entrypoint age zertoo-backup-test --decrypt --identity /llave.key /copia.age |
  docker exec -i "$nombre" pg_restore -U postgres -d ensayo --exit-on-error --no-owner --no-privileges ||
  fallar "no se pudo abrir o restaurar la copia"

consulta() { docker exec -i "$nombre" psql -X -q -tA -F '|' -v ON_ERROR_STOP=1 -U postgres -d ensayo; }

# Por cada tabla: cantidad de filas y huella de todo su contenido.
datos() {
  consulta <<'SQL'
SELECT format('SELECT %L, count(*), coalesce(md5(string_agg(md5(t::text), %L ORDER BY md5(t::text))), %L) FROM public.%I t',
              tablename, '', '-', tablename)
FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations' ORDER BY tablename
\gexec
SQL
}

# Columnas, índices y restricciones; el primer campo es la tabla.
estructura() {
  consulta <<'SQL'
SELECT table_name, 'columna', column_name, udt_name, is_nullable, coalesce(column_default, '')
  FROM information_schema.columns WHERE table_schema = 'public'
UNION ALL
SELECT tablename, 'índice', indexname, indexdef, '', '' FROM pg_indexes WHERE schemaname = 'public'
UNION ALL
SELECT c.relname, 'restricción', k.conname, pg_get_constraintdef(k.oid), '', ''
  FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid
  WHERE k.connamespace = 'public'::regnamespace
SQL
}

# 0 = la base coincide con el esquema; 2 = hay diferencias.
comparar_esquema() {
  node "$cli" migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel "$1" --exit-code
}

datos > "$trabajo/datos.antes"
estructura > "$trabajo/estructura.antes"
cut -d'|' -f1 "$trabajo/datos.antes" > "$trabajo/tablas"
[ -s "$trabajo/tablas" ] || fallar "la copia no tiene tablas"

echo "3/6 Comparando la copia con el esquema publicado ($(git rev-parse --short origin/main))..."
git show origin/main:prisma/schema.prisma > "$trabajo/publicado.prisma"
comparar_esquema "$trabajo/publicado.prisma" ||
  fallar "la base real no coincide con el código publicado. No publicar: hay que revisar las diferencias de arriba."

echo "4/6 Aplicando las migraciones..."
inicio=$(date +%s)
node prisma/migrar.mjs || fallar "las migraciones no se aplicaron"
duracion=$(($(date +%s) - inicio))

echo "5/6 Repitiendo, como en un segundo arranque..."
node prisma/migrar.mjs > "$trabajo/segunda.log" 2>&1 || { cat "$trabajo/segunda.log"; fallar "el segundo arranque falló"; }
grep -q "No pending migrations" "$trabajo/segunda.log" || { cat "$trabajo/segunda.log"; fallar "el segundo arranque volvió a cambiar algo"; }

echo "6/6 Comprobando que no cambió nada de lo que ya existía..."
datos > "$trabajo/datos.despues"
estructura > "$trabajo/estructura.despues"

# Solo las tablas que ya existían.
anteriores() { awk -F'|' 'NR == FNR { t[$1] = 1; next } $1 in t' "$trabajo/tablas" "$1" | LC_ALL=C sort; }
for que in datos estructura; do
  anteriores "$trabajo/$que.antes" > "$trabajo/a"
  anteriores "$trabajo/$que.despues" > "$trabajo/b"
  cmp -s "$trabajo/a" "$trabajo/b" || {
    diff "$trabajo/a" "$trabajo/b" | cut -d'|' -f1-3 | head -20 || true
    fallar "cambiaron los $que de tablas existentes"
  }
done
comparar_esquema prisma/schema.prisma >/dev/null || fallar "después de migrar, la base no coincide con el esquema nuevo"

filas=$(awk -F'|' '{ s += $2 } END { print s }' "$trabajo/datos.antes")
echo
echo "ENSAYO CORRECTO"
echo "  Tablas que ya existían: $(wc -l < "$trabajo/tablas" | tr -d ' '), con $filas filas"
echo "  Contenido y estructura: idénticos antes y después"
echo "  Tablas nuevas:"
awk -F'|' 'NR == FNR { t[$1] = 1; next } !($1 in t) { print "    " $1 " (" $2 " filas)" }' "$trabajo/tablas" "$trabajo/datos.despues"
echo "  Duración de las migraciones: ${duracion} s"
