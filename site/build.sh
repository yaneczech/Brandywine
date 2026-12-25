#!/bin/sh
# Puts the website together: site/ plus the logo and the README's screenshots,
# which are kept only in docs/assets. Usage: site/build.sh [output folder]
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
out=${1:-"$root/dist/site"}
mkdir -p "$out/assets"
cp -R "$root/site/." "$out"
rm -f "$out/build.sh"
cp "$root/docs/assets/logo.svg" "$root/docs/assets/logo-white.svg" "$root/docs/assets/favicon.png" "$out/assets/"
cp -R "$root/docs/assets/screenshots" "$out/assets/"
echo "$out"
