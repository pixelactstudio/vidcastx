# Third-party notices

Vidcastx's own code is under the [MIT license](LICENSE). The images we publish to `ghcr.io/pixelactstudio` also
contain software by others, under its own licenses. This file names the parts that matter for redistribution; the
complete, per-package list of each image is its SBOM.

## What each image contains

| Image                  | Base and runtime                                     | Notable components and licenses                                                                 | Image license label        |
| ---------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------- | -------------------------- |
| `vidcastx-api`         | Debian (`debian:trixie-slim`), a Bun-compiled binary | Bun (MIT; its JavaScriptCore engine is LGPL-2.0), the npm dependencies bundled into the binary  | `MIT`                      |
| `vidcastx-app`         | Debian (`node:*-bookworm-slim`), Node.js (MIT)       | The npm dependencies of the web app                                                             | `MIT`                      |
| `vidcastx-transcoder`  | Debian (`node:*-bookworm-slim`), Node.js (MIT)       | Debian's `ffmpeg` package: FFmpeg built with `--enable-gpl`, linking libx264 (GPL-2.0-or-later) | `MIT AND GPL-2.0-or-later` |
| `vidcastx-live-worker` | Debian (`node:*-bookworm-slim`), Node.js (MIT)       | Debian's `ffmpeg` package, as above                                                             | `MIT AND GPL-2.0-or-later` |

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

| Image                                      | License                                                                                |
| ------------------------------------------ | -------------------------------------------------------------------------------------- |
| `pgvector/pgvector` (PostgreSQL)           | PostgreSQL License                                                                     |
| `redis` 7.4                                | Redis Source Available License 2.0 or SSPL 1.0 (source-available, not OSI open source) |
| `cgr.dev/chainguard/minio`, `minio-client` | AGPL-3.0                                                                               |
| `bluenviron/mediamtx`                      | MIT (its `-ffmpeg` variant adds Alpine's FFmpeg, GPL)                                  |
| `coturn/coturn`                            | BSD-3-Clause                                                                           |

## Footage in the documentation's screenshots

The videos shown in `apps/docs/public/images/dashboard` come from Wikimedia Commons. Their stills are cropped and
scaled, and stay under the license of the video they are taken from.

| Video                                                                                                                                                                                       | Author                                                                                       | License                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| [Bergeenden en eidereenden op het wad-4714656](https://commons.wikimedia.org/wiki/File:Bergeenden_en_eidereenden_op_het_wad-4714656.webm)                                                   | Marc Plomp                                                                                   | [CC BY-SA 3.0 nl](https://creativecommons.org/licenses/by-sa/3.0/nl/deed.en) |
| [De Schorren bij laag water-4676917](https://commons.wikimedia.org/wiki/File:De_Schorren_bij_laag_water-4676917.webm)                                                                       | Marc Plomp                                                                                   | [CC BY-SA 3.0 nl](https://creativecommons.org/licenses/by-sa/3.0/nl/deed.en) |
| [Dwerginktvis verscholen in het zand en onrustig rond zwemmend-4931665](https://commons.wikimedia.org/wiki/File:Dwerginktvis_verscholen_in_het_zand_en_onrustig_rond_zwemmend-4931665.webm) | Peter van Rodijnen                                                                           | [CC BY-SA 3.0 nl](https://creativecommons.org/licenses/by-sa/3.0/nl/deed.en) |
| [Gewone zeester samen gekluwd om een messchelp-4931681](https://commons.wikimedia.org/wiki/File:Gewone_zeester_samen_gekluwd_om_een_messchelp-4931681.webm)                                 | Peter van Rodijnen                                                                           | [CC BY-SA 3.0 nl](https://creativecommons.org/licenses/by-sa/3.0/nl/deed.en) |
| [Grote sterns op de Hollumer Kwelder en Vogelpolle-4804246](https://commons.wikimedia.org/wiki/File:Grote_sterns_op_de_Hollumer_Kwelder_en_Vogelpolle-4804246.webm)                         | Marc Plomp                                                                                   | [CC BY-SA 3.0 nl](https://creativecommons.org/licenses/by-sa/3.0/nl/deed.en) |
| [Haringvangst op de Waddenzee en verkoop in Wieringen](https://commons.wikimedia.org/wiki/File:Haringvangst_op_de_Waddenzee_en_verkoop_in_Wieringen.webm)                                   | Polygoon Hollands Nieuws (producent) / Nederlands Instituut voor Beeld en Geluid (beheerder) | Public domain                                                                |
| [Heremietkreeften begroeid met zeerasp-4885763](https://commons.wikimedia.org/wiki/File:Heremietkreeften_begroeid_met_zeerasp-4885763.webm)                                                 | Klaudie Bartelink                                                                            | [CC BY-SA 3.0 nl](https://creativecommons.org/licenses/by-sa/3.0/nl/deed.en) |
| [Kitesurfen op de Noordsvaarder-4804195](https://commons.wikimedia.org/wiki/File:Kitesurfen_op_de_Noordsvaarder-4804195.webm)                                                               | Marc Plomp                                                                                   | [CC BY-SA 3.0 nl](https://creativecommons.org/licenses/by-sa/3.0/nl/deed.en) |
| [Kotter op de Waddenzee-4714713](https://commons.wikimedia.org/wiki/File:Kotter_op_de_Waddenzee-4714713.webm)                                                                               | Marc Plomp                                                                                   | [CC BY-SA 3.0 nl](https://creativecommons.org/licenses/by-sa/3.0/nl/deed.en) |
| [Monitoring grey seals in Pembrokeshire, Wales](https://commons.wikimedia.org/wiki/File:Monitoring_grey_seals_in_Pembrokeshire,_Wales.webm)                                                 | Natural Resources Wales / Cyfoeth Naturiol Cymru                                             | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0)               |
| [Overtocht naar Terschelling-4804212](https://commons.wikimedia.org/wiki/File:Overtocht_naar_Terschelling-4804212.webm)                                                                     | Marc Plomp                                                                                   | [CC BY-SA 3.0 nl](https://creativecommons.org/licenses/by-sa/3.0/nl/deed.en) |
| [Reddingsboot-4714735](https://commons.wikimedia.org/wiki/File:Reddingsboot-4714735.webm)                                                                                                   | Marc Plomp                                                                                   | [CC BY-SA 3.0 nl](https://creativecommons.org/licenses/by-sa/3.0/nl/deed.en) |
| [Rotganzen op wad bij zonsopkomst-4714658](https://commons.wikimedia.org/wiki/File:Rotganzen_op_wad_bij_zonsopkomst-4714658.webm)                                                           | Marc Plomp                                                                                   | [CC BY-SA 3.0 nl](https://creativecommons.org/licenses/by-sa/3.0/nl/deed.en) |
| [Royal Sovereign Lighthouse drone visit](https://commons.wikimedia.org/wiki/File:Royal_Sovereign_Lighthouse_drone_visit.webm)                                                               | Alexis Markwick                                                                              | [CC0](http://creativecommons.org/publicdomain/zero/1.0/deed.en)              |
| [The Flamboyant Cuttlefish Romance Indonesia 2020](https://commons.wikimedia.org/wiki/File:The_Flamboyant_Cuttlefish_Romance_Indonesia_2020.webm)                                           | Adventure Anonymous                                                                          | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0)                     |
| [Van Zuiderzee tot IJsselmeer en Waddenzee 1](https://commons.wikimedia.org/wiki/File:Van_Zuiderzee_tot_IJsselmeer_en_Waddenzee_1.webm)                                                     | wikipedia:nl:Willy Mullens / wikipedia:nl:Haghefilm                                          | Public domain                                                                |
| [Vlieland scheepvaart Waddenzee Noordzee-4804210](https://commons.wikimedia.org/wiki/File:Vlieland_scheepvaart_Waddenzee_Noordzee-4804210.webm)                                             | Marc Plomp                                                                                   | [CC BY-SA 3.0 nl](https://creativecommons.org/licenses/by-sa/3.0/nl/deed.en) |
| [Vuurtoren van Ameland-4804241](https://commons.wikimedia.org/wiki/File:Vuurtoren_van_Ameland-4804241.webm)                                                                                 | Marc Plomp                                                                                   | [CC BY-SA 3.0 nl](https://creativecommons.org/licenses/by-sa/3.0/nl/deed.en) |
| [Vuurtoren van Texel-4804257](https://commons.wikimedia.org/wiki/File:Vuurtoren_van_Texel-4804257.webm)                                                                                     | Marc Plomp                                                                                   | [CC BY-SA 3.0 nl](https://creativecommons.org/licenses/by-sa/3.0/nl/deed.en) |
| [Waddenzee met drijfijs-4714654](https://commons.wikimedia.org/wiki/File:Waddenzee_met_drijfijs-4714654.webm)                                                                               | Marc Plomp                                                                                   | [CC BY-SA 3.0 nl](https://creativecommons.org/licenses/by-sa/3.0/nl/deed.en) |
| [Waddenzee met ijs-4714719](https://commons.wikimedia.org/wiki/File:Waddenzee_met_ijs-4714719.webm)                                                                                         | Marc Plomp                                                                                   | [CC BY-SA 3.0 nl](https://creativecommons.org/licenses/by-sa/3.0/nl/deed.en) |
| [Wk215-deep-sea-octopuses](https://commons.wikimedia.org/wiki/File:Wk215-deep-sea-octopuses.webm)                                                                                           | ROV operated by the National Oceanic and Atmospheric Administration                          | Public domain                                                                |
| [Zeedonderpadden op wrak-4885750](https://commons.wikimedia.org/wiki/File:Zeedonderpadden_op_wrak-4885750.webm)                                                                             | Klaudie Bartelink                                                                            | [CC BY-SA 3.0 nl](https://creativecommons.org/licenses/by-sa/3.0/nl/deed.en) |
| [Zeepieren spitten-4714710](https://commons.wikimedia.org/wiki/File:Zeepieren_spitten-4714710.webm)                                                                                         | Marc Plomp                                                                                   | [CC BY-SA 3.0 nl](https://creativecommons.org/licenses/by-sa/3.0/nl/deed.en) |
