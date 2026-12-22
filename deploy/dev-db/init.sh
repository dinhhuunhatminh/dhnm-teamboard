#!/bin/sh
# Chạy MỘT LẦN khi volume dữ liệu còn trống (cơ chế docker-entrypoint-initdb.d của image postgres).
# Tạo role ứng dụng quyền hẹp và hai database theo docs/SEED-MIGRATION-KIEM-CHUNG.md mục 2.
set -eu

psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d postgres -v app_pw="$TEAMBOARD_APP_PASSWORD" <<'SQL'
CREATE ROLE teamboard_app LOGIN PASSWORD :'app_pw';

CREATE DATABASE teamboard_dev OWNER teamboard_app;
CREATE DATABASE teamboard_integration_test OWNER teamboard_app;
CREATE DATABASE teamboard_e2e_test OWNER teamboard_app;

REVOKE CONNECT ON DATABASE teamboard_dev FROM PUBLIC;
REVOKE CONNECT ON DATABASE teamboard_integration_test FROM PUBLIC;
REVOKE CONNECT ON DATABASE teamboard_e2e_test FROM PUBLIC;
SQL
