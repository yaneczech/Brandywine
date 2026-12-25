#!/bin/sh
# Brandywine automatic backups. Runs in the optional "backup" Compose service
# (COMPOSE_PROFILES=backup; see docs/INSTALL.md → Automatic backups) and uses
# only what the postgres:16-alpine image ships: pg_dump, pg_restore, psql and
# BusyBox. No Docker socket, no cron on the host.
#
#   sh auto-backup.sh run      back up whenever one is due (default; never exits)
#   sh auto-backup.sh once     back up now if one is due, then exit
#   sh auto-backup.sh health   exit 0 if the newest snapshot is fresh (healthcheck)
#   sh auto-backup.sh status   print the state; exit status as for health
#
# Each snapshot is $BACKUP_DIR/auto-<UTC time>/ with the files of
# `./brandywine backup` (database.dump, uploads.tar.gz, plugins.tar.gz,
# manifest.txt, SHA256SUMS), so `./brandywine restore` takes it unchanged.
# Nothing is dumped until the app has applied its database migrations (a
# positive count in drizzle.__drizzle_migrations); otherwise the attempt fails
# and is retried like any other failure.
# It is built in the hidden .auto-backup/ folder and renamed into place only
# after every file is verified; manifest.txt marks it with source=automatic.
# Old snapshots are removed only after a new one succeeded, only if they carry
# that mark, and never the newest one. Anything else in the folder is left alone.
set -u
umask 077
# No AppleDouble ._ files when the tests run this with macOS tar
export COPYFILE_DISABLE=1

BACKUP_DIR=${BACKUP_DIR:-/backups}
UPLOADS_DIR=${BACKUP_UPLOADS_DIR:-/data/uploads}
PLUGINS_DIR=${BACKUP_PLUGINS_DIR:-/data/runtime-plugins}
INTERVAL_HOURS=${BACKUP_INTERVAL_HOURS:-24}
RETENTION_DAYS=${BACKUP_RETENTION_DAYS:-14}
CHECK_SECONDS=${BACKUP_CHECK_SECONDS:-300}
# After a failed or interrupted attempt, wait this long before the next one
RETRY_SECONDS=3600
# On start-up (run), wait at most this long for the app to apply its database
# migrations before the first attempt, checking every READY_POLL_SECONDS
READY_WAIT_SECONDS=600
READY_POLL_SECONDS=10
STATE_DIR="$BACKUP_DIR/.auto-backup"

LAST_ATTEMPT=''
MIGRATIONS=''
STAGING=''
SLEEP_PID=''
REASON=''
PROBLEM=''

log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
now() { date -u +%s; }

# A whole number, 1 or more, without leading zeros
is_count() {
	case "$1" in ''|0*|*[!0-9]*) return 1 ;; esac
}

check_config() {
	is_count "$INTERVAL_HOURS" || { log "BACKUP_INTERVAL_HOURS must be a whole number of hours, 1 or more (is: $INTERVAL_HOURS)."; return 1; }
	is_count "$RETENTION_DAYS" || { log "BACKUP_RETENTION_DAYS must be a whole number of days, 1 or more (is: $RETENTION_DAYS)."; return 1; }
	is_count "$CHECK_SECONDS" || { log "BACKUP_CHECK_SECONDS must be a whole number of seconds, 1 or more (is: $CHECK_SECONDS)."; return 1; }
	INTERVAL=$((INTERVAL_HOURS * 3600))
	RETENTION=$((RETENTION_DAYS * 86400))
}

sha256() {
	if command -v sha256sum >/dev/null 2>&1; then sha256sum "$@"; else shasum -a 256 "$@"; fi
}

# ── Snapshots and state ──────────────────────────────────────────────────────
manifest_value() {
	sed -n "s/^$2=//p" "$1/manifest.txt" 2>/dev/null | tail -n 1
}

# Completed snapshots made by this script, oldest first, as "EPOCH PATH"
own_snapshots() {
	for _d in "$BACKUP_DIR"/auto-*; do
		[ -d "$_d" ] && [ ! -L "$_d" ] && [ -f "$_d/SHA256SUMS" ] || continue
		[ "$(manifest_value "$_d" source)" = automatic ] || continue
		_e=$(manifest_value "$_d" created_epoch)
		case "$_e" in ''|*[!0-9]*) continue ;; esac
		printf '%s %s\n' "$_e" "$_d"
	done
}

newest_snapshot() { own_snapshots | tail -n 1; }

# State files in .auto-backup/ hold one line: "EPOCH ISO-TIME DETAIL"
state_epoch() {
	_v=$(cut -d ' ' -f 1 "$STATE_DIR/$1" 2>/dev/null) || _v=''
	case "$_v" in ''|*[!0-9]*) _v='' ;; esac
	printf '%s' "$_v"
}

write_state() {
	printf '%s\n' "$2" > "$STATE_DIR/.$1.tmp" && mv -f "$STATE_DIR/.$1.tmp" "$STATE_DIR/$1"
}

# Leftovers of a run that was stopped half-way (container stopped or killed)
clean_leftovers() {
	for _d in "$STATE_DIR"/staging.* "$STATE_DIR"/delete.*; do
		[ -e "$_d" ] || continue
		rm -rf -- "$_d" && log "Removed ${_d##*/}, left over from an interrupted run."
	done
}

# Due when the newest snapshot is at least one interval old (or there is none),
# but not within RETRY_SECONDS of an attempt that did not produce a snapshot
due() {
	_now=$(now)
	_last=''
	_newest=$(newest_snapshot)
	if [ -n "$_newest" ]; then
		_last=${_newest%% *}
		[ $((_now - _last)) -ge "$INTERVAL" ] || return 1
	fi
	_attempt=$(state_epoch last-attempt)
	if [ -n "$LAST_ATTEMPT" ] && { [ -z "$_attempt" ] || [ "$LAST_ATTEMPT" -gt "$_attempt" ]; }; then
		_attempt=$LAST_ATTEMPT
	fi
	if [ -n "$_attempt" ] && { [ -z "$_last" ] || [ "$_attempt" -gt "$_last" ]; }; then
		[ $((_now - _attempt)) -ge "$RETRY_SECONDS" ] || return 1
	fi
	return 0
}

# ── Making a snapshot ────────────────────────────────────────────────────────
# archive SRC_DIR OUT — gzip-compressed tar of SRC_DIR, failing if tar fails
archive() {
	[ -d "$1" ] || return 1
	rm -f -- "$2.failed"
	{ tar -cf - -C "$1" . || : > "$2.failed"; } | gzip -c > "$2" || return 1
	if [ -e "$2.failed" ]; then rm -f -- "$2.failed"; return 1; fi
}

# The same checks ./brandywine restore makes before it accepts a backup
verify_snapshot() {
	for _f in database.dump uploads.tar.gz plugins.tar.gz manifest.txt SHA256SUMS; do
		[ -s "$1/$_f" ] || { REASON="verification failed: $_f is missing or empty"; return 1; }
	done
	[ "$(dd if="$1/database.dump" bs=5 count=1 2>/dev/null)" = PGDMP ] \
		|| { REASON='verification failed: database.dump is not a PostgreSQL custom-format dump'; return 1; }
	# Reads the whole dump (catalogue and data) without touching a database
	pg_restore --file=/dev/null "$1/database.dump" >/dev/null \
		|| { REASON='verification failed: pg_restore cannot read database.dump'; return 1; }
	for _f in uploads.tar.gz plugins.tar.gz; do
		# GNU tar exits 0 for short non-tar data with no entries; every archive
		# made here (tar -C DIR .) has at least "./". The listing is streamed;
		# tar's exit status follows as a marker line, so a failing tar rejects.
		{ gzip -dc < "$1/$_f" >/dev/null \
			&& { tar -tzf - < "$1/$_f"; printf '\ntar-exit=%s\n' "$?"; } \
				| awk '{ if (prev != "") n++; prev = $0 } END { exit !(prev == "tar-exit=0" && n > 0) }'; } 2>/dev/null \
			|| { REASON="verification failed: $_f is not a complete gzip-compressed tar archive"; return 1; }
	done
	[ "$(wc -l < "$1/SHA256SUMS" | tr -d ' ')" = 3 ] && (cd -- "$1" && sha256 -c SHA256SUMS) >/dev/null 2>&1 \
		|| { REASON='verification failed: SHA256SUMS does not match the files'; return 1; }
}

# Sets MIGRATIONS to the number of applied database migrations, 1 or more.
# Fails (with REASON) when psql fails, the table is missing, or the count is
# zero or not a number: the app has not set up the database (yet), and a dump
# of it would be an empty, useless "backup".
# Connection settings come from PGHOST, PGUSER, PGPASSWORD and PGDATABASE.
check_migrations() {
	MIGRATIONS=''
	_out=$(PGCONNECT_TIMEOUT=${PGCONNECT_TIMEOUT:-10} \
		psql -X -v ON_ERROR_STOP=1 -Atc 'SELECT count(*) FROM drizzle.__drizzle_migrations') \
		|| { REASON='cannot read the database migrations (database unreachable or not set up by the app yet)'; return 1; }
	case "$_out" in
		'') REASON='psql returned no migration count'; return 1 ;;
		0) REASON='no database migrations are applied yet (migration_count=0)'; return 1 ;;
	esac
	if ! is_count "$_out"; then
		# One short line, safe for the log and the state file
		REASON="psql returned an invalid migration count: $(printf '%s' "$_out" | tr -c 'A-Za-z0-9._-' '?' | cut -c 1-40)"
		return 1
	fi
	MIGRATIONS=$_out
}

# Start-up only: wait (bounded) until the app has applied its migrations, so
# the first attempt after `docker compose up` does not fail and then wait an
# hour. Gives up quietly after READY_WAIT_SECONDS; the attempt that follows
# then fails with the reason and is retried as usual.
wait_for_migrations() {
	_until=$(($(now) + READY_WAIT_SECONDS))
	_said=''
	until check_migrations 2>/dev/null; do
		[ "$(now)" -lt "$_until" ] || return 1
		[ -n "$_said" ] || { log "Waiting up to $((READY_WAIT_SECONDS / 60)) min for the app to set up the database ($REASON)."; _said=1; }
		pause "$READY_POLL_SECONDS"
	done
}

# build_snapshot DIR EPOCH ISO-TIME
build_snapshot() {
	# Before anything is written: never dump a database without migrations
	check_migrations || return 1
	mkdir -- "$1" || { REASON='cannot create the staging folder'; return 1; }
	# Connection settings come from PGHOST, PGUSER, PGPASSWORD and PGDATABASE
	pg_dump -Fc > "$1/database.dump" || { REASON='pg_dump could not dump the database'; return 1; }
	archive "$UPLOADS_DIR" "$1/uploads.tar.gz" || { REASON="cannot archive the uploads ($UPLOADS_DIR)"; return 1; }
	archive "$PLUGINS_DIR" "$1/plugins.tar.gz" || { REASON="cannot archive the runtime plugins ($PLUGINS_DIR)"; return 1; }
	# Image names come from docker-compose.yml: without the Docker socket the
	# service cannot look up the exact image IDs a manual backup records
	{
		printf 'created_at=%s\nmigration_count=%s\n' "$3" "$MIGRATIONS"
		printf 'brandywine_version=%s\n' "${BRANDYWINE_VERSION:-unknown}"
		printf 'app_image=%s\nworker_image=%s\n' "${BRANDYWINE_APP_IMAGE:-unknown}" "${BRANDYWINE_WORKER_IMAGE:-unknown}"
		printf 'source=automatic\ncreated_epoch=%s\n' "$2"
	} > "$1/manifest.txt" \
		|| { REASON='cannot write manifest.txt'; return 1; }
	(cd -- "$1" && sha256 database.dump uploads.tar.gz plugins.tar.gz > SHA256SUMS) \
		|| { REASON='cannot write SHA256SUMS'; return 1; }
	verify_snapshot "$1"
}

# prune NEW_SNAPSHOT — removes own snapshots older than the retention period,
# except NEW_SNAPSHOT and the newest one
prune() {
	_cutoff=$(($(now) - RETENTION))
	_newest=$(newest_snapshot)
	_newest=${_newest#* }
	own_snapshots | while IFS= read -r _line; do
		_d=${_line#* }
		[ "$_d" != "$1" ] && [ "$_d" != "$_newest" ] || continue
		[ "${_line%% *}" -lt "$_cutoff" ] || continue
		# Out of sight in one rename, so a half-deleted snapshot is never listed
		_trash="$STATE_DIR/delete.${_d##*/}"
		if mv -- "$_d" "$_trash" && rm -rf -- "$_trash"; then
			log "Removed ${_d##*/} (older than $RETENTION_DAYS days)."
		else
			log "Warning: could not remove ${_d##*/}."
		fi
	done
}

backup_now() {
	# shellcheck disable=SC2046 # three words on purpose
	set -- $(date -u '+%s %Y%m%dT%H%M%SZ %Y-%m-%dT%H:%M:%SZ')
	_epoch=$1; _name="auto-$2"; _iso=$3
	LAST_ATTEMPT=$_epoch
	if ! mkdir -p "$STATE_DIR" 2>/dev/null || ! write_state last-attempt "$_epoch $_iso $_name" 2>/dev/null; then
		log "Backup failed: cannot write to $BACKUP_DIR. Check that the folder exists and belongs to the user the backup service runs as (BACKUP_UID/BACKUP_GID). Retrying in about an hour."
		return 1
	fi
	clean_leftovers
	log "Starting backup $_name."
	STAGING="$STATE_DIR/staging.$2"
	REASON=''
	if build_snapshot "$STAGING" "$_epoch" "$_iso"; then
		if [ -e "$BACKUP_DIR/$_name" ]; then
			REASON="$_name already exists"
		else
			sync 2>/dev/null || true
			# The only step that makes the snapshot visible: one rename
			if mv -- "$STAGING" "$BACKUP_DIR/$_name"; then
				STAGING=''
				sync 2>/dev/null || true
				write_state last-success "$_epoch $_iso $_name" || log 'Warning: could not record the success.'
				log "Backup complete: $_name"
				prune "$BACKUP_DIR/$_name"
				return 0
			fi
			REASON='cannot move the snapshot into place'
		fi
	fi
	rm -rf -- "$STAGING"
	STAGING=''
	write_state last-failure "$_epoch $_iso $REASON" || true
	log "Backup failed: $REASON. Retrying in about an hour; existing snapshots are kept."
	return 1
}

# ── Health and status ────────────────────────────────────────────────────────
# Healthy while the newest snapshot is at most two intervals old. Before the
# first snapshot: healthy until an attempt fails or takes longer than an interval.
check_health() {
	PROBLEM=''
	if [ ! -d "$BACKUP_DIR" ] || [ ! -w "$BACKUP_DIR" ]; then
		PROBLEM="cannot write to $BACKUP_DIR"; return 1
	fi
	_now=$(now)
	_newest=$(newest_snapshot)
	if [ -n "$_newest" ]; then
		_age=$((_now - ${_newest%% *}))
		[ "$_age" -gt $((2 * INTERVAL)) ] || return 0
		PROBLEM="the newest snapshot is $((_age / 3600)) h old (one is expected every $INTERVAL_HOURS h)"
		return 1
	fi
	if [ -s "$STATE_DIR/last-failure" ]; then
		PROBLEM='there is no snapshot yet and the last attempt failed'; return 1
	fi
	_attempt=$(state_epoch last-attempt)
	if [ -n "$_attempt" ] && [ $((_now - _attempt)) -gt "$INTERVAL" ]; then
		PROBLEM='the first backup has not finished'; return 1
	fi
	return 0
}

show_status() {
	check_config >/dev/null || { echo 'Problem       invalid settings; see: docker compose logs backup'; return 1; }
	printf 'Schedule      every %s h, snapshots kept for %s days\n' "$INTERVAL_HOURS" "$RETENTION_DAYS"
	_newest=$(newest_snapshot)
	if [ -n "$_newest" ]; then
		_d=${_newest#* }
		printf 'Last success  %s (%s, %s h ago)\n' "$(manifest_value "$_d" created_at)" "${_d##*/}" "$((($(now) - ${_newest%% *}) / 3600))"
	else
		echo 'Last success  none yet'
	fi
	_failure=$(cut -d ' ' -f 2- "$STATE_DIR/last-failure" 2>/dev/null) || _failure=''
	printf 'Last failure  %s\n' "${_failure:-none}"
	printf 'Snapshots     %s\n' "$(own_snapshots | wc -l | tr -d ' ')"
	if check_health; then
		echo 'State         up to date'
	else
		printf 'Problem       %s\n' "$PROBLEM"
		return 1
	fi
}

# ── Main ─────────────────────────────────────────────────────────────────────
on_signal() {
	[ -z "$SLEEP_PID" ] || kill "$SLEEP_PID" 2>/dev/null
	# An unfinished snapshot is never published; drop what was written so far
	[ -z "$STAGING" ] || rm -rf -- "$STAGING"
	log 'Stopped.'
	exit 143
}

pause() {
	sleep "$1" &
	SLEEP_PID=$!
	wait "$SLEEP_PID"
	SLEEP_PID=''
}

case "${1:-run}" in
	run)
		trap on_signal TERM INT
		if ! check_config; then
			# Not a restart loop: wait for the settings to be fixed
			pause 3600
			exit 1
		fi
		log "Automatic backups every $INTERVAL_HOURS h into $BACKUP_DIR, kept for $RETENTION_DAYS days."
		[ -w "$BACKUP_DIR" ] || log "Warning: cannot write to $BACKUP_DIR."
		waited=''
		while :; do
			if due; then
				if [ -z "$waited" ]; then waited=1; wait_for_migrations || true; fi
				backup_now || true
			fi
			pause "$CHECK_SECONDS"
		done ;;
	once)
		trap on_signal TERM INT
		check_config || exit 1
		if due; then backup_now; else log 'No backup due.'; fi ;;
	health)
		check_config >/dev/null || exit 1
		check_health ;;
	status)
		show_status ;;
	*)
		echo 'Usage: auto-backup.sh run|once|health|status' >&2
		exit 2 ;;
esac
