#!/usr/bin/env bash
# Runs the SQL and row-level-security tests against a throwaway local PostgreSQL (Linux/macOS, needs postgresql installed).
set -euo pipefail
DB=owm_test
cd "$(dirname "$0")/.."
PSQL="psql -X -q -v ON_ERROR_STOP=1"
if command -v pg_lsclusters >/dev/null 2>&1; then pg_ctlcluster "$(pg_lsclusters -h | awk 'NR==1{print $1}')" main start 2>/dev/null || true; sleep 2; fi
run() { su postgres -c "$PSQL -d $1 -f $2" ; }
su postgres -c "psql -X -q -c 'drop database if exists $DB'" && su postgres -c "psql -X -q -c 'create database $DB'"
run $DB "$PWD/tests/stubs.sql" >/dev/null 2>&1
run $DB "$PWD/migrations/0001_openwist.sql" >/dev/null 2>&1
run $DB "$PWD/migrations/0001_openwist.sql" >/dev/null 2>&1   # idempotent: a second run must also succeed
run $DB "$PWD/tests/rls_test.sql" 2>&1 | grep -E "PASS|FAIL|ERROR"
