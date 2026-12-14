#!/bin/sh
# Regression tests for the migration preflight of scripts/auto-backup.sh:
# a database without applied migrations (count 0, missing/invalid output, or
# a failing psql) must never produce a published snapshot, must not prune old
# snapshots, and must be retried after the usual retry delay.
#
# Fake pg_dump, pg_restore and psql come first on PATH; throwaway folders
# only. No Docker, no real database, no .env.
#
#   sh tests/backup-readiness.sh
set -eu

REPO_DIR=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
SCRIPT="$REPO_DIR/scripts/auto-backup.sh"
[ -f "$SCRIPT" ] || { echo "auto-backup.sh not found at $SCRIPT" >&2; exit 1; }

WORK=$(mktemp -d "${TMPDIR:-/tmp}/brandywine-backup-readiness.XXXXXX")
trap 'chmod -R u+rwx "$WORK" 2>/dev/null; rm -rf "$WORK"' EXIT
trap 'exit 130' INT TERM
export COPYFILE_DISABLE=1

# ── Fake PostgreSQL tools ────────────────────────────────────────────────────
# psql prints $FAKE_PG_STATE/count verbatim, or fails if psql-fail exists
mkdir "$WORK/pgbin"
cat > "$WORK/pgbin/pg_dump" <<'FAKE'
#!/bin/sh
printf 'pg_dump %s\n' "$*" >> "$FAKE_PG_STATE/calls"
printf 'PGDMP fake database\n'
FAKE
cat > "$WORK/pgbin/pg_restore" <<'FAKE'
#!/bin/sh
exit 0
FAKE
cat > "$WORK/pgbin/psql" <<'FAKE'
#!/bin/sh
printf 'psql %s\n' "$*" >> "$FAKE_PG_STATE/calls"
if [ -f "$FAKE_PG_STATE/psql-fail" ]; then
	echo 'psql: error: relation "drizzle.__drizzle_migrations" does not exist' >&2
	exit 1
fi
cat "$FAKE_PG_STATE/count"
FAKE
chmod +x "$WORK/pgbin/pg_dump" "$WORK/pgbin/pg_restore" "$WORK/pgbin/psql"

# ── Helpers ──────────────────────────────────────────────────────────────────
new_case() {
	CASE_DIR="$WORK/$1"; DATA="$CASE_DIR/data"; BDIR="$CASE_DIR/backups"
	RETENTION=14
	mkdir -p "$BDIR" "$DATA/uploads" "$DATA/plugins"
	printf 'x\n' > "$DATA/uploads/a.txt"
	printf 'y\n' > "$DATA/plugins/b.js"
	printf '7\n' > "$DATA/count"
	: > "$DATA/calls"
	: > "$CASE_DIR/out"
}

set_count() { printf '%s' "$1" > "$DATA/count"; }

run_once() {
	set +e
	env PATH="$WORK/pgbin:$PATH" FAKE_PG_STATE="$DATA" \
		BACKUP_DIR="$BDIR" BACKUP_UPLOADS_DIR="$DATA/uploads" BACKUP_PLUGINS_DIR="$DATA/plugins" \
		BACKUP_INTERVAL_HOURS=24 BACKUP_RETENTION_DAYS="$RETENTION" \
		sh "$SCRIPT" once > "$CASE_DIR/last.out" 2>&1
	STATUS=$?
	set -e
	{ printf '$ auto-backup.sh once  (exit %s)\n' "$STATUS"; cat "$CASE_DIR/last.out"; } >> "$CASE_DIR/out"
}

# travel HOURS — moves every recorded time back, as if HOURS had passed
travel() {
	_s=$(($1 * 3600))
	for _m in "$BDIR"/*/manifest.txt; do
		[ -f "$_m" ] || continue
		awk -v s="$_s" -F= 'BEGIN { OFS = "=" } $1 == "created_epoch" { $2 = $2 - s } { print }' "$_m" > "$_m.new"
		mv "$_m.new" "$_m"
	done
	for _f in "$BDIR"/.auto-backup/last-*; do
		[ -f "$_f" ] || continue
		awk -v s="$_s" '{ $1 = $1 - s; print }' "$_f" > "$_f.new"
		mv "$_f.new" "$_f"
	done
	sleep 1
}

snapshot_count() { ls -d "$BDIR"/auto-* 2>/dev/null | wc -l | tr -d ' '; }
newest_snapshot() { ls -d "$BDIR"/auto-* 2>/dev/null | tail -n 1; }
pg_dump_calls() { grep -c '^pg_dump' "$DATA/calls" || true; }
last_has() { grep -F -q -- "$1" "$CASE_DIR/last.out"; }
no_staging() {
	for _d in "$BDIR"/.auto-backup/staging.*; do [ -e "$_d" ] && return 1; done
	return 0
}

passed=0; failed=0; CASE_FAILED=0; CURRENT=''
bad() {
	if [ "$CASE_FAILED" = 0 ]; then
		printf 'not ok - %s\n' "$CURRENT"
		sed 's/^/    | /' "$CASE_DIR/out" 2>/dev/null || true
	fi
	printf '    # %s\n' "$1"
	CASE_FAILED=1
}
run_test() {
	CURRENT=$1; CASE_FAILED=0
	"$@"
	if [ "$CASE_FAILED" = 0 ]; then printf 'ok - %s\n' "$CURRENT"; passed=$((passed + 1))
	else failed=$((failed + 1)); fi
}

# rejected EXPECTED-LOG — common checks after a refused preflight
rejected() {
	[ "$STATUS" -ne 0 ] || bad 'backup reported success'
	[ "$(snapshot_count)" = 0 ] || bad 'a snapshot was published'
	[ "$(pg_dump_calls)" = 0 ] || bad 'pg_dump ran although the preflight failed'
	no_staging || bad 'staging folder left behind'
	last_has "$1" || bad "log lacks: $1"
	[ -s "$BDIR/.auto-backup/last-failure" ] || bad 'failure was not recorded'
	[ ! -e "$BDIR/.auto-backup/last-success" ] || bad 'success was recorded'
	[ "$(wc -l < "$BDIR/.auto-backup/last-failure" | tr -d ' ')" = 1 ] || bad 'last-failure is not one line'
}

# ── Cases ────────────────────────────────────────────────────────────────────
zero_migrations_is_refused() {
	new_case "$CURRENT"
	set_count '0'
	run_once
	rejected 'migration_count=0'
}

# LABEL PSQL-OUTPUT EXPECTED-LOG
invalid_count_is_refused() {
	new_case "$CURRENT-$1"
	set_count "$2"
	run_once
	rejected "$3"
}

failed_psql_is_refused() {
	new_case "$CURRENT"
	: > "$DATA/psql-fail"
	run_once
	rejected 'cannot read the database migrations'
	last_has 'does not exist' || bad 'psql error was not passed to the log'
}

preflight_uses_strict_psql() {
	new_case "$CURRENT"
	set_count '12'
	run_once
	[ "$STATUS" -eq 0 ] || bad "backup failed with status $STATUS"
	grep -q -- '^psql -X -v ON_ERROR_STOP=1 -Atc ' "$DATA/calls" || bad 'psql not called with -X -v ON_ERROR_STOP=1 -Atc'
	[ "$(grep -c '^psql' "$DATA/calls")" = 1 ] || bad 'migration count was not reused (psql ran more than once)'
	# The check comes before the dump
	[ "$(head -n 1 "$DATA/calls" | cut -d ' ' -f 1)" = psql ] || bad 'pg_dump ran before the migration check'
	grep -q -x 'migration_count=12' "$(newest_snapshot)/manifest.txt" || bad 'manifest lacks migration_count=12'
	! grep -q 'migration_count=unknown' "$(newest_snapshot)/manifest.txt" || bad 'manifest says unknown'
}

refused_preflight_keeps_old_snapshots_and_retries() {
	new_case "$CURRENT"
	RETENTION=1
	run_once
	_first=$(newest_snapshot)
	[ -n "$_first" ] || bad 'setup: no first snapshot'
	travel 72
	set_count '0'
	run_once
	[ "$STATUS" -ne 0 ] || bad 'backup succeeded with zero migrations'
	[ -d "$_first" ] || bad 'an old snapshot was pruned after a refused backup'
	[ "$(snapshot_count)" = 1 ] || bad "expected only the old snapshot, found $(snapshot_count)"
	# Same retry rule as any failure: not right away, but after an hour
	run_once
	last_has 'No backup due' || bad 'retried immediately after a refused backup'
	travel 1
	set_count '9'
	run_once
	[ "$STATUS" -eq 0 ] || bad "retry after an hour failed with status $STATUS"
	grep -q -x 'migration_count=9' "$(newest_snapshot)/manifest.txt" || bad 'retry manifest lacks migration_count=9'
	[ ! -e "$_first" ] || bad 'old snapshot not pruned after the successful retry'
}

run_test zero_migrations_is_refused
run_test invalid_count_is_refused empty ''           'no migration count'
run_test invalid_count_is_refused text  'abc'        'invalid migration count: abc'
run_test invalid_count_is_refused zeros '007'        'invalid migration count: 007'
run_test invalid_count_is_refused minus '-3'         'invalid migration count: -3'
run_test invalid_count_is_refused multi "$(printf '3\n4')" 'invalid migration count'
run_test failed_psql_is_refused
run_test preflight_uses_strict_psql
run_test refused_preflight_keeps_old_snapshots_and_retries

printf '\n%s passed, %s failed\n' "$passed" "$failed"
[ "$failed" -eq 0 ]
