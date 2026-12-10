# Third-party notices

Vidcastx's own code is under the [MIT license](LICENSE). The images we publish to `ghcr.io/pixelactstudio` also
contain software by others, under its own licenses. This file names the parts that matter for redistribution; the
complete, per-package list of each image is its SBOM.

## What each image contains

| Image                  | Base and runtime                                     | Notable components and licenses                                                                       | Image license label         |
| ---------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------- |
| `vidcastx-api`         | Debian (`debian:trixie-slim`), a Bun-compiled binary | Bun (MIT; its JavaScriptCore engine is LGPL-2.0), the npm dependencies bundled into the binary        | `MIT`                       |
| `vidcastx-app`         | Debian (`node:*-bookworm-slim`), Node.js (MIT)       | The npm dependencies of the web app                                                                   | `MIT`                       |
| `vidcastx-transcoder`  | Debian (`node:*-bookworm-slim`), Node.js (MIT)       | Debian's `ffmpeg` package: FFmpeg built with `--enable-gpl`, linking libx264 (GPL-2.0-or-later)        | `MIT AND GPL-2.0-or-later`  |
| `vidcastx-live-worker` | Debian (`node:*-bookworm-slim`), Node.js (MIT)       | Debian's `ffmpeg` package, as above                                                                   | `MIT AND GPL-2.0-or-later`  |

Every Debian package keeps its copyright file under `/usr/share/doc/<package>/copyright` in the image. FFmpeg's
source is available from Debian (`apt-get source ffmpeg` for the version in the image) and from
<https://ffmpeg.org>. Vidcastx runs FFmpeg as a separate program; the worker code does not link to it.

The npm dependencies are almost all under permissive licenses (MIT, ISC, Apache-2.0, BSD). The SBOM lists each one
with its license.

## Reading an image's SBOM

Each release attaches an SPDX SBOM and a build provenance attestation to every image:

```bash
docker buildx imagetools inspect ghcr.io/pixelactstudio/vidcastx-transcoder:1.2.3 --format '{{ json .SBOM }}'
```

## Images the compose files pull from their publishers

`docker-compose.prod.yml` and `docker-compose.live-node.yml` also run images that Vidcastx does not build or
redistribute; they are pulled from their own publishers under their own licenses:

| Image                                | License                                                                                 |
| ------------------------------------ | --------------------------------------------------------------------------------------- |
| `pgvector/pgvector` (PostgreSQL)     | PostgreSQL License                                                                      |
| `redis` 7.4                          | Redis Source Available License 2.0 or SSPL 1.0 (source-available, not OSI open source) |
| `cgr.dev/chainguard/minio`, `minio-client` | AGPL-3.0                                                                          |
| `bluenviron/mediamtx`                | MIT (its `-ffmpeg` variant adds Alpine's FFmpeg, GPL)                                   |
| `coturn/coturn`                      | BSD-3-Clause                                                                            |
