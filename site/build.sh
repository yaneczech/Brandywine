#!/bin/sh
# Puts the website together: site/ plus the logo and the README's screenshots,
# which are kept only in docs/assets, and the version from app/package.json in
# place of {{version}}. Usage: site/build.sh [output folder]
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
out=${1:-"$root/dist/site"}
mkdir -p "$out/assets"
cp -R "$root/site/." "$out"
rm -f "$out/build.sh"
cp "$root/docs/assets/logo.svg" "$root/docs/assets/logo-white.svg" "$root/docs/assets/favicon.png" "$out/assets/"
cp -R "$root/docs/assets/screenshots" "$out/assets/"
version=$(sed -n 's/^[[:space:]]*"version": "\([0-9][0-9A-Za-z.+-]*\)".*/\1/p' "$root/app/package.json" | head -n 1)
[ -n "$version" ] || { echo 'No version in app/package.json' >&2; exit 1; }
for page in index.html cs/index.html; do
	sed "s/{{version}}/$version/g" "$root/site/$page" > "$out/$page"
done
echo "$out"
