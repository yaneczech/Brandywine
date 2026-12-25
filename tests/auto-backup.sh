#!/bin/sh
# Tests for scripts/auto-backup.sh, the optional automatic backup service.
#
# Each case runs the script against throwaway folders (database, uploads,
# plugins, backup folder) with fake pg_dump, pg_restore and psql first on
# PATH. Time passing is simulated by moving the recorded times back
# (travel). The compatibility case restores a snapshot with the real
# ./brandywine CLI and a fake docker. No Docker, no real data and no .env of
# this checkout are used.
#
#   sh tests/auto-backup.sh
set -eu

REPO_DIR=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
SCRIPT="$REPO_DIR/scripts/auto-backup.sh"
CLI="$REPO_DIR/brandywine"
[ -f "$SCRIPT" ] || { echo "auto-backup.sh not found at $SCRIPT" >&2; exit 1; }
command -v sha256sum >/dev/null 2>&1 || command -v shasum >/dev/null 2>&1 \
	|| { echo 'These tests need sha256sum or shasum.' >&2; exit 1; }

WORK=$(mktemp -d "${TMPDIR:-/tmp}/brandywine-auto-backup-test.XXXXXX")
trap 'chmod -R u+rwx "$WORK" 2>/dev/null; rm -rf "$WORK"' EXIT
trap 'exit 130' INT TERM
export COPYFILE_DISABLE=1

# ── Fake PostgreSQL tools ────────────────────────────────────────────────────
# The "database" is $FAKE_PG_STATE/db.dump; every call is logged to calls
mkdir "$WORK/pgbin"
cat > "$WORK/pgbin/pg_dump" <<'FAKE'
#!/bin/sh
printf 'pg_dump %s\n' "$*" >> "$FAKE_PG_STATE/calls"
[ ! -f "$FAKE_PG_STATE/fail-pg_dump" ] || { echo 'pg_dump: error: connection to server failed' >&2; exit 1; }
cat "$FAKE_PG_STATE/db.dump"
FAKE
cat > "$WORK/pgbin/pg_restore" <<'FAKE'
#!/bin/sh
# Only the verification call: pg_restore --file=/dev/null FILE
for file; do :; done
case "$(cat "$file")" in
	PGDMP*CORRUPT*) echo 'pg_restore: error: could not read from input file: end of file' >&2; exit 1 ;;
	PGDMP*) ;;
	*) echo 'pg_restore: error: input file does not appear to be a valid archive' >&2; exit 1 ;;
esac
FAKE
cat > "$WORK/pgbin/psql" <<'FAKE'
#!/bin/sh
echo 7
FAKE
chmod +x "$WORK/pgbin/pg_dump" "$WORK/pgbin/pg_restore" "$WORK/pgbin/psql"

# ── Fake docker for restoring with ./brandywine ──────────────────────────────
# The "server" data lives in $FAKE_DOCKER_STATE/{db.dump,uploads,plugins}
mkdir "$WORK/dockerbin"
cat > "$WORK/dockerbin/docker" <<'FAKE'
#!/bin/sh
set -eu
state=${FAKE_DOCKER_STATE:?FAKE_DOCKER_STATE is not set}
printf '%s\n' "$*" >> "$state/docker.log"
export COPYFILE_DISABLE=1
replace_dir() {
	find "$state/$1" -mindepth 1 -maxdepth 1 -exec rm -rf -- {} +
	tar -xzf - -C "$state/$1"
}
tar_gz() { cd "$state/$1" && tar -cf - . | gzip -c; }
case "$*" in
	info|'compose version'*|'compose config --quiet'|'compose stop app worker'|'compose up -d app worker proxy'|'compose exec -T app wget '*) ;;
	'compose ps --status running -q backup') ;;
	'compose ps -a -q app') echo fake-app-container ;;
	'compose ps -a -q worker') echo fake-worker-container ;;
	'inspect '*fake-worker-container) echo sha256:fake-worker-image ;;
	'inspect '*) echo sha256:fake-app-image ;;
	# Restore loads into a second database and then swaps the two
	'compose exec -T db dropdb '*' brandywine_restore') rm -f "$state/restore.dump" ;;
	'compose exec -T db createdb '*' brandywine_restore') : > "$state/restore.dump" ;;
	'compose exec -T db psql '*'DROP DATABASE brandywine '*'RENAME TO brandywine') mv "$state/restore.dump" "$state/db.dump" ;;
	'compose exec -T db psql '*) echo 7 ;;
	'compose exec -T db pg_dump '*) cat "$state/db.dump" ;;
	'compose exec -T db pg_restore --file=/dev/null') case "$(cat)" in PGDMP*) ;; *) exit 1 ;; esac ;;
	'compose exec -T db pg_restore -U brandywine -d brandywine_restore '*) cat > "$state/restore.dump" ;;
	'compose exec -T app tar -czf - -C /uploads .') tar_gz uploads ;;
	'compose exec -T app tar -czf - -C /runtime-plugins .') tar_gz plugins ;;
	'compose run '*'-C /uploads') replace_dir uploads ;;
	'compose run '*'-C /runtime-plugins') replace_dir plugins ;;
	*) echo "fake docker: unexpected call: $*" >&2; exit 1 ;;
esac
FAKE
chmod +x "$WORK/dockerbin/docker"

# ── Helpers ──────────────────────────────────────────────────────────────────
# new_case NAME — fresh database, uploads, plugins and an empty backup folder
new_case() {
	CASE_DIR="$WORK/$1"; DATA="$CASE_DIR/data"; BDIR="$CASE_DIR/backups/automatic"
	INTERVAL=24; RETENTION=14
	mkdir -p "$BDIR" "$DATA/uploads/brand" "$DATA/plugins/hello"
	printf 'PGDMP original database\n' > "$DATA/db.dump"
	printf 'original logo\n' > "$DATA/uploads/brand/logo.svg"
	printf 'original plugin\n' > "$DATA/plugins/hello/index.js"
	: > "$DATA/calls"
	: > "$CASE_DIR/out"
}

# run_auto ARGS — scripts/auto-backup.sh with this case's fixtures; sets STATUS
run_auto() {
	set +e
	env PATH="$WORK/pgbin:$PATH" FAKE_PG_STATE="$DATA" \
		BACKUP_DIR="$BDIR" BACKUP_UPLOADS_DIR="$DATA/uploads" BACKUP_PLUGINS_DIR="$DATA/plugins" \
		BACKUP_INTERVAL_HOURS="$INTERVAL" BACKUP_RETENTION_DAYS="$RETENTION" \
		BRANDYWINE_VERSION=9.8.7 BRANDYWINE_APP_IMAGE=example/app:9.8.7 BRANDYWINE_WORKER_IMAGE=example/worker:9.8.7 \
		sh "$SCRIPT" "$@" > "$CASE_DIR/last.out" 2>&1
	STATUS=$?
	set -e
	{ printf '$ auto-backup.sh %s  (exit %s)\n' "$*" "$STATUS"; cat "$CASE_DIR/last.out"; } >> "$CASE_DIR/out"
}

# travel HOURS — as if HOURS had passed: moves every recorded time back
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
	# Snapshot names have one-second resolution
	sleep 1
}

snapshot_count() { ls -d "$BDIR"/auto-* 2>/dev/null | wc -l | tr -d ' '; }
first_snapshot() { ls -d "$BDIR"/auto-* 2>/dev/null | head -n 1; }
newest_snapshot() { ls -d "$BDIR"/auto-* 2>/dev/null | tail -n 1; }
pg_dump_calls() { grep -c '^pg_dump' "$DATA/calls" || true; }
mode_of() { ls -ld "$1" | cut -c 1-10; }
last_has() { grep -F -q -- "$1" "$CASE_DIR/last.out"; }

no_leftovers() {
	for _d in "$BDIR"/.auto-backup/staging.* "$BDIR"/.auto-backup/delete.*; do [ -e "$_d" ] && return 1; done
	return 0
}

sums_match() {
	(cd "$1" && if command -v sha256sum >/dev/null 2>&1; then sha256sum -c SHA256SUMS; else shasum -a 256 -c SHA256SUMS; fi) >/dev/null 2>&1
}

passed=0; failed=0; skipped=0; CASE_FAILED=0; CURRENT=''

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
	"$1"
	if [ "$CASE_FAILED" = 0 ]; then
		printf 'ok - %s\n' "$CURRENT"; passed=$((passed + 1))
	else
		failed=$((failed + 1))
	fi
}

skip_test() {
	printf 'ok - %s # SKIP %s\n' "$1" "$2"; skipped=$((skipped + 1))
}

# ── First run and schedule ───────────────────────────────────────────────────
first_run_creates_complete_private_snapshot() {
	new_case "$CURRENT"
	run_auto once
	[ "$STATUS" -eq 0 ] || bad "first run failed with status $STATUS"
	[ "$(snapshot_count)" = 1 ] || bad "expected 1 snapshot, found $(snapshot_count)"
	_snap=$(first_snapshot)
	case "${_snap##*/}" in auto-[0-9]*T[0-9]*Z) ;; *) bad "unexpected snapshot name: ${_snap##*/}" ;; esac
	for _f in database.dump uploads.tar.gz plugins.tar.gz manifest.txt SHA256SUMS; do
		[ -s "$_snap/$_f" ] || bad "snapshot lacks $_f"
		[ "$(mode_of "$_snap/$_f")" = '-rw-------' ] || bad "$_f is not private: $(mode_of "$_snap/$_f")"
	done
	[ "$(mode_of "$_snap")" = 'drwx------' ] || bad "snapshot folder is not private: $(mode_of "$_snap")"
	[ "$(mode_of "$BDIR/.auto-backup")" = 'drwx------' ] || bad 'state folder is not private'
	grep -q -x 'PGDMP original database' "$_snap/database.dump" || bad 'database.dump is not the dump'
	grep -q -x 'source=automatic' "$_snap/manifest.txt" || bad 'manifest lacks the source=automatic mark'
	grep -q '^created_at=' "$_snap/manifest.txt" || bad 'manifest lacks created_at'
	grep -q -x 'migration_count=7' "$_snap/manifest.txt" || bad 'manifest lacks migration_count'
	for _line in brandywine_version=9.8.7 app_image=example/app:9.8.7 worker_image=example/worker:9.8.7; do
		grep -q -x "$_line" "$_snap/manifest.txt" || bad "manifest lacks $_line"
	done
	sums_match "$_snap" || bad 'SHA256SUMS does not match the files'
	[ "$(wc -l < "$_snap/SHA256SUMS" | tr -d ' ')" = 3 ] || bad 'SHA256SUMS does not list exactly the three archives'
	tar -tzf "$_snap/uploads.tar.gz" | grep -q 'brand/logo.svg' || bad 'uploads.tar.gz lacks the uploads'
	tar -tzf "$_snap/plugins.tar.gz" | grep -q 'hello/index.js' || bad 'plugins.tar.gz lacks the plugins'
	no_leftovers || bad 'staging folder left behind'
	[ -s "$BDIR/.auto-backup/last-success" ] || bad 'last success not recorded'
}

restart_does_not_duplicate_snapshot() {
	new_case "$CURRENT"
	run_auto once
	run_auto once
	[ "$STATUS" -eq 0 ] || bad "second run failed with status $STATUS"
	last_has 'No backup due' || bad 'second run did not report "No backup due"'
	[ "$(snapshot_count)" = 1 ] || bad "expected 1 snapshot, found $(snapshot_count)"
	[ "$(pg_dump_calls)" = 1 ] || bad "pg_dump ran $(pg_dump_calls) times"
}

backs_up_again_when_interval_passed() {
	new_case "$CURRENT"
	run_auto once
	travel 23
	run_auto once
	[ "$(snapshot_count)" = 1 ] || bad 'backed up before the interval passed'
	travel 1
	run_auto once
	[ "$STATUS" -eq 0 ] || bad "run after the interval failed with status $STATUS"
	[ "$(snapshot_count)" = 2 ] || bad "expected 2 snapshots after 24 h, found $(snapshot_count)"
}

honours_custom_interval() {
	new_case "$CURRENT"
	INTERVAL=6
	run_auto once
	travel 6
	run_auto once
	[ "$(snapshot_count)" = 2 ] || bad "expected 2 snapshots after 6 h with BACKUP_INTERVAL_HOURS=6, found $(snapshot_count)"
}

rejects_invalid_settings() {
	new_case "$CURRENT"
	RETENTION=0
	run_auto once
	[ "$STATUS" -ne 0 ] || bad 'BACKUP_RETENTION_DAYS=0 was accepted'
	last_has 'BACKUP_RETENTION_DAYS must be' || bad 'no message about BACKUP_RETENTION_DAYS'
	[ "$(snapshot_count)" = 0 ] || bad 'a snapshot was made with invalid settings'
}

# ── Retention ────────────────────────────────────────────────────────────────
retention_removes_only_old_own_snapshots() {
	new_case "$CURRENT"
	run_auto once
	_oldest=$(first_snapshot)
	travel 240
	run_auto once
	_middle=$(newest_snapshot)
	travel 120
	# Not made by the service: a manual backup, an unmarked auto-* folder
	# and a pre-restore safety backup, all long past the retention period
	for _d in 20200101T000000Z auto-20000101T000000Z pre-restore-20200101T000000Z; do
		mkdir -p "$BDIR/$_d"
		printf 'created_at=2020-01-01T00:00:00Z\ncreated_epoch=1\n' > "$BDIR/$_d/manifest.txt"
		: > "$BDIR/$_d/SHA256SUMS"
	done
	run_auto once
	[ "$STATUS" -eq 0 ] || bad "backup failed with status $STATUS"
	[ ! -e "$_oldest" ] || bad 'the 15-day-old snapshot was kept'
	[ -d "$_middle" ] || bad 'the 5-day-old snapshot was removed'
	[ "$(snapshot_count)" = 3 ] || bad "expected the unmarked folder and 2 snapshots, found $(snapshot_count) auto-* folders"
	for _d in 20200101T000000Z auto-20000101T000000Z pre-restore-20200101T000000Z; do
		[ -d "$BDIR/$_d" ] || bad "$_d was removed although the service did not make it"
	done
	last_has "Removed ${_oldest##*/}" || bad 'removal was not logged'
	no_leftovers || bad 'deleted snapshot left behind in .auto-backup'
}

failure_never_prunes_and_newest_is_kept() {
	new_case "$CURRENT"
	RETENTION=1
	run_auto once
	_first=$(first_snapshot)
	travel 72
	: > "$DATA/fail-pg_dump"
	run_auto once
	[ "$STATUS" -ne 0 ] || bad 'backup succeeded although pg_dump failed'
	[ -d "$_first" ] || bad 'the only good snapshot was removed after a failed backup'
	rm "$DATA/fail-pg_dump"
	travel 1
	run_auto once
	[ "$STATUS" -eq 0 ] || bad "retry failed with status $STATUS"
	[ ! -e "$_first" ] || bad 'the 3-day-old snapshot was kept with BACKUP_RETENTION_DAYS=1'
	[ "$(snapshot_count)" = 1 ] || bad "expected only the new snapshot, found $(snapshot_count)"
}

# ── Failures ─────────────────────────────────────────────────────────────────
failed_backup_publishes_nothing_and_waits_before_retry() {
	new_case "$CURRENT"
	: > "$DATA/fail-pg_dump"
	run_auto once
	[ "$STATUS" -ne 0 ] || bad 'backup succeeded although pg_dump failed'
	last_has 'Backup failed: pg_dump' || bad 'failure was not logged'
	[ "$(snapshot_count)" = 0 ] || bad 'a snapshot was published'
	no_leftovers || bad 'staging folder left behind'
	grep -q 'pg_dump' "$BDIR/.auto-backup/last-failure" 2>/dev/null || bad 'last failure not recorded'
	run_auto health
	[ "$STATUS" -ne 0 ] || bad 'health check passed without any snapshot after a failure'
	run_auto once
	last_has 'No backup due' || bad 'retried immediately after a failure'
	[ "$(pg_dump_calls)" = 1 ] || bad "pg_dump ran $(pg_dump_calls) times right after a failure"
	travel 1
	rm "$DATA/fail-pg_dump"
	run_auto once
	[ "$STATUS" -eq 0 ] || bad "retry after an hour failed with status $STATUS"
	[ "$(snapshot_count)" = 1 ] || bad 'no snapshot after the retry'
	run_auto health
	[ "$STATUS" -eq 0 ] || bad 'health check failed after a successful retry'
}

unreadable_dump_is_not_published() {
	new_case "$CURRENT"
	printf 'PGDMP CORRUPT\n' > "$DATA/db.dump"
	run_auto once
	[ "$STATUS" -ne 0 ] || bad 'a dump pg_restore cannot read was accepted'
	last_has 'pg_restore cannot read database.dump' || bad 'reason was not logged'
	[ "$(snapshot_count)" = 0 ] || bad 'a snapshot was published'
	no_leftovers || bad 'staging folder left behind'
}

unreadable_upload_is_not_published() {
	new_case "$CURRENT"
	chmod 000 "$DATA/uploads/brand/logo.svg"
	run_auto once
	chmod 600 "$DATA/uploads/brand/logo.svg"
	[ "$STATUS" -ne 0 ] || bad 'a backup missing an unreadable upload was accepted'
	last_has 'cannot archive the uploads' || bad 'reason was not logged'
	[ "$(snapshot_count)" = 0 ] || bad 'a snapshot was published'
	no_leftovers || bad 'staging folder left behind'
}

interrupted_run_is_cleaned_up_and_never_counted() {
	new_case "$CURRENT"
	mkdir -p "$BDIR/.auto-backup/staging.20200101T000000Z"
	printf 'PGDMP half' > "$BDIR/.auto-backup/staging.20200101T000000Z/database.dump"
	run_auto status
	last_has 'Last success  none yet' || bad 'an unfinished snapshot was counted'
	run_auto once
	[ "$STATUS" -eq 0 ] || bad "backup failed with status $STATUS"
	[ ! -e "$BDIR/.auto-backup/staging.20200101T000000Z" ] || bad 'the unfinished snapshot was not removed'
	[ "$(snapshot_count)" = 1 ] || bad "expected 1 snapshot, found $(snapshot_count)"
}

# ── Health and status ────────────────────────────────────────────────────────
health_follows_freshness() {
	new_case "$CURRENT"
	run_auto health
	[ "$STATUS" -eq 0 ] || bad 'unhealthy before the first backup was attempted'
	run_auto once
	run_auto health
	[ "$STATUS" -eq 0 ] || bad 'unhealthy right after a backup'
	# Simulate a service that stopped making backups: nothing runs in between
	travel 47
	run_auto health
	[ "$STATUS" -eq 0 ] || bad 'unhealthy with a 47-hour-old snapshot (interval 24 h)'
	travel 2
	run_auto health
	[ "$STATUS" -ne 0 ] || bad 'healthy with a 49-hour-old snapshot (interval 24 h)'
	run_auto status
	[ "$STATUS" -ne 0 ] || bad 'status exited 0 for a stale snapshot'
	last_has 'Last success' && last_has 'Problem' || bad 'status does not show the last success and the problem'
}

# ── Compatibility with ./brandywine restore ──────────────────────────────────
restore_accepts_automatic_snapshot() {
	new_case "$CURRENT"
	run_auto once
	_snap=$(first_snapshot)
	APP="$CASE_DIR/app"; LIVE="$CASE_DIR/live"
	mkdir -p "$APP" "$LIVE/uploads" "$LIVE/plugins"
	cp "$CLI" "$APP/brandywine"
	printf 'POSTGRES_PASSWORD=test-only-password\nSESSION_SECRET=test-only-session-secret-0123456789abcdef\n' > "$APP/.env"
	printf 'PGDMP live database\n' > "$LIVE/db.dump"
	printf 'live upload\n' > "$LIVE/uploads/live.txt"
	printf 'live plugin\n' > "$LIVE/plugins/live.js"
	: > "$LIVE/docker.log"
	set +e
	(cd "$APP" && env PATH="$WORK/dockerbin:$PATH" FAKE_DOCKER_STATE="$LIVE" NO_COLOR=1 sh ./brandywine restore "$_snap" --yes) \
		> "$CASE_DIR/last.out" 2>&1 < /dev/null
	STATUS=$?
	set -e
	cat "$CASE_DIR/last.out" >> "$CASE_DIR/out"
	[ "$STATUS" -eq 0 ] || bad "./brandywine restore failed with status $STATUS"
	last_has 'Checksums match SHA256SUMS' || bad 'restore did not verify SHA256SUMS'
	last_has 'Plugins archive is readable' || bad 'restore did not use plugins.tar.gz'
	! last_has 'has no' || bad 'restore treated the snapshot as an older, incomplete backup'
	last_has 'Restore complete.' || bad 'output lacks: Restore complete.'
	grep -q -x 'PGDMP original database' "$LIVE/db.dump" || bad 'database was not restored'
	[ -f "$LIVE/uploads/brand/logo.svg" ] && [ ! -e "$LIVE/uploads/live.txt" ] || bad 'uploads were not restored'
	[ -f "$LIVE/plugins/hello/index.js" ] && [ ! -e "$LIVE/plugins/live.js" ] || bad 'plugins were not restored'
}

run_test first_run_creates_complete_private_snapshot
run_test restart_does_not_duplicate_snapshot
run_test backs_up_again_when_interval_passed
run_test honours_custom_interval
run_test rejects_invalid_settings
run_test retention_removes_only_old_own_snapshots
run_test failure_never_prunes_and_newest_is_kept
run_test failed_backup_publishes_nothing_and_waits_before_retry
run_test unreadable_dump_is_not_published
# root reads files whatever their permissions
if [ "$(id -u)" != 0 ]; then run_test unreadable_upload_is_not_published
else skip_test unreadable_upload_is_not_published 'running as root'; fi
run_test interrupted_run_is_cleaned_up_and_never_counted
run_test health_follows_freshness
run_test restore_accepts_automatic_snapshot

printf '\n%s passed, %s failed, %s skipped\n' "$passed" "$failed" "$skipped"
[ "$failed" -eq 0 ]
