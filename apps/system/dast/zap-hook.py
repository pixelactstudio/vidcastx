"""ZAP hook for the nightly API scan (apps/system/src/nightly-dast.ts passes it with --hook).

Makes ZAP send the nightly's API key as `Authorization: Bearer <key>` with every request, so the scan reaches the
operations behind authentication. The key comes from the ZAP_API_KEY environment variable of the container.
"""

import os


def zap_started(zap, target):
    key = os.environ.get("ZAP_API_KEY", "")
    if not key:
        return
    zap.replacer.add_rule(
        description="API key",
        enabled="true",
        matchtype="REQ_HEADER",
        matchregex="false",
        matchstring="Authorization",
        replacement="Bearer " + key,
        initiators="",
    )
