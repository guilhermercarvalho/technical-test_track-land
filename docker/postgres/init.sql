-- Cria os bancos separados por microsserviço.
-- Executado apenas na primeira inicialização do volume do Postgres.
CREATE DATABASE ms_ordem_servico_db;
CREATE DATABASE ms_estoque_db;
