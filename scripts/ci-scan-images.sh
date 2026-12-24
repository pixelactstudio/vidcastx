#!/bin/sh
# Scans images for known vulnerabilities with the pinned Trivy image. Prints every HIGH and CRITICAL finding,
# writes one SARIF report per image to $SCAN_SARIF_DIRECTORY when it is set (for GitHub code scanning), and fails
# when an image has a CRITICAL vulnerability that has a fix: update the base image or the package, or, when the
# finding does not apply, list it in .trivyignore with the reason. With SCAN_REPORT_ONLY=true such an image is a
# warning instead of a failure (pull requests, until the images are clean).
#
# Trivy looks for linux/amd64 in a registry image. Set SCAN_PLATFORM (linux/arm64) for one that has no amd64 build.
#
#   scripts/ci-scan-images.sh <image>...     (local or registry references)
set -eu

[ "$#" -gt 0 ] || {
  echo "usage: $0 <image>..." >&2
  exit 2
}

# renovate: datasource=docker depName=aquasec/trivy
trivy_image="aquasec/trivy:0.76.2@sha256:8f6bb947dbc528902e11f2f5be52f7b519f6a39d5d148f41166f2040499768fb"
root="$(git rev-parse --show-toplevel)"
cache="${TRIVY_CACHE_DIRECTORY:-$HOME/.cache/trivy}"
mkdir -p "$cache"
# Registry credentials (`docker login`), for images that are not public yet.
docker_config="${DOCKER_CONFIG:-$HOME/.docker}/config.json"
[ -f "$docker_config" ] || {
  docker_config="$(mktemp)"
  echo '{}' >"$docker_config"
}
status=0

trivy() {
  docker run --rm \
    -v /var/run/docker.sock:/var/run/docker.sock \
    -v "$cache:/root/.cache/trivy" \
    -v "$root/.trivyignore:/work/.trivyignore:ro" \
    -v "$docker_config:/root/.docker/config.json:ro" \
    ${SCAN_SARIF_DIRECTORY:+-v "$SCAN_SARIF_DIRECTORY:/sarif"} \
    -w /work \
    "$trivy_image" image --scanners vuln --ignorefile /work/.trivyignore \
    ${SCAN_PLATFORM:+--platform "$SCAN_PLATFORM"} "$@"
}

for image in "$@"; do
  echo "::group::Trivy: $image"
  trivy --severity HIGH,CRITICAL --format table "$image"
  echo "::endgroup::"
  if [ -n "${SCAN_SARIF_DIRECTORY:-}" ]; then
    name="$(printf '%s' "$image" | tr '/:@' '___')"
    trivy --severity HIGH,CRITICAL --format sarif --output "/sarif/$name.sarif" "$image"
  fi
  if ! trivy --severity CRITICAL --ignore-unfixed --exit-code 1 --quiet --format table "$image" >/dev/null; then
    if [ "${SCAN_REPORT_ONLY:-false}" = true ]; then
      echo "::warning::$image has a CRITICAL vulnerability with a fix available (see the table above)"
    else
      echo "::error::$image has a CRITICAL vulnerability with a fix available (see the table above)"
      status=1
    fi
  fi
done

exit "$status"
