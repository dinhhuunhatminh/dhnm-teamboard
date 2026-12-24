#!/bin/sh
# Chạy một lần khi volume database còn trống: tạo role ứng dụng (không phải superuser) sở hữu database production.
set -eu
psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d postgres -v app_pw="$TEAMBOARD_APP_PASSWORD" <<'SQL'
CREATE ROLE teamboard_app LOGIN PASSWORD :'app_pw';
CREATE DATABASE teamboard_prod OWNER teamboard_app;
REVOKE CONNECT ON DATABASE teamboard_prod FROM PUBLIC;
SQL
