-- Run only during initialization of a fresh PostGIS volume.
\getenv farm_pw FARM_PASSWORD
CREATE ROLE farmmate LOGIN PASSWORD :'farm_pw' NOSUPERUSER NOBYPASSRLS;
GRANT USAGE, CREATE ON SCHEMA public TO farmmate;
CREATE EXTENSION IF NOT EXISTS postgis;
