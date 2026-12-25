#!/usr/bin/env bash
# Pulls official images for CI and tags them with their short names.
# Runners share addresses, so any one public registry can refuse a pull because
# of its limits. All three serve the same images.
set -euo pipefail

pull() {
	for attempt in 1 2 3; do
		for registry in mirror.gcr.io/library public.ecr.aws/docker/library docker.io/library; do
			if docker pull --quiet "$registry/$1"; then
				docker tag "$registry/$1" "$1"
				return 0
			fi
		done
		sleep $((attempt * 10))
	done
	echo "::error::No registry served $1"
	return 1
}

for image in "$@"; do
	pull "$image"
done
