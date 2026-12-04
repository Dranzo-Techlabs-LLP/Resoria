#!/bin/bash
# Receives a Resoria package from GitHub Actions and deploys it.
#
# Lives at /root/resoria-ci-receive.sh and is the ONLY thing the CI key may
# run: its line in /root/.ssh/authorized_keys starts with
#   command="/root/resoria-ci-receive.sh",restrict
# The workflow pipes the zip into stdin and passes "<zip name> <commit>".
#
# Refuses a first install (that one prints the admin password, which must not
# land in the GitHub log): do the first install by hand, see DEPLOY.md.
set -euo pipefail

U=resoriaevora
H=/home/$U
DEPLOY=/root/deploy-resoria.sh
KEEP_ZIPS=5       # newest CI packages kept in $H
KEEP_BACKUPS=10   # newest public_html backups kept in $H
fail() { printf 'STOPPED: %s\n' "$*" >&2; exit 1; }

# ---- What the workflow asked for: "resoria-deploy-YYYYMMDD-HHMM.zip abc1234"
read -r NAME SHA EXTRA <<<"${SSH_ORIGINAL_COMMAND:-}" || true
[[ "${NAME:-}" =~ ^resoria-deploy-[0-9]{8}-[0-9]{4}\.zip$ ]] || fail "bad package name"
[[ "${SHA:-}" =~ ^[0-9a-f]{7,40}$ ]] || fail "bad commit id"
[ -z "${EXTRA:-}" ] || fail "unexpected arguments"
[ -f "$DEPLOY" ] || fail "$DEPLOY is missing"
[ -f $H/public_html/api/config.php ] || fail "no api/config.php yet: do the first install by hand (DEPLOY.md), then CI takes over"

# ---- One deploy at a time
exec 9>/root/.resoria-ci.lock
flock -w 600 9 || fail "another deploy is still running"

# ---- Save the zip (max 200 MB) and check it before touching the site
TMP=$(mktemp "$H/.ci-upload.XXXXXX")
trap 'rm -f "$TMP"' EXIT
head -c 200000000 > "$TMP"
[ -s "$TMP" ] || fail "empty upload"
unzip -tq "$TMP" >/dev/null || fail "the upload is not a valid zip"
LIST=$(unzip -Z1 "$TMP")
grep -qx 'api/index.php' <<<"$LIST" || fail "the package has no api/index.php"
grep -qx 'admin/index.html' <<<"$LIST" || fail "the package has no admin/index.html"
! grep -qx 'api/config.php' <<<"$LIST" || fail "the package contains api/config.php"
! grep -q '\.\./' <<<"$LIST" || fail "the package has paths outside public_html"
mv "$TMP" "$H/$NAME"
chown root:root "$H/$NAME"
chmod 600 "$H/$NAME"
echo "Received $NAME (commit $SHA, $(du -h "$H/$NAME" | cut -f1))"

# ---- Deploy (the server IP is hidden from the GitHub log: the site is behind Cloudflare)
# (the same lookup as deploy-resoria.sh: the domain's userdata, the account file, the main IP)
DOMAIN=$(awk '/^main_domain:/{print $2}' /var/cpanel/userdata/$U/main)
IP=$(awk '/^ip:/{print $2; exit}' "/var/cpanel/userdata/$U/$DOMAIN" 2>/dev/null || true)
[ -n "$IP" ] || IP=$(awk -F= '/^IP=/{print $2; exit}' "/var/cpanel/users/$U" 2>/dev/null || true)
[ -n "$IP" ] || IP=$( { tr -d '[:space:]' < /var/cpanel/mainip; } 2>/dev/null || true)
[[ "$IP" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || IP=''
# Hide that IP; if none was found, hide every IPv4 address instead (sed "s//…/" would fail)
if [ -n "$IP" ]; then MASK="s/${IP//./\\.}/[server]/g"; else MASK='s/[0-9]{1,3}(\.[0-9]{1,3}){3}/[address]/g'; fi
set +e
bash "$DEPLOY" 2>&1 | sed -E "$MASK"
STATUS=${PIPESTATUS[0]}
set -e
[ "$STATUS" = 0 ] || fail "deploy-resoria.sh failed (exit $STATUS); the backup it made is listed above"

# ---- Housekeeping: keep the newest packages and backups only
{ ls -t $H/resoria-deploy-*.zip 2>/dev/null || true; } | tail -n +$((KEEP_ZIPS + 1)) | xargs -r rm -f
{ ls -t $H/public_html-backup-*.tar.gz 2>/dev/null || true; } | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm -f
echo "Deployed commit $SHA"
