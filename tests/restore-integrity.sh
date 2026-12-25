#!/bin/sh
# Regression tests for `./brandywine restore` backup verification (audit A09).
#
# Each case copies the real CLI into a throwaway directory with a dummy .env
# and a fake `docker` on a minimal PATH, makes a backup with `./brandywine
# backup`, damages it in some way and runs `./brandywine restore`. A rejected
# backup must leave the "server" data, services and backups untouched.
# No Docker, no real data and no .env of this checkout are used.
#
#   sh tests/restore-integrity.sh
set -eu

REPO_DIR=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
CLI="$REPO_DIR/brandywine"
[ -f "$CLI" ] || { echo "brandywine CLI not found at $CLI" >&2; exit 1; }

REAL_SHA256SUM=$(command -v sha256sum 2>/dev/null || true)
REAL_SHASUM=$(command -v shasum 2>/dev/null || true)
[ -n "$REAL_SHA256SUM$REAL_SHASUM" ] || { echo 'These tests need sha256sum or shasum.' >&2; exit 1; }

WORK=$(mktemp -d "${TMPDIR:-/tmp}/brandywine-restore-test.XXXXXX")
trap 'rm -rf "$WORK"' EXIT
trap 'exit 130' INT TERM

# ── Fake docker ──────────────────────────────────────────────────────────────
cat > "$WORK/fake-docker" <<'FAKE'
#!/bin/sh
# Logs every call and emulates the docker commands ./brandywine uses; the
# "server" data lives in $FAKE_DOCKER_STATE/{db.dump,uploads,plugins}.
set -eu
state=${FAKE_DOCKER_STATE:?FAKE_DOCKER_STATE is not set}
printf '%s\n' "$*" >> "$state/docker.log"
# No AppleDouble ._ files from macOS tar
export COPYFILE_DISABLE=1

replace_dir() {
	find "$state/$1" -mindepth 1 -maxdepth 1 -exec rm -rf -- {} +
	tar -xzf - -C "$state/$1"
}

# Like GNU tar -czf - in the Linux container: one gzip stream, nothing after
# it. (macOS bsdtar -czf - pads the gzip stream with zeros up to a full block.)
tar_gz() { cd "$state/$1" && tar -cf - . | gzip -c; }

case "$*" in
	info|'compose version'*|'compose config --quiet'|'compose stop app worker'|'compose up -d app worker proxy'|'compose exec -T app wget '*) ;;
	'compose ps -a -q app') echo fake-app-container ;;
	'compose ps -a -q worker') echo fake-worker-container ;;
	# The optional automatic-backup service runs while $state/backup-running exists
	'compose ps --status running -q backup') [ ! -f "$state/backup-running" ] || echo fake-backup-container ;;
	'compose stop backup') rm -f "$state/backup-running" ;;
	'compose up -d --no-deps backup') : > "$state/backup-running" ;;
	'inspect '*fake-worker-container) echo sha256:fake-worker-image ;;
	'inspect '*) echo sha256:fake-app-image ;;
	# Restore loads into a second database and then swaps the two
	'compose exec -T db dropdb '*' brandywine_restore') rm -f "$state/restore.dump" ;;
	'compose exec -T db createdb '*' brandywine_restore') : > "$state/restore.dump" ;;
	'compose exec -T db psql '*'DROP DATABASE brandywine '*'RENAME TO brandywine') mv "$state/restore.dump" "$state/db.dump" ;;
	'compose exec -T db psql '*) echo 7 ;;
	'compose exec -T db pg_dump '*) cat "$state/db.dump" ;;
	# Verification reads the whole dump and writes the SQL nowhere
	'compose exec -T db pg_restore --file=/dev/null')
		data=$(cat)
		case "$data" in
			PGDMP*CORRUPT*) echo 'pg_restore: error: could not read from input file: end of file' >&2; exit 1 ;;
			PGDMP*) ;;
			*) echo 'pg_restore: error: input file does not appear to be a valid archive' >&2; exit 1 ;;
		esac ;;
	'compose exec -T db pg_restore -U brandywine -d brandywine_restore '*)
		[ ! -f "$state/fail-load" ] || { echo 'pg_restore: error: could not execute query' >&2; exit 1; }
		cat > "$state/restore.dump" ;;
	'compose exec -T app tar -czf - -C /uploads .') tar_gz uploads ;;
	'compose exec -T app tar -czf - -C /runtime-plugins .') tar_gz plugins ;;
	'compose run '*'-C /uploads') [ ! -f "$state/fail-uploads" ] || exit 1; replace_dir uploads ;;
	'compose run '*'-C /runtime-plugins') replace_dir plugins ;;
	*) echo "fake docker: unexpected call: $*" >&2; exit 1 ;;
esac
FAKE
chmod +x "$WORK/fake-docker"

# ── Tool directories ─────────────────────────────────────────────────────────
# Three minimal PATHs, built once and shared by all cases (they are only read):
# $WORK/bin-sha256sum, $WORK/bin-shasum and $WORK/bin-none (no hash tool).
mkdir "$WORK/bin-none"
for _t in awk cat date dd dirname find grep gzip head mkdir mv rm sed sort tail tar tr wc; do
	_p=$(command -v "$_t" 2>/dev/null || true)
	case "$_p" in /*) ln -s "$_p" "$WORK/bin-none/$_t" ;; esac
done
cp "$WORK/fake-docker" "$WORK/bin-none/docker"
cp -R "$WORK/bin-none" "$WORK/bin-sha256sum"
if [ -n "$REAL_SHA256SUM" ]; then
	ln -s "$REAL_SHA256SUM" "$WORK/bin-sha256sum/sha256sum"
else
	printf '#!/bin/sh\nexec %s -a 256 "$@"\n' "$REAL_SHASUM" > "$WORK/bin-sha256sum/sha256sum"
	chmod +x "$WORK/bin-sha256sum/sha256sum"
fi
if [ -n "$REAL_SHASUM" ]; then
	cp -R "$WORK/bin-none" "$WORK/bin-shasum"
	ln -s "$REAL_SHASUM" "$WORK/bin-shasum/shasum"
fi

# ── Helpers ──────────────────────────────────────────────────────────────────
cli() {
	(cd "$APP" && env PATH="$BIN" FAKE_DOCKER_STATE="$STATE" NO_COLOR=1 ./brandywine "$@")
}

hash_of() {
	if [ -n "$REAL_SHA256SUM" ]; then "$REAL_SHA256SUM" "$1"; else "$REAL_SHASUM" -a 256 "$1"; fi | awk '{ print $1 }'
}

# rewrite_sums FILE... — a SHA256SUMS that matches the (possibly damaged) files
rewrite_sums() {
	: > "$BACKUP/SHA256SUMS"
	for _f in "$@"; do printf '%s  %s\n' "$(hash_of "$BACKUP/$_f")" "$_f" >> "$BACKUP/SHA256SUMS"; done
}

truncate_file() {
	dd if="$1" of="$1.part" bs=1 count=30 2>/dev/null
	mv "$1.part" "$1"
}

# make_tgz SRC_DIR OUT — a .tar.gz the way the Linux container writes it
make_tgz() {
	(cd "$1" && COPYFILE_DISABLE=1 tar -cf - . | gzip -c) > "$2"
}

# new_case NAME [sha256sum|shasum] — an instance with a fresh backup and different live data
new_case() {
	CASE_DIR="$WORK/$1"; APP="$CASE_DIR/app"; STATE="$CASE_DIR/state"; BIN="$WORK/bin-${2:-sha256sum}"
	BACKUP="$APP/backups/source"
	mkdir -p "$APP" "$STATE/uploads/brand" "$STATE/plugins/hello"
	cp "$CLI" "$APP/brandywine"
	chmod +x "$APP/brandywine"
	printf 'POSTGRES_PASSWORD=test-only-password\nSESSION_SECRET=test-only-session-secret-0123456789abcdef\n' > "$APP/.env"
	printf 'PGDMP original database\n' > "$STATE/db.dump"
	printf 'original logo\n' > "$STATE/uploads/brand/logo.svg"
	printf 'original plugin\n' > "$STATE/plugins/hello/index.js"
	: > "$STATE/docker.log"
	cli backup "$BACKUP" > "$CASE_DIR/backup.out" 2>&1 < /dev/null || {
		echo "Setup of $1 failed: ./brandywine backup" >&2; cat "$CASE_DIR/backup.out" >&2; exit 1
	}
	grep -q -x 'worker_image=sha256:fake-worker-image' "$BACKUP/manifest.txt" || { echo "Setup of $1 failed: no worker_image in the manifest" >&2; exit 1; }
	printf 'PGDMP live database\n' > "$STATE/db.dump"
	rm -rf "$STATE/uploads/brand" "$STATE/plugins/hello"
	printf 'live upload\n' > "$STATE/uploads/live.txt"
	printf 'live plugin\n' > "$STATE/plugins/live.js"
	: > "$STATE/docker.log"
}

run_restore() {
	set +e
	cli restore "$BACKUP" --yes > "$CASE_DIR/out" 2>&1 < /dev/null
	STATUS=$?
	set -e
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

out_has() { grep -F -q -- "$1" "$CASE_DIR/out"; }
log_lacks() { ! grep -E -q -- "$1" "$STATE/docker.log"; }
line_of() { grep -n -F -- "$1" "$STATE/docker.log" | head -n 1 | cut -d: -f1; }

no_safety_backup() {
	for _d in "$APP"/backups/pre-restore-*; do [ -e "$_d" ] && return 1; done
	return 0
}

live_data_intact() {
	grep -q -x 'PGDMP live database' "$STATE/db.dump" &&
		[ -f "$STATE/uploads/live.txt" ] && [ ! -e "$STATE/uploads/brand" ] &&
		[ -f "$STATE/plugins/live.js" ] && [ ! -e "$STATE/plugins/hello" ]
}

# expect_rejected MESSAGE — failed before the safety backup and any change
expect_rejected() {
	[ "$STATUS" -ne 0 ] || bad 'restore succeeded but should have been rejected'
	out_has "$1" || bad "output lacks: $1"
	out_has 'Nothing was changed.' || bad 'output lacks: Nothing was changed.'
	live_data_intact || bad 'live database, uploads or plugins were changed'
	log_lacks 'pg_dump|pg_restore -U|^compose (stop|run|up)' || bad 'docker was asked to back up, stop or modify something'
	no_safety_backup || bad 'a safety backup was created'
}

expect_restored() {
	[ "$STATUS" -eq 0 ] || bad "restore failed with status $STATUS"
	out_has 'Restore complete.' || bad 'output lacks: Restore complete.'
	grep -q -x 'PGDMP original database' "$STATE/db.dump" || bad 'database was not restored'
	[ -f "$STATE/uploads/brand/logo.svg" ] && [ ! -e "$STATE/uploads/live.txt" ] || bad 'uploads were not restored'
	_safety=$(ls -d "$APP"/backups/pre-restore-* 2>/dev/null | head -n 1)
	[ -n "$_safety" ] && grep -q 'live database' "$_safety/database.dump" || bad 'no safety backup of the live data'
	_check=$(line_of 'pg_restore --file=/dev/null'); _dump=$(line_of 'pg_dump'); _stop=$(line_of 'compose stop app')
	[ -n "$_check" ] && [ -n "$_dump" ] && [ -n "$_stop" ] && [ "$_check" -lt "$_dump" ] && [ "$_dump" -lt "$_stop" ] \
		|| bad 'the dump was not verified before the safety backup and stopping services'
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

# ── Cases ────────────────────────────────────────────────────────────────────
restores_verified_backup_with_sha256sum() {
	new_case "$CURRENT" sha256sum
	run_restore
	expect_restored
	out_has 'Checksums match SHA256SUMS' || bad 'checksums were not reported as verified'
	[ -f "$STATE/plugins/hello/index.js" ] && [ ! -e "$STATE/plugins/live.js" ] || bad 'plugins were not restored'
}

restores_verified_backup_with_shasum() {
	new_case "$CURRENT" shasum
	[ -s "$BACKUP/SHA256SUMS" ] || bad 'backup made with shasum has no SHA256SUMS'
	run_restore
	expect_restored
	out_has 'Checksums match SHA256SUMS' || bad 'checksums were not reported as verified'
	[ -f "$STATE/plugins/hello/index.js" ] && [ ! -e "$STATE/plugins/live.js" ] || bad 'plugins were not restored'
}

rejects_tampered_uploads() {
	new_case "$CURRENT"
	mkdir -p "$CASE_DIR/other"
	printf 'replaced logo\n' > "$CASE_DIR/other/logo.svg"
	make_tgz "$CASE_DIR/other" "$BACKUP/uploads.tar.gz"
	run_restore
	expect_rejected 'Checksum mismatch for uploads.tar.gz'
}

rejects_tampered_database() {
	new_case "$CURRENT"
	printf 'extra\n' >> "$BACKUP/database.dump"
	run_restore
	expect_rejected 'Checksum mismatch for database.dump'
}

rejects_tampered_plugins() {
	new_case "$CURRENT"
	mkdir -p "$CASE_DIR/other"
	printf 'injected\n' > "$CASE_DIR/other/index.js"
	make_tgz "$CASE_DIR/other" "$BACKUP/plugins.tar.gz"
	run_restore
	expect_rejected 'Checksum mismatch for plugins.tar.gz'
}

rejects_missing_uploads_file() {
	new_case "$CURRENT"
	rm "$BACKUP/uploads.tar.gz"
	run_restore
	expect_rejected 'Backup is missing uploads.tar.gz.'
}

rejects_missing_listed_plugins_file() {
	new_case "$CURRENT"
	rm "$BACKUP/plugins.tar.gz"
	run_restore
	expect_rejected 'SHA256SUMS lists plugins.tar.gz, but the backup does not contain it.'
}

rejects_sums_missing_entry() {
	new_case "$CURRENT"
	grep -v 'plugins.tar.gz' "$BACKUP/SHA256SUMS" > "$BACKUP/SHA256SUMS.new"
	mv "$BACKUP/SHA256SUMS.new" "$BACKUP/SHA256SUMS"
	run_restore
	expect_rejected 'SHA256SUMS does not cover plugins.tar.gz'
}

rejects_sums_unexpected_entry() {
	new_case "$CURRENT"
	printf '%s  ../outside\n' "$(hash_of "$BACKUP/database.dump")" >> "$BACKUP/SHA256SUMS"
	run_restore
	expect_rejected 'SHA256SUMS lists an unexpected file: ../outside'
}

rejects_sums_duplicate_entry() {
	new_case "$CURRENT"
	# Read first, then append: GNU grep refuses to read the file it appends to
	# ("input file is also the output")
	_entry=$(grep -F '  database.dump' "$BACKUP/SHA256SUMS") || _entry=''
	[ -n "$_entry" ] || { bad 'setup: SHA256SUMS has no database.dump entry'; return 0; }
	printf '%s\n' "$_entry" >> "$BACKUP/SHA256SUMS"
	run_restore
	expect_rejected 'SHA256SUMS lists database.dump more than once.'
}

rejects_malformed_sums() {
	new_case "$CURRENT"
	sed 's/^[0-9a-fA-F]*/not-a-hash/' "$BACKUP/SHA256SUMS" > "$BACKUP/SHA256SUMS.new"
	mv "$BACKUP/SHA256SUMS.new" "$BACKUP/SHA256SUMS"
	run_restore
	expect_rejected 'SHA256SUMS has a malformed line'
}

rejects_without_hash_tool() {
	new_case "$CURRENT"
	BIN="$WORK/bin-none"
	run_restore
	expect_rejected 'neither sha256sum nor shasum is installed'
}

rejects_truncated_uploads_archive() {
	new_case "$CURRENT"
	truncate_file "$BACKUP/uploads.tar.gz"
	rewrite_sums database.dump uploads.tar.gz plugins.tar.gz
	run_restore
	expect_rejected 'uploads.tar.gz is damaged'
}

rejects_plugins_archive_that_is_not_tar() {
	new_case "$CURRENT"
	printf 'just text, not a tar archive\n' | gzip -c > "$BACKUP/plugins.tar.gz"
	rewrite_sums database.dump uploads.tar.gz plugins.tar.gz
	run_restore
	expect_rejected 'plugins.tar.gz is damaged'
}

rejects_database_dump_in_wrong_format() {
	new_case "$CURRENT"
	printf 'SELECT 1;\n' > "$BACKUP/database.dump"
	rewrite_sums database.dump uploads.tar.gz plugins.tar.gz
	run_restore
	expect_rejected 'database.dump is not a PostgreSQL custom-format dump.'
}

rejects_database_dump_unreadable_by_pg_restore() {
	new_case "$CURRENT"
	printf 'PGDMP CORRUPT\n' > "$BACKUP/database.dump"
	rewrite_sums database.dump uploads.tar.gz plugins.tar.gz
	run_restore
	expect_rejected 'database.dump cannot be read by pg_restore'
}

rejects_missing_backup_directory() {
	new_case "$CURRENT"
	BACKUP="$APP/backups/does-not-exist"
	run_restore
	expect_rejected 'Backup directory not found'
}

restores_legacy_backup_with_warnings() {
	new_case "$CURRENT"
	rm "$BACKUP/SHA256SUMS" "$BACKUP/plugins.tar.gz"
	run_restore
	expect_restored
	out_has 'This backup has no SHA256SUMS' || bad 'no warning about the missing SHA256SUMS'
	out_has 'This backup has no plugins.tar.gz' || bad 'no warning about the missing plugins.tar.gz'
	[ -f "$STATE/plugins/live.js" ] || bad 'runtime plugins were changed although the backup has none'
	log_lacks '^compose run .*runtime-plugins' || bad 'plugins were replaced although the backup has none'
}

rejects_legacy_backup_with_damaged_archive() {
	new_case "$CURRENT"
	rm "$BACKUP/SHA256SUMS" "$BACKUP/plugins.tar.gz"
	truncate_file "$BACKUP/uploads.tar.gz"
	run_restore
	expect_rejected 'uploads.tar.gz is damaged'
	out_has 'This backup has no SHA256SUMS' || bad 'no warning about the missing SHA256SUMS'
}

# ── Automatic backups (optional "backup" service) around a restore ──────────
backup_service_running() { [ -f "$STATE/backup-running" ]; }

pauses_automatic_backups_and_resumes_after_restore() {
	new_case "$CURRENT"
	: > "$STATE/backup-running"
	run_restore
	expect_restored
	backup_service_running || bad 'automatic backups were not started again'
	_pause=$(line_of 'compose stop backup'); _check=$(line_of 'pg_restore --file=/dev/null')
	_up=$(line_of 'compose up -d app worker proxy'); _resume=$(line_of 'compose up -d --no-deps backup')
	[ -n "$_pause" ] && [ -n "$_check" ] && [ "$_pause" -lt "$_check" ] \
		|| bad 'automatic backups were not paused before the backup was checked'
	[ -n "$_up" ] && [ -n "$_resume" ] && [ "$_up" -lt "$_resume" ] \
		|| bad 'automatic backups were resumed before the restore finished'
	out_has 'Automatic backups resumed' || bad 'output lacks: Automatic backups resumed'
}

resumes_automatic_backups_after_rejected_restore() {
	new_case "$CURRENT"
	: > "$STATE/backup-running"
	printf 'extra\n' >> "$BACKUP/database.dump"
	run_restore
	[ "$STATUS" -ne 0 ] || bad 'restore succeeded but should have been rejected'
	out_has 'Nothing was changed.' || bad 'output lacks: Nothing was changed.'
	live_data_intact || bad 'live database, uploads or plugins were changed'
	log_lacks 'pg_dump|pg_restore -U|^compose (stop app|run)' || bad 'docker was asked to back up, stop or modify something'
	backup_service_running || bad 'automatic backups were not started again after a rejected restore'
}

keeps_running_when_the_database_cannot_be_loaded() {
	new_case "$CURRENT"
	: > "$STATE/backup-running"
	: > "$STATE/fail-load"
	run_restore
	[ "$STATUS" -ne 0 ] || bad 'restore succeeded although the database could not be loaded'
	out_has 'Nothing was changed' || bad 'output lacks: Nothing was changed'
	live_data_intact || bad 'live database, uploads or plugins were changed'
	log_lacks '^compose (stop app|run)|DROP DATABASE' || bad 'the app was stopped or its data replaced'
	[ ! -e "$STATE/restore.dump" ] || bad 'the half-loaded database was left behind'
	backup_service_running || bad 'automatic backups were not started again'
}

keeps_automatic_backups_paused_after_failed_restore() {
	new_case "$CURRENT"
	: > "$STATE/backup-running"
	: > "$STATE/fail-uploads"
	run_restore
	[ "$STATUS" -ne 0 ] || bad 'restore succeeded although restoring the uploads failed'
	! backup_service_running || bad 'automatic backups were started again after a restore that failed part-way'
	log_lacks '^compose up -d --no-deps backup' || bad 'automatic backups were resumed'
	out_has 'Automatic backups stay paused' || bad 'output lacks: Automatic backups stay paused'
}

leaves_stopped_automatic_backups_alone() {
	new_case "$CURRENT"
	run_restore
	expect_restored
	log_lacks '^compose (stop|up -d --no-deps) backup' || bad 'the backup service was stopped or started although it was not running'
	! backup_service_running || bad 'automatic backups were started although they were not running'
}

run_test restores_verified_backup_with_sha256sum
if [ -n "$REAL_SHASUM" ]; then run_test restores_verified_backup_with_shasum
else skip_test restores_verified_backup_with_shasum 'shasum is not installed'; fi
run_test rejects_tampered_uploads
run_test rejects_tampered_database
run_test rejects_tampered_plugins
run_test rejects_missing_uploads_file
run_test rejects_missing_listed_plugins_file
run_test rejects_sums_missing_entry
run_test rejects_sums_unexpected_entry
run_test rejects_sums_duplicate_entry
run_test rejects_malformed_sums
run_test rejects_without_hash_tool
run_test rejects_truncated_uploads_archive
run_test rejects_plugins_archive_that_is_not_tar
run_test rejects_database_dump_in_wrong_format
run_test rejects_database_dump_unreadable_by_pg_restore
run_test rejects_missing_backup_directory
run_test restores_legacy_backup_with_warnings
run_test rejects_legacy_backup_with_damaged_archive
run_test pauses_automatic_backups_and_resumes_after_restore
run_test resumes_automatic_backups_after_rejected_restore
run_test keeps_running_when_the_database_cannot_be_loaded
run_test keeps_automatic_backups_paused_after_failed_restore
run_test leaves_stopped_automatic_backups_alone

printf '\n%s passed, %s failed, %s skipped\n' "$passed" "$failed" "$skipped"
[ "$failed" -eq 0 ]
