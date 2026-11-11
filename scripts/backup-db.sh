#!/bin/sh
set -eu
: "${DATABASE_URL:?Load the server environment before running this script}"
: "${1:?Provide an absolute path for the backup file}"
umask 077
pg_dump --dbname="$DATABASE_URL" --format=custom --file="$1"
pg_restore --list "$1" >/dev/null
