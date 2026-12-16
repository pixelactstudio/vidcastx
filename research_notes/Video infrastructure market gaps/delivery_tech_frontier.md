# Video Delivery, Encoding and Streaming Technology Frontier (2023–2026)

Research date: 2026-10-26. Searches and fetches were run in this session. Many 2026 sources are vendor blogs (Fora Soft, Transcodely, LiveAPI, NETINT, Mux), and the notes below flag them as such. Where I could reach a primary source (IETF Datatracker, WebKit, Cloudflare, AOMedia, Sisvel, GSMA, Mux), I cite it directly.

---

## 1. Delivery cost and reach: bandwidth, video's traffic share, emerging markets, P2P/hybrid delivery

### Takeaway

Video is still the largest category of internet traffic. The most recent clean "share" figure is about 65% (2022 data), and newer AppLogic/Sandvine reports measure per-user volume instead (5.6 GB/user/day in the 2025 report). Delivery (egress) is the dominant variable cost, and per-minute and per-GB vendor pricing differ enough to change the economics. Commercial WebRTC P2P CDNs were absorbed into enterprise eCDN products (Peer5 into Microsoft Teams eCDN, Streamroot into Lumen). They did not become a general delivery layer. In the Global South, the barrier is mostly handset and data affordability rather than coverage.

### Cited Findings

**Traffic share**

- Sandvine's 2023 Global Internet Phenomena Report (2022 data, published January 2023): video usage grew 24% in 2022 to about 65% of all internet traffic, and Netflix passed YouTube as the single largest traffic-generating app for the first time. — [AppLogic/Sandvine press release](https://www.applogicnetworks.com/press-releases/sandvines-2023-global-internet-phenomena-report-shows-24-jump-in-video-traffic-with-netflix-volume-overtaking-youtube); [Tubefilter, Jan 20 2023](https://www.tubefilter.com/2023/01/20/sandvine-video-data-bandwidth-internet-traffic-report-streaming-video-youtube-netflix/)
- 2025 Global Internet Phenomena Report (AppLogic Networks, the rebranded Sandvine; press release March 4 2025): video remains the largest application category by volume, at an average of 5.6 GB downloaded per user per day. Live sports drive new traffic peaks, and QUIC is displacing TCP. AI assistants reached only about 7% of fixed households and 4% of mobile users. — [Silicon UK press release](https://www.silicon.co.uk/press-release/applogic-networks-unveils-2025-global-internet-phenomena-report-key-insights-into-internet-traffic-trends); [AppLogic 2025 report blog](https://applogicnetworks.com/blog/the-2025-global-internet-phenomena-report)
- The 2025 report says YouTube alone consumes more than 10% of internet bandwidth. — [GIPR 2025 PDF (via search snippet)](https://www.sandvine.com/hubfs/AppLogic_Networks/Collateral/Global%20Internet%20Phenomena%20Reports/GIPR%202025.pdf)
- The March 2024 report's table appears to show video at about 38% of total traffic (fixed about 39%, mobile about 31%), averaging 15.7 GB per subscriber per day. CAVEAT: this came from a garbled PDF extraction, and the methodology changed in 2023 when Sandvine/AppLogic moved to its own classification product. It is not comparable to the 65% figure. — [GIPR 2024 PDF](https://www.applogicnetworks.com/hubfs/Sandvine_Redesign_2019/Downloads/2024/GIPR/GIPR%202024.pdf); methodology note at [AppLogic phenomena page](https://www.applogicnetworks.com/phenomena)
- Older context (pre-2023): an earlier Sandvine edition put video at about 58% of global downstream traffic, with Netflix at 15%. — [Tubefilter](https://www.tubefilter.com/2023/01/20/sandvine-video-data-bandwidth-internet-traffic-report-streaming-video-youtube-netflix/)

**Delivery cost (egress)**

- Mux's own comparison (July 30 2025) models a 2-minute 1080p video at 5 Mbps watched by 500k viewers: 37,500 GB of egress, or 1,000,000 minutes. Monthly costs: S3 $3,237 (at $0.09 to $0.085/GB), CloudFront $3,050, Cloudflare Stream $1,000, api.video $1,700, Vimeo about $1.8k to $3.9k, Mux $880. Mux bills by resolution ($0.001/min at 1080p), so 720p would be $590 on Mux against $1,000 on Cloudflare, which charges the same at every resolution. Mux concedes that low-bitrate workloads could favor per-GB billing. VENDOR SOURCE. — [Mux blog, 2025-07-30](https://mux.com/blog/mux-is-cheaper-than-s3)
- Cloudflare Stream is described as $5 per 1,000 minutes stored with no egress fees, billed per minute delivered. — [Dupple 2026 roundup (secondary)](https://dupple.com/learn/best-video-hosting-platforms)
- Cloudflare's MoQ relay is free during the tech preview. Self-serve customers are expected to pay about $0.05/GB of outbound traffic after GA, with no charge for ingest. — [Cloudflare blog, 2025-08-22](https://blog.cloudflare.com/moq/)
- A PeerTube/Cloudron forum thread raises the open question of whether object storage with free egress (R2, B2) makes self-hosted delivery nearly free. — [Cloudron forum](https://forum.cloudron.io/topic/11623/cost-of-hosting-videos/13)

**Emerging markets**

- GSMA State of Mobile Internet Connectivity 2025: 4.7B people (58%) use mobile internet on their own device. 3.1B (38%) live under coverage but do not use it (the "usage gap"), and 300M (4%) have no coverage. About two-thirds of non-users lack a device. The rest cite cost, awareness or skills. Affordability problems are widening the divide most in Africa and the Middle East. Closing the usage gap at current trends would take 30+ years. — [GSMA press release](https://gsma.com/newsroom/press-release/gsma-calls-for-renewed-focus-on-closing-the-usage-gap-as-more-than-3-billion-people-remain-offline-despite-available-mobile-internet-services/); [GSMA SOMIC 2025 affordability PDF](https://www.gsma.com/somic/wp-content/uploads/2025/11/The-State-of-Mobile-Internet-Connectivity-2025-Affordability-of-Internet-Enabled-Handsets-and-Data.pdf); [BusinessDay NG](https://businessday.ng/technology/article/96-of-globe-has-mobile-coverage-but-3-1bn-stay-offline-gsma/)
- Mobile data prices (OLDER, Cable.co.uk 2021 and 2022 editions): India was $0.09/GB in 2021 (cheapest in the world, driven by Reliance Jio competition) and $0.17/GB in 2022. Africa averaged $3.51/GB, with Northern Africa at $1.05/GB. Sub-Saharan Africa had both some of the cheapest and four of the six most expensive countries. Zimbabwe was $75.20/GB, so one HD Netflix film would cost over $350 (report estimate). — [Visual Capitalist](https://www.visualcapitalist.com/cost-of-mobile-data-worldwide); [Statista Africa chart](https://www.statista.com/chart/amp/29144/cost-of-mobile-data-in-africa); [Mireo blog](https://blog.mireo.com/worldwide-mobile-data-costs-ranked)
- India was again ranked among the five cheapest countries for mobile data in November 2025. — [Eastern Mirror, 2025-11-05](https://www.easternmirrornagaland.com/india-among-top-five-countries-with-cheapest-mobile-data-prices)

**P2P and hybrid delivery**

- Peer5 (WebRTC mesh P2P CDN) was acquired by Microsoft in August 2021 and folded into Microsoft eCDN for Teams. peer5.com now redirects to Microsoft eCDN. — [peer5.com](https://peer5.com/); [CDN Handbook](https://www.cdnhandbook.com/providers/peer5/)
- Streamroot (hybrid CDN plus P2P) was acquired by CenturyLink (now Lumen) in September 2019 to improve delivery in Eastern Europe, APAC and LatAm. It is no longer independent. — [CDN Handbook](https://www.cdnhandbook.com/providers/streamroot/)
- One industry argument holds that WebRTC suits ultra-low-latency two-way video but proved unsuitable for mass-audience streaming. — [Tulip Tech](https://www.tulip-tech.com/insights/peer-to-peer-streaming/)
- A DSN 2024 academic paper studies the security and privacy risks of peer-assisted CDNs, a known adoption headwind (IP exposure and resource use on viewer devices). — [DSN 2024 paper](https://dsn2024uq.github.io/Proceedings/pdfs/DSN2024-6rvE3SSpzFYmysif75Dkid/410500a324/410500a324.pdf)
- PeerTube: viewers relay chunks to each other over WebRTC P2P on HLS. WebTorrent mode was removed in v6.0.0. Enabling both formats had doubled storage, since each needs its own transcoded output. Framasoft says P2P "works very well with many concurrent viewers". A skeptical commenter says the stress test assumed an unrealistically high 50% of clients P2P-enabled. — [Wikipedia: PeerTube](https://en.wikipedia.org/wiki/PeerTube); [Lemmy thread with Framasoft reply](https://lemmy.spv.sh/post/8543/15298); [Lemmy skeptic](https://lemmy.imagisphe.re/post/244496/840569)

### Inferences

- Commercial P2P exited as acquisitions into enterprise eCDN. That is where P2P economics work: many viewers of the same live stream on the same LAN or ISP, a controlled client, and an IT department that consents. For the public web, P2P suffers from privacy and IP-leak concerns, mobile battery and data-cap backlash, low peer density for long-tail VOD, and the falling price of CDN bandwidth.
- For a self-hostable platform, the bigger delivery lever is likely (a) cheap or zero-egress object storage plus CDN (R2, B2 plus a partner CDN), (b) efficient codecs (AV1 saves about a third of bandwidth, see section 3), and (c) a low-bitrate, offline-friendly ladder for emerging markets. P2P fits best as an opt-in plugin for live events or LAN/enterprise.
- Per-minute pricing (Mux, Cloudflare Stream) hides the bitrate and codec gains from the customer. A self-hosted platform passes those gains through directly, which is a clear differentiator.

### Gaps

- I could not retrieve a clean 2025 or 2026 "video % of traffic" figure. The 2025 GIPR PDF exceeded fetch limits. Cisco VNI was discontinued after its 2018–2023 forecast (background knowledge, not verified this session).
- I found no 2025 or 2026 data on offline viewing (YouTube offline, download-to-go) or on video-specific data affordability in India, Africa or SEA.
- I found no measured P2P offload ratios from PeerTube, Novage or other current P2P CDNs. Theta and Livepeer adoption numbers were not researched (budget).

---

## 2. Live streaming: latency, LL-HLS/LL-DASH, WebRTC/WHIP/WHEP, Media over QUIC, self-hosted live servers

### Takeaway

MoQ is the most important new standard in this area. As of 2026-10 the core transport is at draft-22 with an IESG submission milestone of December 2026, so it is still not an RFC. Cloudflare runs a free tech-preview relay in 330+ cities, and WebTransport became Baseline in all major browsers in March 2026, which removes the main client blocker. WHIP is now an RFC (9725, 2025). Self-hosted live servers (Owncast, SRS, OvenMediaEngine, MediaMTX) work, but scaling and transcoding are left to the operator. Owncast, for example, is single-server, and transcoding CPU is its documented bottleneck.

### Cited Findings

**MoQ standards status**

- draft-ietf-moq-transport-22, last updated October 1 2026, is an active WG Internet-Draft. The WG milestone is "Dec 2026: submit to IESG". Earlier revisions were -16 (January 2026) and -18 (May 2026). The WG targeted a Working Group Last Call around IETF 126 (July 2026), and I could not confirm it completed. — [IETF Datatracker: draft-ietf-moq-transport](https://datatracker.ietf.org/doc/draft-ietf-moq-transport/); [MoQ WG page](https://datatracker.ietf.org/group/moq/)
- Companion WG drafts (streaming format, low-overhead media container, authorization) are all still Internet-Drafts. — [MoQ WG page](https://datatracker.ietf.org/group/moq/)
- Conflicting vendor forecasts: Fora Soft says "RFC most likely Q1–Q2 2027", and another post says "production deployments at scale are 2027 territory unless you can absorb beta-grade tooling". SCTE-35 ad insertion, blackouts and DRM over MoQ were demoed at the February 2026 interim but are not production-ready across vendors. — [Fora Soft MoQ 2026](https://www.forasoft.com/blog/article/media-over-quic-moq-streaming-2026); [Ateme](https://www.ateme.com/media-over-quic-the-future-of-low-latency-streaming/)

**MoQ implementations**

- Cloudflare (blog, August 22 2025) launched what it calls the first MoQ relay network: every Cloudflare server is a relay, across 330+ cities. It implements a subset of draft-07, and FETCH (retrieving past content) is not implemented. It is a free tech preview with possible breaking changes, and Cloudflare says prioritization best practice is "an open research question". It tested interoperability with Luke Curley's moq.dev. — [Cloudflare blog](https://blog.cloudflare.com/moq/)
- cloudflare/moq-rs: originally created by Luke Curley (kixelated) and now maintained by Cloudflare. Main targets draft-14, and a separate branch keeps draft-07 for Cloudflare's production deployment. — [GitHub cloudflare/moq-rs](https://github.com/cloudflare/moq-rs)
- Curley now develops "moq-lite" (draft-lcurley-moq-lite, revised June 30 2026), a simplified fork of the IETF transport. This is SECONDARY: a blog write-up I did not verify on Datatracker. — [youngju.dev analysis, 2026-07-17](https://www.youngju.dev/blog/2026-07-17-moq-transport-draft19-cloudflare-relay-moq-lite.en)
- Fastly has published MoQ material, including sponsored posts by Curley. — [Fastly blog "MoQ in the fast lane"](https://www.fastly.com/de/blog/moq-in-the-fast-lane)
- Vendor claims of production MoQ: nanocosmos (first commercial deployment at IBC 2025), WINK Streaming, CDN77. IBC 2026 had a session on "real-world lessons from private video CDN deployments". — [Fora Soft](https://www.forasoft.com/blog/article/media-over-quic-moq-streaming-2026); [IBC 2026 session](https://show.ibc.org/ibc2026/media-over-quic-moq-real-world-lessons-from-private-video-cdn-deployments)
- I found NO reliable public evidence of Meta, Twitch or YouTube running MoQ in production. MoQ's roots are at Twitch, where Curley worked before Discord and Cloudflare, but that is background knowledge, not verified this session.

**WebTransport (MoQ's browser transport)**

- Safari 26.4 shipped WebTransport in March 2026, making it Baseline across Chromium, Firefox and Safari. Chromium has had it since 2022 and Firefox since 2023. The W3C spec is still a Working Draft, so breaking changes are possible. — [CODERCOPS](https://blog.codercops.com/blog/webtransport-explained-websocket-alternative-2026); [Fora Soft WebTransport/WHIP](https://www.forasoft.com/learn/video-streaming/articles-streaming/webtransport-whip)

**WebRTC ingest and egress**

- RFC 9725 (WHIP, Standards Track, published early 2025; mirrors list January to March 2025). It defines HTTP signaling for WebRTC ingest into services and CDNs. Its stated motivation: the lack of standard signaling was "an obstacle to its adoption as an ingestion protocol within the broadcast and streaming industry". — [RFC 9725 PDF](https://ftp.ripe.net/rfc/rfc9725.pdf)
- A vendor glossary claims WHIP is supported by OBS (built in since 30.x in 2023), Cloudflare Stream, Mux, Dolby.io, AWS MediaLive and Twitch. UNVERIFIED against primary docs. — [Fora Soft WHIP glossary](https://www.forasoft.com/learn/video-streaming/glossary/terms-streaming/whip)
- WHEP (egress) was described by Dolby as the companion standard. I did not verify its RFC status. — [Dolby.io](https://dolby.io/?p=10207)

**Self-hosted live servers**

- Owncast's docs say it cannot simply run more copies to scale. Step one is external storage, then a CDN. — [Owncast scaling docs](https://owncast.online/docs/scaling/)
- Owncast GitHub issue #3642: the suggested workaround is multiple instances behind Caddy, with the warning that heavy transcoding on each instance "will cost a lot of CPU". The troubleshooting guide says transcoding is the bottleneck: drop variants, use faster presets, lower source quality, or accept that "the server... is just not powerful enough". — [GitHub owncast#3642](https://redirect.github.com/owncast/owncast/issues/3642); [Owncast troubleshooting doc](https://git.logal.dev/LogalDeveloper/owncast/raw/commit/3444724fdd2b4ab6ee2c89d64604924b76cb5be3/doc/troubleshooting.md)
- OvenMediaEngine: sub-second WebRTC/LL-HLS needs careful tuning of ports, UDP reachability, TURN and origin-edge topology. GPU (NVENC) transcoding is in a paid enterprise or marketplace edition. Community issues report REST API calls to origin failing in multi-server setups. — [selfhostyourself OME](https://selfhostyourself.com/services/ovenmediaengine); [AWS Marketplace OME GPU](https://aws.amazon.com/marketplace/pp/prodview-xgqlshxeegf5c); [OME OpenCollective issues](https://opencollective.ecosyste.ms/collectives/ovenmediaengine/issues?page=4)
- SRS is described as the most mature and feature-complete OSS streaming server, with origin-edge clustering and FFmpeg-based transcoding but no built-in GPU encoding (secondary comparison). — [pistack.xyz guide, 2026-06-04](https://www.pistack.xyz/posts/2026-06-04-srs-ovenmediaengine-node-media-server-self-hosted-streaming-guide/)

### Inferences

- There is a real window here. MoQ will likely become an RFC in 2027, browsers are now ready (WebTransport Baseline), and the only large public relay network is a free Cloudflare preview on an old draft. No OSS, self-hostable "Mux-shaped" platform currently offers MoQ ingest and playback with an API, VOD and auth. An open platform could aim to be "the reference self-hostable MoQ origin plus API", using moq-rs or moq-lite as the relay and keeping HLS/LL-HLS as fallback.
- Draft churn is a real risk. Cloudflare production is on draft-07 while main targets draft-14 and the IETF is at draft-22, and moq-lite is a fork. Anything built now needs version negotiation or an abstraction layer.
- The pain shared by the OSS live servers is operations, not protocols: horizontal scale, GPU transcoding, TURN/UDP networking and multi-node APIs. A platform that packages these (autoscaled GPU transcode workers, origin-edge with object storage) fills a visible gap.

### Gaps

- I did not research LL-HLS and LL-DASH adoption or pain points (player support, CDN support for blocking playlist reload, part-hold-back tuning).
- I did not research MediaMTX pain points specifically.
- I found no primary evidence of Meta, Twitch or YouTube MoQ experiments.

---

## 3. Codecs and licensing: AV1 adoption, AV2, HEVC/VVC/AVC pool turmoil, browser matrix

### Takeaway

AV1 has reached mainstream: about 30% of Netflix viewing (with a third less bandwidth and 45% fewer rebuffers) and over 75% of YouTube watch time. AV2 v1.0 shipped in mid-2026, but hardware support is years away. Licensing became much more hostile in 2025–2026. Via LA raised H.264 streaming caps for new licensees from $100k to up to $4.5M a year. Two streaming-side pools (Avanci Video and Access Advance VDP) now claim royalties on HEVC, VVC, VP9, AV1 and DASH as a percentage of streaming revenue. Sisvel says it has licensed about half the AV1 device market. "Royalty-free AV1" is now contested territory, though so far the claims target device makers and large streamers, not OSS encoder authors.

### Cited Findings

**AV1 adoption**

- Netflix: AV1 powers about 30% of Netflix streaming. AV1 sessions use "one-third less bandwidth than both AVC and HEVC", score VMAF +4.3 over AVC and +0.9 over HEVC, and have "45% fewer buffering interruptions". (Netflix TechBlog, late 2025; the original returned 403, so figures are as quoted in the HN thread.) — [HN discussion of Netflix TechBlog post](https://news.ycombinator.com/item?id=46155135); [Netflix TechBlog URL](https://netflixtechblog.com/av1-now-powering-30-of-netflix-streaming-02f592242d80)
- Several secondary sources attribute to Netflix that 88% of large-screen devices submitted for certification in 2021–2025 support AV1. This is UNVERIFIED against the primary source. — [Fora Soft AV1 2026](https://www.forasoft.com/learn/video-encoding/articles/av1-state-2026); [Transcodely](https://www.transcodely.com/blog/av1-in-2026)
- Meta's AV1 mobile white paper (September 2025): over 75% of YouTube's catalog, weighted by watch time, is available in AV1. — [Meta AV1 white paper PDF](https://engineering.fb.com/wp-content/uploads/2025/09/Meta-AV1-White-Paper-FINAL.pdf)
- Transcodely says over 75% of YouTube playback uses AV1, up from about 50% in 2024. YouTube deployed software AV1 decode (dav1d) on Android and iOS devices without hardware support, so playback share overstates hardware share. VENDOR BLOG. — [Transcodely](https://www.transcodely.com/blog/av1-in-2026)
- About 30–40% of global devices are estimated to have hardware AV1 decode as of 2025. VENDOR ESTIMATE, low confidence. — [LiveAPI](https://liveapi.com/blog/av1-encoding/)

**AV2**

- AOMedia released the AV2 v1.0 bitstream and decoding spec (Phoronix: May 31 2026; AOMedia press release June 9 2026). It adds scalable bitstreams and multi-view, claims up to 40% bandwidth reduction over AV1 (vendor claim; TechSpot reports about 30%), and uses AVM as reference software. libavm, dav2d, an ISO BMFF binding and a 12-bit professional profile are still to come. Hardware support is expected to take years. — [AOMedia press release](https://aomedia.org/press%20releases/Alliance-for-Open-Media-Releases-AV2-Codec/); [Phoronix](https://www.phoronix.com/news/AV2-1.0-Specification-Released); [AOMedia implementers blog](https://aomedia.org/blog%20posts/AV2-What-the-Final-Specification-Means-for-Implementers/); [TechSpot](https://www.techspot.com/news/112690-av2-promises-30-better-compression-than-av1-costs.html)
- Sisvel (December 2025) has started AV2 patent due diligence and plans a pool once the spec is released. — [Sisvel "AV2 is coming, Sisvel is prepared"](https://www.sisvel.com/insights/av2-is-coming-sisvel-is-prepared/)

**Licensing turmoil**

- Via LA restructured AVC/H.264 streaming licensing for 2026. The old flat $100k enterprise cap became tiered: Tier 1 OTT (100M+ subscribers) $4.5M/yr, Tier 2 $3.375M, Tier 3 $2.25M. The same tiers apply to FAST services (100M+ DAU), social platforms (1B+ MAU) and cloud gaming (15M+ MAU). It applies only to NEW licensees: anyone licensed by the end of 2025 keeps their old terms. Small services stay at $100k (Heise: under 5M users). Via LA contacted unlicensed companies privately during 2025. Sources conflict on the tier thresholds (Streaming Media vs Heise). — [Streaming Media](https://www.streamingmedia.com/Articles/News/Online-Video-News/H.264-Streaming-Fees-What-Changed-Whos-Affected-and-What-It-Means-173935.aspx); [Heise](https://heise.de/-11245915); [TechSpot](https://www.techspot.com/news/111971-h264-licensing-fees-could-jump-100k-45m-streaming.html); [Tom's Hardware (headline says it follows "disastrous H.265 licensing increases")](https://www.tomshardware.com/service-providers/streaming/h264-streaming-license-fees-jump-from-100000-to-4-5-million)
- Avanci Video launched in October 2023 and now has 40+ licensors across AV1, HEVC, VVC, MPEG-DASH and VP9. It announced its first licensee (a "major global streaming platform") and published rates on February 5 (year likely 2026): 1.6%–2% of streaming revenue, or $0.12–$0.15 per monthly user, depending on how many standards are licensed. — [Streaming Media Global](https://www.streamingmediaglobal.com/Articles/News/Featured-News/Avanci-Video-Signs-First-Licensee-and-Publishes-Rates-173423.aspx); [ip fray](https://ipfray.com/avanci-video-publishes-rates-welcomes-first-licensee-major-global-streaming-platform/)
- Access Advance Video Distribution Patent Pool (launched January 2025) covers HEVC, VVC, VP9 and AV1 streaming, but not DASH. It shares at least 16 members with Avanci Video, so full coverage may require both pools or bilateral deals. — [Streaming Media Global](https://www.streamingmediaglobal.com/Articles/News/Featured-News/Avanci-Video-Signs-First-Licensee-and-Publishes-Rates-173423.aspx)
- Sisvel AV1/VP9 pool: covers only consumer display and non-display devices, not content distribution. Rates from the 2020 launch: AV1 €0.32 per display device and €0.11 per non-display device; VP9 €0.24 and €0.08. In July 2025 Sisvel claimed to have licensed about half the AV1 finished-product market, with Netgear, Cisco and HP Inc as licensees. These are Sisvel's own claims. — [Sisvel insight](https://www.sisvel.com/insights/sisvel-has-licensed-half-the-av1-market-while-bringing-much-needed/); [Streaming Media 2020 launch](https://www.streamingmedia.com/Articles/News/Online-Video-News/Sisvel-Launches-Patent-Pools-for-VP9-and-AV1-130840.aspx)
- Litigation: InterDigital sued Disney in February 2025 (C.D. Cal.) over video coding and streaming patents. — [InterDigital 10-Q, Q3 2025](https://www.sec.gov/Archives/edgar/data/1405495/000140549525000063/idcc-20250930.htm)
- Jan Ozer reports a European injunction and fine against a streamer over AV1 use, which the streamer later overturned by invalidating the patent. Details unverified. — [Streaming Learning Center "Codecs for CFOs"](https://streaminglearningcenter.com/articles/codec-strategy-for-streaming-executives-bitrates-economics-and-royalty-exposure.html)

**Browser matrix**

- Firefox added HEVC hardware decode on Windows (134), macOS (136) and Linux (137, which can also use system ffmpeg for software decode). On Windows it needs hardware acceleration and has no software fallback. An October 2025 Mozilla support thread reports HEVC showing as unsupported in Firefox on an RTX 4070 SUPER while Chrome plays it once the Microsoft HEVC extension is installed. — [Jellyfin forum](https://forum.jellyfin.org/t-firefox-137-0-now-supports-hevc-playback-on-linux?pid=56890); [Doom9](https://forum.doom9.org/showthread.php?p=2013283); [Mozilla support](https://support.mozilla.org/no/questions/1588979)
- Chrome on Windows and macOS plays HEVC through hardware decode, including PQ/HLG HDR, but not Dolby Vision profile 5. — [StaZhu enable-chromium-hevc guide](https://awesome.ecosyste.ms/projects/github.com%2Fstazhu%2Fenable-chromium-hevc-hardware-decoding)

### Inferences

- AV1 is the right default second codec for a new OSS platform. It saves about a third of bandwidth, devices support it widely, and its royalty claims (Sisvel, Avanci, Access Advance) target device makers and streaming revenue, not encoder software authors. Still, an OSS project should not promise "royalty-free" to operators who monetize streams, since the pools now explicitly claim streaming revenue for AV1 and VP9. This is a sensible thing to document in the open.
- H.264 remains the universal fallback. The 2026 Via LA change protects small services (still $100k) and existing licensees, so the risk falls on growing new entrants, the very users of a Mux alternative. "Codec licensing guidance plus AV1-first ladders" is a documentation and product feature, not just a technical one.
- HEVC is the worst of both worlds: patchy browser support (Firefox platform quirks, Windows extension dependency) and the most fragmented pools. A web-first OSS platform should avoid making HEVC a default output.
- AV2 is too early for 2026–2027 production. It belongs on the "track" list, with dav2d and libavm maturity as the trigger.

### Gaps

- I could not verify primary Netflix device-certification data (the 88% figure), the post's exact date, or the YouTube AV1 share from a Google source.
- I found no clear legal analysis of the exposure of OSS encoder projects (FFmpeg, SVT-AV1, x265) under the new streaming pools. Historically pools target commercial implementers or distributors, not source code (background knowledge, not verified this session).
- I did not verify VVC browser and decoder support.

---

## 4. Encoding cost: GPU/ASIC encoding, per-title encoding, AI upscaling and neural codecs

### Takeaway

Hyperscalers moved transcoding to custom ASICs (Google Argos, Meta MSVP co-designed with Broadcom). Merchant VPUs (NETINT Quadra) claim one server replaces dozens of CPU servers. Self-hosters mostly live in the world of software x264/SVT-AV1 plus NVENC/QSV/VAAPI. Client-side AI upscaling (NVIDIA RTX VSR) is real, but neural codecs are not deployed at scale. I found no hard per-stream cost figures in public sources.

### Cited Findings

- Meta MSVP: a PCIe module drawing about 10 W that handles 4K at 15 fps at its highest-quality preset (one input, five outputs) and 4K60 at standard quality. SemiAnalysis says MSVP and its successor were co-designed with Broadcom, not purely in-house. — [SemiAnalysis "Meta custom silicon"](https://newsletter.semianalysis.com/p/meta-custom-silicon-whats-old-is)
- Google Argos VCU: reportedly replaces over 10M Intel CPUs' worth of VP9 encoding (secondary reporting). Jan Ozer analyzes Argos vs software quality and argues that ASICs are the lowest-cost option for UGC transcoding. — [Streaming Learning Center: Argos analysis](https://streaminglearningcenter.com/?p=17410); [Streaming Learning Center: ASICs lowest cost for UGC](https://streaminglearningcenter.com/?p=18010)
- NETINT Quadra VPU: also does scaling, overlay and 15 TOPS of AI inference. NETINT claims a fully loaded $21,000 Quadra server can replace up to 46 CPU transcoding servers (VENDOR CLAIM). NETINT VCUs are reportedly sold to ByteDance, Baidu, Tencent and Alibaba. — [Streaming Learning Center](https://streaminglearningcenter.com/?p=18010); [SemiAnalysis](https://newsletter.semianalysis.com/p/meta-custom-silicon-whats-old-is)
- OvenMediaEngine's GPU NVENC transcoding is gated behind a paid edition, a sign that GPU transcode is a monetized, non-trivial feature in OSS live servers. — [AWS Marketplace OME](https://aws.amazon.com/marketplace/pp/prodview-xgqlshxeegf5c)
- NVIDIA RTX Video Super Resolution runs in Chrome and Edge (v110+) on RTX 30/40 GPUs. It got a more efficient model and HDR support with the RTX 50 launch, and is criticized for heavy GPU use on weaker cards. NVIDIA also sells a server-side VSR NIM microservice for compressed (gRPC, RTP/UDP) and ST 2110 video. — [Lowyat 2023](https://lowyat.net/2023/295404/nvidia-rtx-video-super-resolution-is-now-available); [Display Daily review](https://displaydaily.com/?p=330116); [NVIDIA VSR NIM model card](https://build.nvidia.com/nvidia/vsr/modelcard)
- HN commenter indolering on Netflix's AV1 post: "It's also really depressing how little effort is put into encoding, even by the hyper-scalers." — [HN](https://news.ycombinator.com/item?id=46155135)

### Inferences

- For a self-hosted platform the practical frontier is: (1) hardware-encode support across NVENC, QSV, VAAPI and AMF with automatic detection and fallback; (2) AV1 hardware encode, now on consumer GPUs (RTX 40/50, Intel Arc, AMD RDNA3+, per background knowledge, not verified here), which makes AV1 ladders affordable; (3) content-aware, per-title ladders, which reduce both storage and egress. Packaging these as defaults is far more valuable to self-hosters than raw ASIC throughput.
- "Encode on demand, cache popular renditions" (just-in-time packaging, lazy rendition generation for the long tail) is a cost lever that matters for large, rarely watched libraries. This is speculative here and not sourced in this session.
- Client-side super-resolution suggests a "send lower bitrate, upscale on device" strategy for high-end clients. It does not help low-end phones in emerging markets.

### Gaps

- I found no public per-stream or per-minute cost comparisons (CPU vs NVENC vs QSV vs VPU) from a neutral source.
- I did not research per-title or content-aware encoding (Netflix dynamic optimizer, Bitmovin/Mux per-title) or OSS implementations (ab-av1, VMAF-driven ladders).
- I found no sources on deployed neural or AI codecs (MPEG AI, Deep Render, etc.). That part of the question is unanswered.

---

## 5. Browser-side media: WebCodecs, WebGPU, WebTransport, client-side encoding/editing

### Takeaway

As of 2026 the browser media stack is complete across engines for the first time. WebCodecs is fully supported in Safari 26 and desktop Firefox 130+, and WebTransport is Baseline as of Safari 26.4 (March 2026). Libraries like Mediabunny (a pure-TS "FFmpeg for the web" on WebCodecs) make client-side transmux and transcode practical, and WordPress already ships it. Shifting work such as pre-upload compression, thumbnails, trimming and proxy generation from servers to user devices is now feasible, with gaps around Firefox Android and per-device codec availability.

### Cited Findings

- WebCodecs: Safari 26.0 added AudioEncoder and AudioDecoder, completing the API (video parts came earlier). — [WebKit: Safari 26.0 features](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/); [WebKit WWDC25](https://webkit.org/blog/16993/news-from-wwdc25-web-technology-coming-this-fall-in-safari-26-beta/)
- caniuse lists WebCodecs as supported in Safari 26.0 to 26.6 and Firefox desktop 130 to 161. Secondary sources say Firefox for Android still lacks it, and one says Firefox desktop lacks full encode parity. — [caniuse WebCodecs](https://caniuse.com/webcodecs); [Digital Samba](https://www.digitalsamba.com/blog/webcodecs-api-explained); [Utsubo frontier APIs 2026](https://www.utsubo.com/blog/frontier-web-apis-2026-production-ready)
- WebTransport became Baseline in March 2026 (Safari 26.4). The spec is still a W3C Working Draft. — [CODERCOPS](https://blog.codercops.com/blog/webtransport-explained-websocket-alternative-2026); [Fora Soft](https://www.forasoft.com/learn/video-streaming/articles-streaming/webtransport-whip)
- Mediabunny: a zero-dependency, tree-shakable pure TypeScript library for reading, writing and converting media (transmux, transcode, resize, rotate, resample, trim) on WebCodecs, with streaming I/O for files of any size. Codec availability depends on the browser, and it offers encodability checks. It was presented at Demuxed 2025 (SVTA University proceedings). The version on npm is around 1.61.x. — [mediabunny.dev](https://mediabunny.dev/guide/introduction); [Supported codecs](https://mediabunny.dev/guide/supported-formats-and-codecs); [SVTA/Demuxed talk](https://university.svta.org/conference-proceedin/performant-and-accessible-client-side-media-processing-with-mediabunny/); [README](https://cdn.jsdelivr.net/npm/mediabunny@1.61.3/README.md)
- WordPress's @wordpress/video-conversion package re-encodes animated GIF frames to video in the browser through WebCodecs and Mediabunny. This is a mainstream production adopter. — [Mediabunny search result citing developer.wordpress.org](https://developer.wordpress.org/?p=182371)

### Inferences

- A strong, differentiating OSS feature is client-side pre-processing on upload: probe, transmux to fragmented MP4, generate thumbnails, storyboards and preview sprites, optionally pre-encode a low-res proxy, and even create renditions in the browser (with server-side validation). That cuts server transcode cost for small creators and makes "instant" previews possible. The project already uses Uppy for uploads, so this is an incremental fit.
- It does not replace server transcoding for ABR ladders. Device encoders vary in quality and codec support, uploads of multiple renditions cost the user bandwidth (bad in emerging markets), and the result is untrusted input. Treat client output as an optimization, not the source of truth.
- WebCodecs plus WebTransport plus MoQ also enables browser-native live ingest without OBS, which pairs naturally with section 2.

### Gaps

- I did not research WebGPU media processing maturity, Remotion or Diffusion Studio adoption, or real-world performance data on mobile browsers.
- I did not verify Firefox Android WebCodecs status from Mozilla release notes.

---

## 6. Real-time and interactive video beyond streaming: AI agents, multimodal pipelines, video as data

### Takeaway

Real-time video into AI models is now a mainstream developer path. LiveKit Agents has a `video_input` flag that feeds camera or screen frames to realtime models (Gemini Live, OpenAI Realtime), and Google points developers to LiveKit and Pipecat (Daily) for WebRTC scaling. Video understanding APIs (Twelve Labs: Marengo embeddings and search, Pegasus video-to-text; $100M raised from NVIDIA and others, with Databricks and Snowflake integrations) show demand for "video as data". These capabilities are absent from Mux-style VOD platforms and OSS video servers.

### Cited Findings

- LiveKit Agents vision: two modes, either sampled frames into an STT-LLM-TTS pipeline or true live video into a realtime model (Gemini Live, OpenAI Realtime API). Setting `video_input=True` in `RoomOptions` makes the agent receive camera or screen-share frames. — [LiveKit docs: vision](https://docs.livekit.io/agents/build/vision)
- Google's Gemini Live API lists LiveKit Agents and Pipecat (by Daily) as partner integrations. With the Gemini 3.1 Flash Live launch (preview, March 2026), Google recommends partners "for systems that require WebRTC scaling or global edge routing". — [Gemini Live API docs](https://ai.google.dev/gemini-api/docs/live-api); [Google blog: Gemini 3.1 Flash Live](https://blog.google/innovation-and-ai/technology/developers-tools/build-with-gemini-3-1-flash-live/)
- A vendor guide claims most production voice and video agents in 2026 still default to cascaded pipelines rather than speech-to-speech models, for tool-calling reliability and observability. VENDOR CLAIM. — [Fora Soft LiveKit guide](https://www.forasoft.com/learn/livekit-for-ai-agents-guide)
- Twelve Labs: Marengo (embeddings and search across video, image, audio and text) and Pegasus (video-to-text analysis), offered through REST and Python/Node SDKs. Use cases include surveillance and security, enterprise video search and content moderation. It raised $100M (NVIDIA, NEA, Radical, Index, WndrCo), and Databricks and Snowflake are building Twelve Labs tooling into their products. — [TwelveLabs docs](https://docs.twelvelabs.io/v1.1.2); [Intel Capital](https://www.intelcapital.com/?p=10037); [ai.engineer org page](https://www.ai.engineer/orgs/twelvelabs)
- NETINT's Quadra VPU bundles 15 TOPS of AI inference with transcoding, a sign that hardware vendors expect transcode and analysis to be co-located. — [Streaming Learning Center](https://streaminglearningcenter.com/?p=18010)

### Inferences

- "Video as data" is the clearest place where an open, self-hostable platform can go beyond Mux. The ingest pipeline already decodes every frame, so the same job can emit scene cuts, keyframe embeddings, transcripts (Whisper-class ASR), OCR and object tags into pgvector, which the project's Postgres already has per CLAUDE.md. That enables semantic search over a library, which matters to CCTV, dashcam and robotics fleets that cannot send footage to third-party clouds for privacy or regulatory reasons.
- Self-hosting is a real advantage for fleets and surveillance, where data residency and per-minute API costs (Twelve Labs-style) are blockers. This is an inference; I found no market-size data.
- Real-time AI agents are dominated by WebRTC SFU vendors (LiveKit OSS, Daily/Pipecat OSS). A VOD-first platform should integrate (record agent sessions, index them) rather than compete.

### Gaps

- I found no market-size or demand data for dashcam, fleet, CCTV or robotics video indexing.
- I did not research Pipecat's video-input implementation or Daily's offerings.
- I did not research open video embedding models (SigLIP/CLIP variants, VideoPrism, etc.) that a self-hosted platform could run.

---

## 7. What practitioners say is still painful (HN, Reddit, Demuxed, Streaming Media)

### Takeaway

Few direct practitioner quotes came up within the research budget. The ones found point to: battery and decode cost on devices, "dodgy, abusive" HEVC licensing, under-investment in encoding quality, and, for self-hosters, transcoding CPU and single-node scaling limits. Vendor and pool sources confirm the licensing pain is getting worse in 2026.

### Cited Findings

- HN (Netflix AV1 thread), danudey on battery: "on a sick day stuck in bed I can burn through ten percent of my battery in thirty minutes." — [HN item 46155135](https://news.ycombinator.com/item?id=46155135)
- HN, snvzz: "h265 aka HEVC is less common due to dodgy, abusive licensing." — [HN item 46155135](https://news.ycombinator.com/item?id=46155135)
- HN, indolering: "It's also really depressing how little effort is put into encoding, even by the hyper-scalers." — [HN item 46155135](https://news.ycombinator.com/item?id=46155135)
- HN, slhck notes that Netflix targets constant perceived quality, so similar VMAF is expected and bandwidth savings are the meaningful metric. — [HN item 46155135](https://news.ycombinator.com/item?id=46155135)
- Owncast maintainers on scaling: transcoding "will cost a lot of CPU", and "the server you're running Owncast is just not powerful enough for the task." — [owncast#3642](https://redirect.github.com/owncast/owncast/issues/3642); [Owncast troubleshooting](https://git.logal.dev/LogalDeveloper/owncast/raw/commit/3444724fdd2b4ab6ee2c89d64604924b76cb5be3/doc/troubleshooting.md)
- Cloudflare on MoQ: best practices for prioritization are "an open research question". — [Cloudflare blog](https://blog.cloudflare.com/moq/)
- RFC 9725 (WHIP) authors: the lack of standard signaling was "an obstacle to its adoption as an ingestion protocol within the broadcast and streaming industry". — [RFC 9725](https://ftp.ripe.net/rfc/rfc9725.pdf)
- Shared hosts "actively throttle or suspend accounts" that self-host video (hosting vendor article). — [Wbcom Designs](https://wbcomdesigns.com/stop-self-hosting-videos-best-options/)
- Via LA privately contacted unlicensed companies in 2025, giving them "a window to secure a license" before the 2026 increase. This is a sign of licensing opacity. — [Streaming Media](https://www.streamingmedia.com/Articles/News/Online-Video-News/H.264-Streaming-Fees-What-Changed-Whos-Affected-and-What-It-Means-173935.aspx)

### Inferences

- The recurring user-felt problems a new OSS platform could own: (1) cost of egress and transcoding at small to mid scale; (2) operational complexity of live (TURN/UDP, origin-edge, GPU); (3) codec and licensing confusion; (4) device battery and decoder fragmentation, solved by serving the right codec per device through capability detection. None of these are "invent a new codec" problems. They are packaging and defaults problems.

### Gaps

- I did not search r/videoengineering, Demuxed 2024/2025 talk transcripts or Streaming Media columns for practitioner quotes (budget). A follow-up should mine Demuxed talk titles and abstracts (demuxed.com) and the r/videoengineering top threads for 2025–2026.
- I did not research Theta and Livepeer (decentralized transcoding and delivery) status or traction.
