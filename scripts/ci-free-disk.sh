#!/bin/sh
# Frees disk on a GitHub-hosted runner before Docker builds, when it is short: removes preinstalled toolchains this
# repository never uses (the Android SDK, .NET, Haskell and the CodeQL bundle; CodeQL runs in its own workflow), in
# parallel. Skipped when at least MIN_FREE_GB (default 40) is free already: the removal takes over a minute.
set -eu

min_free_gb="${MIN_FREE_GB:-40}"
free_gb="$(df --block-size=1G --output=avail / | tail -n 1 | tr -d ' ')"
echo "Free: ${free_gb}G"
if [ "$free_gb" -ge "$min_free_gb" ]; then
  echo "At least ${min_free_gb}G free: nothing to remove."
  exit 0
fi

for directory in /usr/local/lib/android /usr/share/dotnet /opt/ghc /usr/local/.ghcup /opt/hostedtoolcache/CodeQL; do
  sudo rm -rf "$directory" &
done
wait
echo "Free after: $(df --human-readable --output=avail / | tail -n 1)"
