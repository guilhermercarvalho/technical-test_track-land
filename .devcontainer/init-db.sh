#!/bin/bash
set -e

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" <<-EOSQL
    CREATE DATABASE ms_estoque_db;
    CREATE DATABASE ms_ordem_servico_db;
EOSQL
