#!/bin/sh
# Frees disk on a GitHub-hosted runner before Docker builds: removes preinstalled toolchains this repository
# never uses (the Android SDK, .NET, Haskell and the CodeQL bundle; CodeQL runs in its own workflow), in parallel,
# and prints the free space before and after.
set -eu

echo "Free before: $(df --human-readable --output=avail / | tail -n 1)"
for directory in /usr/local/lib/android /usr/share/dotnet /opt/ghc /usr/local/.ghcup /opt/hostedtoolcache/CodeQL; do
  sudo rm -rf "$directory" &
done
wait
echo "Free after: $(df --human-readable --output=avail / | tail -n 1)"
