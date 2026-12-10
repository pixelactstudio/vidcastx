# Video infrastructure: cost, lock-in and operational pain (2023–2026)

Research date: 2026-10-26. Vendor pricing pages were fetched on this date unless noted otherwise. "Third-party" marks vendor-competitor blogs and aggregators, which are lower reliability. Worked cost examples are my own arithmetic from the cited list prices; they are inferences, not quotes.

## 1. Pricing models, price changes 2023–2026, and example bills

### Takeaway

Developer video APIs (Mux, Cloudflare Stream, Bunny) have gotten cheaper since 2023. Mux and Cloudflare both bill per minute and end up near $1,000–1,250/month for 1M delivered minutes. Bunny and raw object storage with a CDN bill per GB and cost roughly 10x less for the same traffic. The pain is in the "business video" platforms (Vimeo, Wistia, Loom). They are adding bandwidth caps, discretionary reclassification and seat-price increases that push growing customers onto opaque sales-led contracts.

### Cited Findings

**Mux (developer API)**

- Current list prices (1080p, first tier): Basic-quality input is free. Plus-quality input is $0.03125/min. Storage is $0.003/min/month and delivery is $0.001/min after 100,000 free delivered minutes per month. Plans: Launch is $20/mo for $100 credit and Scale is $500/mo for $1,000 credit. Above roughly $3,000/month the page tells you to talk to sales and treats list price as a ceiling. The page says rates "can change" — [Mux pricing](https://www.mux.com/pricing) (fetched 2026-10-26)
- Mux's own timeline of price cuts: lower delivery pricing (Feb 2023), free basic encoding and free auto-captions (Oct 2023), a $10-for-$100 Starter plan (Feb 2024, legacy as of Nov 21, 2025), cheaper cold storage (Jul 2024), free instant clipping (Oct 2024), all assets starting in cold storage (Mar 2025), lower DRM pricing (May 2025), 100k free delivered minutes per month plus a real free plan (May 2025). On 2025-07-17 it cut list prices 17–23%. The post describes no price increases — [Mux blog "In this economy"](https://www.mux.com/blog/in-this-economy) (2025-07-17)
- The July 17, 2025 changelog: plus and premium encoding down about 22%, basic storage down about 23%, and delivery down about 17% on average. Free delivery minutes now apply at all resolutions. Static MP4 renditions became an optional paid add-on at all quality levels — [Mux changelog](https://www.mux.com/docs/changelog/july-2025-pricing-improvements)
- Basic-quality assets are capped at 1080p — [Mux docs via search summary](https://docs.mux.com/pricing)
- Non-price complaint from a Mux customer on HN (Jan 2026): no 2FA, subtitle edits require API calls, no in-app management UI, multiple keys per video. They "wouldn't choose Mux again" — [HN thread on Mux blog "6 Years Building Video Players"](https://news.ycombinator.com/item?id=46689342)

**Cloudflare Stream**

- Storage is $5 per 1,000 minutes per month, prepaid in $5 blocks and counted by duration, not size. Delivery is $1 per 1,000 minutes. Ingest and encoding are free, and there are no separate egress fees. If you run out of storage you cannot upload or start a live stream. Preloaded and buffered segments are billable. WebRTC (WHEP) playback became billable on 2026-10-15 — [Cloudflare Stream pricing docs](https://developers.cloudflare.com/stream/pricing/) (fetched 2026-10-26)
- One HN commenter (Nov 2025) on Cloudflare Stream: "It's terrible and you shouldn't use it." Another warns against serving raw video from R2 unless every rendition is pre-encoded, because playback buffers otherwise. These are anecdotes — [HN](https://news.ycombinator.com/item?id=45902426)

**Bunny Stream**

- Encoding is free. Storage starts at $0.01/GB and CDN delivery at $0.005/GB. There is a $1/month minimum, and the player and security features are included. Bunny's comparison column puts "traditional cloud" at encoding $0.02/min or more, storage $0.02/GB and CDN $0.085/GB. Per-region and volume CDN tiers and DRM prices are not on the Stream page — [Bunny Stream pricing](https://bunny.net/pricing/stream/) (fetched 2026-10-26)
- Bunny's developer mindshare is rising. "Dropping Cloudflare for Bunny.net" got 415 points and 211 comments on HN (2026-04-07) — [HN](https://news.ycombinator.com/item?id=47675013)

**AWS media services**

- MediaConvert (US East Ohio) bills per normalized output minute:
  - Basic tier: $0.0075 for the first 100k, then $0.0053 to 1M, then $0.0038.
  - Professional tier: $0.012 for the first 50k, down to $0.0036 above 10M.
  - Multipliers: Basic AVC HD is 2x and 4K is 4x. Professional HEVC multi-pass and AV1 are 7x HD and 14x 4K.
  - Reserved slots require a 12-month commitment.

  — [AWS MediaConvert pricing](https://aws.amazon.com/mediaconvert/pricing/)

- IVS low-latency live:
  - Input per hour: Standard $2.00, Advanced HD $0.85, Basic $0.20.
  - North America output for the first 10k hours: SD $0.036/hr, HD $0.072/hr, Full HD $0.144/hr. Over 500k hours it drops to $0.096/hr for Full HD.
  - Real-time stages: $0.072 per participant-hour for the first 10k hours.

  — [AWS IVS pricing](https://aws.amazon.com/ivs/pricing/)

**Vimeo**

- Every self-serve plan has a 2TB/month bandwidth threshold. Going over can trigger outreach about a custom plan, reducing usage, or leaving. Vimeo says more than 99% of users never reach it — [Vimeo Help Center "Bandwidth on Vimeo"](https://help.vimeo.com/hc/en-us/articles/12426275404305-Bandwidth-on-Vimeo); policy origin March 2022 (older than the window) — [mjtsai.com](https://mjtsai.com/blog/2022/03/18/vimeos-pivot)
- Third-party claims about the threshold:
  - Exceeding 2TB twice in 12 months, or 10TB once, triggers an Enterprise upsell.
  - Enterprise quotes reportedly start around $6,000/yr.
  - A Trustpilot reviewer was moved to a $5,000 custom contract over a modest overage.

  These are lower-reliability competitor blogs — [Livid blog](https://livid.com/blog/vimeo-bandwidth-limits-explained-the-success-tax-nobody-warns-you-about/); [Swarmify](https://swarmify.com/blog/vimeo-pricing-bandwidth-limits/)

- PetaPixel (2026-09-04) reports that Vimeo can reclassify an account as a business/"Studio" user and move it to a higher plan. The reporter cited a jump from about $900 to $4,800/year. Vimeo PR said this affects fewer than 10% of paying customers. Caveat: I only have this from the search snippet; the article returned 403 when fetched — [PetaPixel](https://petapixel.com/2026/09/04/vimeo-can-decide-to-change-your-plan-and-force-you-to-pay-5x-more/)
- "Tell HN: Vimeo's free trial is predatory" (55 points, 2024-09-03) — [HN](https://news.ycombinator.com/item?id=41430607)

**Wistia**

- Plans bought on or after 2022-07-12 have a 1TB/month bandwidth limit, and more requires upgrading to Premium. Legacy pre-July-2022 plans are charged bandwidth overages — [Wistia support "Bandwidth"](https://support.wistia.com/en/articles/8264552-bandwidth)
- Plan churn in 2026: Plus was discontinued on 2026-01-14 per one pricing tracker; a competitor says legacy tier names were retired in March 2026. The sources conflict — [Gumlet (competitor)](https://www.gumlet.com/learn/wistia-pricing/); [pricingsaas.com](https://pricingsaas.com/companies/wistia/diffs/2026W43)
- GetApp review summaries mention "steep price jumps and rising costs with increased usage" — [GetApp](https://www.getapp.com/all-software/a/wistia/)

**Loom (Atlassian)**

- Loom raised prices for new customers in 2024. Existing customers were repriced through the Atlassian integration, the Creator Lite role was removed, and those users became full Creator seats — [Atlassian support: Loom recent product investments](https://support.atlassian.com/loom/docs/looms-recent-product-investments/); [Atlassian support: pricing/billing/role changes](https://support.atlassian.com/loom/docs/loom-customer-integration-with-atlassian-pricing-billing-and-role-changes/)
- A price tracker reports the top plan went from $15 to $20 per user per month (+33%) on 2026-01-27. This is secondary — [costbench](https://costbench.com/changelog/loom-price-increase-2026-01/)

### Inferences

These are my worked example bills. Assumptions:

- Library: 10,000 videos averaging 5 minutes, so 50,000 stored minutes.
- Delivery: 1,000,000 viewer-minutes per month.
- Average delivered bitrate of about 3 Mbps (a 720p/1080p mix), which is about 22.5 MB per minute and about 22.5 TB per month.
- Stored renditions across the ladder total about 6 Mbps, which is about 2.25 TB stored.

| Option                                            | Monthly                                                                                                | One-time encode                                                                                      | Notes                                                               |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Mux, basic, list                                  | storage 50k×$0.003 = $150 + delivery 900k×$0.001 = $900, about **$1,050/mo**                           | $0 (basic); about $1,560 if plus                                                                     | Volume discount negotiable above about $3k/mo                       |
| Cloudflare Stream                                 | storage $250 + delivery $1,000, about **$1,250/mo**                                                    | $0                                                                                                   | Per-minute, independent of bitrate                                  |
| Bunny Stream                                      | delivery 22,500 GB × $0.005 = about $113 + storage about $23, about **$135/mo** at the "from" price    | $0                                                                                                   | Real regional/volume CDN rates are higher than "from"; not verified |
| S3 + AWS internet egress at about $0.09/GB (list) | about **$2,000/mo** in egress alone                                                                    | MediaConvert Basic, 4-rung ladder (2 HD + 2 SD, about 6 normalized min per source min): about $1,800 | CloudFront flat-rate plans could change this a lot (see §2)         |
| R2 + own FFmpeg                                   | storage 2,250 GB × $0.015 = about $34 + about 10M Class B reads × $0.36/M = about $4, about **$40/mo** | Self-hosted CPU/GPU time                                                                             | No player, analytics, DRM or ops included                           |
| Vimeo self-serve                                  | Not allowed: 22.5 TB is more than 10x the 2TB threshold, so an Enterprise quote is forced              | —                                                                                                    | Opaque                                                              |
| Wistia                                            | Not allowed on the 1TB cap, so Premium/custom                                                          | —                                                                                                    | Opaque                                                              |

Patterns in the table:

- Per-minute pricing (Mux, Cloudflare) does not reward efficient encoding. A per-GB model (Bunny, R2) rewards a better codec or ladder directly. A self-hosted platform that does good encoding (AV1/HEVC ladders, per-title) captures that gap.
- The roughly 10–25x spread between managed per-minute APIs and object storage plus CDN is the core economic opening. The managed price buys encoding orchestration, player, analytics and support, not bandwidth.
- Business platforms (Vimeo, Wistia, Loom) monetize success through caps and seat counts, not usage. That is where the "forced upgrade" anger concentrates.

### Gaps

- No public list prices for JW Player, Brightcove, Kaltura, Vidyard, Vimeo Enterprise/OTT or Wistia overages. All are sales-led. I found no reliable published bills.
- I did not find Mux's exact pre-July-2025 dollar figures in primary form (only percentages), and did not pull web.archive.org snapshots.
- Bunny's real CDN volume tiers and MediaCage DRM pricing were not on the Stream page.
- api.video's current pricing was not checked.
- I did not find documented Cloudflare Stream or Bunny price increases between 2023 and 2026, nor confirm their absence.

## 2. Cloud egress vs zero-egress storage, CDN cost, and the EU Data Act

### Takeaway

Egress is still the dominant variable cost of video on hyperscalers (about $0.05–0.09/GB list). Zero- or low-egress stores have largely removed it for storage-to-CDN paths: Cloudflare R2 has free egress, B2 is free up to 3x stored, and Wasabi is free within its policy. Regulation (the EU Data Act, Jan 2027) and a 2024 AWS policy only cover switching providers, not ongoing delivery.

### Cited Findings

- AWS internet egress: 100 GB/month free, then about $0.09/GB up to about 10 TB, stepping down to about $0.05/GB at the highest volumes (US East). Third-party sources disagree on exact tier breakpoints — [Hivelocity](https://www.hivelocity.net/blog/aws-egress-fees-explained/); [nOps](https://www.nops.io/blog/aws-egress-costs-and-how-to-avoid/)
- AWS waives data-transfer-out fees for customers moving all their data off AWS. You request it through support and it is reviewed at the account level. AWS says over 90% of customers already pay no egress thanks to the 100 GB free tier. Announced in March 2024 — [AWS News Blog](https://aws.amazon.com/blogs/aws/free-data-transfer-out-to-internet-when-moving-out-of-aws/); [AWS Global Network FAQ](https://aws.amazon.com/about-aws/global-infrastructure/global-network/faqs); [ITmedia 2024-03-06](https://www.itmedia.co.jp/news/article/2403/06/1240306187/)
- CloudFront flat-rate plans, per third-party summaries: Free $0 (100 GB), Pro $15/mo, Business $200/mo, Premium $1,000–10,000/mo for 50–600 TB. AWS's page confirms plans start at $0/month. The $15/50 TB figures are unusually low, so verify plan terms for video-heavy use — [AWS CloudFront pricing](https://aws.amazon.com/cloudfront/pricing/); [AWS docs: flat-rate plans](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/flat-rate-pricing-plan.md); [CloudZero](https://www.cloudzero.com/blog/cloudfront-pricing)
- Cloudflare R2: $0.015/GB-month (Standard), $0.01 (Infrequent Access, plus a $0.01/GB retrieval fee). Class A operations cost $4.50/M and Class B $0.36/M. Egress is free — [R2 pricing](https://developers.cloudflare.com/r2/pricing/)
- Cloudflare's CDN terms (May 2023) dropped the old §2.8. Video can now go through the CDN only if it is hosted on Stream, Images or R2, and video hosted elsewhere is still restricted. This is a soft lock-in toward Cloudflare's own storage — [Cloudflare blog "Goodbye, section 2.8"](https://blog.cloudflare.com/updated-tos/)
- Data point: "Delivering 15TB of 4K video with Cloudflare R2 for $2.18" (HN, 70 points, Nov 2024). Commenters note the cost is almost entirely storage and that it excludes upload/API costs and encoding — [HN](https://news.ycombinator.com/item?id=42159009); [screencasting.com article](https://screencasting.com/cheap-video-hosting)
- Backblaze B2: $6.95/TB/month. Egress is free up to 3x average stored, then $0.01/GB, and unlimited through partners (Cloudflare, Fastly, bunny.net, CacheFly, Vultr and others). B2 Overdrive is $15/TB with unlimited free egress — [Backblaze pricing](https://www.backblaze.com/cloud-storage/pricing)
- Wasabi: $6.99/TB/month with $0 egress, but only if monthly egress is no more than active storage. Wasabi "reserve[s] the right to limit or suspend" accounts that regularly exceed that, which rules out high-view video — [Wasabi pricing FAQ](https://wasabi.com/pricing/faq). A third party says the price rose to $7.99 on 2026-07-01 (unverified) — [thewearify](https://thewearify.com/?p=212075)
- EU Data Act (Reg. 2023/2854, Ch. VI, Art. 29):
  - From 2024-01-11 to 2027-01-12, switching charges, including egress, are capped at direct cost.
  - From 2027-01-12 they are banned.
  - Egress for parallel multi-cloud use can still be charged at cost after 2027.
  - Proportionate early-termination fees stay lawful.
  - Custom, non-commercial-scale services are exempt.

  — [Travers Smith](https://www.traverssmith.com/knowledge/knowledge-container/the-data-acts-changes-to-cloud-services-contracts-tipping-the-scales-on-switching/); [Mishcon de Reya](https://www.mishcon.com/news/eu-data-act-what-cloud-service-vendors-need-to-know-about-new-switching-rights)

- France: Arcep proposed, and a November 2025 ministerial order set, a zero-euro egress cap under the SREN law — [Arcep](https://en.arcep.fr/news/press-releases/view/n/cloud-computing-160226.html)

### Inferences

- The Data Act helps you leave a video vendor: exporting a library from an EU-scope provider should become free in 2027. It does not touch the ongoing delivery egress that dominates video bills. Its applicability to SaaS video platforms (as "data processing services") is plausible but not confirmed in the sources I found.
- A self-hostable platform should default to S3-compatible zero-egress storage (R2 or B2) behind a CDN. Cloudflare's ToS ties free CDN video to R2, and Wasabi's ratio rule makes it unsuitable for hot delivery.

### Gaps

- GCP and Azure egress list prices were not fetched.
- Bunny CDN's full volume tiers and Cloudflare Enterprise CDN video pricing were not verified.
- No primary AWS CloudFront per-GB table was fetched.
- No case law or official guidance yet on whether Mux or Vimeo-type services fall under Data Act switching rules.

## 3. Lock-in, acquisitions and migration pain

### Takeaway

2025–2026 saw major consolidation. Bending Spoons bought Brightcove (Feb 2025) and Vimeo (late 2025), then gutted Vimeo's staff (Jan 2026). OVHcloud reportedly acquired api.video (Feb 2025). Kaltura is pivoting to AI agents. Customers with white-label OTT and billing built on Vimeo are the most trapped.

### Cited Findings

- Brightcove: Bending Spoons completed the acquisition on 2025-02-04 at $4.45/share (about $233M, all cash), and Brightcove went private. Bending Spoons said it intends to operate Brightcove "for the long-term" — [BusinessWire 2025-02-04](https://www.businesswire.com/news/home/20250204639441/en)
- Vimeo:
  - Bending Spoons agreed to buy it for about $1.38B ($7.85/share) — [HN 2025-09-10](https://news.ycombinator.com/item?id=45197302); [TechCrunch 2025-10-31](https://techcrunch.com/2025/10/31/what-is-bending-spoons-everything-to-know-about-aols-acquirer/)
  - Vimeo cut about 10% of staff in September 2025 — [netinfluencer](https://www.netinfluencer.com/vimeo-cuts-jobs-globally-after-bending-spoons-acquisition/)
  - In January 2026, "almost everyone at Vimeo was laid off… including the entire video team," with fewer than 15 engineers reportedly left (471 points, 505 comments) — [HN "Tell HN: Bending Spoons laid off almost everybody at Vimeo"](https://news.ycombinator.com/item?id=46707699); [heise](https://heise.de/-11152120)
  - Sources disagree on the exact layoff timing (late Oct 2025 vs Jan 2026) — [CineD](https://www.cined.com/vimeo-and-filmic-pro-owner-bending-spoons-surges-in-1-68-billion-nasdaq-ipo-debut/); [RedShark](https://www.redsharknews.com/vimeo-decline-bending-spoons-layoffs)
  - Bending Spoons filed for a Nasdaq IPO (June 2026) and is now public — [HN](https://news.ycombinator.com/item?id=48446310); [HN](https://news.ycombinator.com/item?id=48799966)
- Who is trapped by Vimeo, per HN commenters:
  - Dropout and other white-label OTT apps rely on Vimeo for billing as well as video, unlike Nebula, which built its own billing. That makes switching harder than swapping the video host.
  - An edtech company says many of its customers host on Vimeo.
  - A karate-school app user reports unreliable playback and casting: "Whatever they're paying for it, it is too much."
  - One user moved new content to PeerTube.

  — [HN](https://news.ycombinator.com/item?id=46707699)

- "Vimeo's Slow Fade" (Jan 2026, ex-engineer Substack): commenters discuss the enterprise pivot alienating indie creators. One plans to move 1,000+ videos to Cloudflare storage with a separate player — [HN](https://news.ycombinator.com/item?id=46757868)
- api.video was acquired by OVHcloud in February 2025, per aggregator profiles only (no primary announcement fetched) — [Preqin](https://www.preqin.com/data/profile/asset/api-video-sas/380721); [CB Insights](https://www.cbinsights.com/compare/apivideo-vs-unified-streaming)
- Kaltura (still public, NASDAQ: KLTR):
  - Q4 2025 revenue was $45.5M (subscription $42.7M) and FY2025 adjusted EBITDA $18.6M.
  - It acquired eSelf.ai (AI avatars, up to $20M, Q4 2025) and PathFactory (about $22M, closed 2026-04-01).
  - It frames these as a shift "from video hosting toward AI-driven experiences."

  — [Kaltura Q4 2025 8-K](https://www.sec.gov/Archives/edgar/data/1432133/000162828026018155/kaltura-q42025earningsrele.htm); [Kaltura 10-Q Q1 2026](https://www.sec.gov/Archives/edgar/data/0001432133/000162828026033466/kltr-20260331.htm)

- Loom: Atlassian (acquired Loom for about $975M) repriced existing customers during integration and discontinued Creator Lite — [Atlassian support](https://support.atlassian.com/loom/docs/loom-customer-integration-with-atlassian-pricing-billing-and-role-changes/)
- Mux publishes a guide for migrating from self-managed infrastructure to Mux, but nothing comparable for leaving Mux — [Mux docs](https://www.mux.com/docs/guides/migrate-from-self-managed.md)

### Inferences

- The lock-in surfaces:
  - Asset and playback IDs embedded in customer databases and HTML.
  - Player SDKs and embeds (Mux Player, Vimeo/Wistia embeds).
  - Analytics history (Mux Data and similar), which cannot be exported in the same shape.
  - Signed-URL and token schemes.
  - Bundled OTT billing (Vimeo OTT).
- Original source files are often not retained by customers. Whether the source can be exported (not just the renditions) decides how hard migration is.
- The repeated pattern of private-equity or acquirer cost-cutting (Bending Spoons at Evernote, WeTransfer and Vimeo) is a strong narrative for "own your video stack": a self-hostable, S3-backed, open-format platform makes the vendor's fate irrelevant.

### Gaps

- No concrete first-hand migration post-mortems (Vimeo to X, Brightcove to X) with timelines and costs were found in this pass.
- No confirmation of any Brightcove price changes or product sunsets after the acquisition.
- No primary OVHcloud/api.video announcement.
- Wistia and JW Player ownership changes in 2023–2026 were not researched. JW Player merged with Connatix in 2024, from memory; not verified here.

## 4. Developer complaints and what is hard about self-hosting (HN and Reddit)

### Takeaway

Developers' complaints split into three groups: cost scaling (bandwidth and per-minute fees outgrowing revenue), managed APIs that are dev-only with no UI (Mux) or flaky (Cloudflare Stream, by anecdote), and the steep competence cliff of DIY. The DIY cliff covers encoding ladders, codec and device compatibility, hardware vs software encoders, CDN, players, moderation and malicious files.

### Cited Findings

- From "Ask HN: Share your FFmpeg settings for video hosting" (72 points, 45 comments, 2024-07-20):
  - "Video codec transcoding is very CPU resource expensive."
  - Hardware encoders give worse quality per bit than software. One commenter estimates software encoding takes about 150% longer for about half the file size at equal SSIM, and argues bandwidth savings outweigh encode time.
  - "simply MP4 with faststart is not enough"; use HLS or DASH.
  - "your costs will probably increase faster than your revenue."
  - yuv420p, AAC vs Opus and device compatibility traps.
  - Malicious payloads in containers; moderation and copyright as the bigger problem.
  - "You never get a satisfying answer, and you ultimately have to just pick something."

  — [HN](https://news.ycombinator.com/item?id=41018096)

- An older Ask HN on the most economical way to host video (2022, outside the window): the cheapest route assumes you can "be your own CDN" — [HN](https://news.ycombinator.com/item?id=30652075)
- A practitioner write-up runs one dedicated server (about €80/mo) with FFmpeg at 3 quality levels, nginx serving HLS and Cloudflare in front — [deepakness.com](https://deepakness.com/raw/self-hosting-videos/)
- Mux's own "6 Years Building Video Players. 9B Requests. Starting Over" (Jan 2026). Commenters raise native vs custom player controls (iOS pinch-zoom breakage), frame-accurate seeking (not possible with the native video element; WebCodecs suggested), DASH being mostly tied to DRM, and codec choice driving cost — [HN](https://news.ycombinator.com/item?id=46689342); [Mux blog](https://www.mux.com/blog/6-years-building-video-players-9-billion-requests-starting-over)
- FFmpeg multithreaded transcoding pipelines (HN, 350 points, Nov 2023) suggest DIY throughput is improving — [HN](https://news.ycombinator.com/item?id=38160703)
- Media over QUIC as a replacement for HLS/DASH live fanout (HN, 150 points, Nov 2023) points to the live-latency frontier — [HN](https://news.ycombinator.com/item?id=38264174)
- The MediaConvert AV1 and HEVC multi-pass multipliers (7x HD, 14x 4K vs 2x for basic AVC) quantify why modern codecs are costly to encode at managed rates — [AWS MediaConvert pricing](https://aws.amazon.com/mediaconvert/pricing/)

### Inferences

- The recurring DIY pain list maps directly onto product surface:
  - Opinionated encoding presets and ladders (including per-title and AV1 opt-in).
  - Input sanitization and probing.
  - HLS/CMAF packaging.
  - A drop-in player.
  - Signed playback.
  - Analytics (QoE).
  - Captions.
  - A management UI (the gap Mux leaves).
  - Live ingest (RTMP/SRT to LL-HLS/WebRTC).
- DRM and live are the hardest. DRM needs commercial license servers (Widevine, FairPlay, PlayReady), which an open-source project can only integrate, not provide.

### Gaps

- My searches returned no Reddit threads (r/webdev, r/selfhosted, r/videoengineering). Reddit sentiment is unverified in this pass.
- No quantified GPU transcoding cost (for example NVENC per-hour on cloud GPUs vs CPU x264/SVT-AV1) was gathered.
- No first-hand DRM self-hosting reports.

## 5. Market size and buyers

### Takeaway

"Online video platform" market estimates range from about $1.2B to $110B for 2025 because definitions differ. All of these are paywalled syndicated reports of low to medium reliability. Better proxies are public filings: Kaltura has about $180M/yr revenue (Q4 2025 × 4), Brightcove sold for about $233M, and Vimeo for about $1.38B.

### Cited Findings

- IMARC: about $1.2B (2025) to $2.9B (2034), 9.8% CAGR (narrow OVP software definition; paywalled, $3,999) — [GII/IMARC listing](https://www.giiresearch.com/report/imarc1451166-online-video-platform-market-report-by-model-type.html)
- Technavio: +$2.39B over 2024–2029 at a 20.7% CAGR; a later edition gives 21.1% for 2025–2030 — [Technavio](https://www.technavio.com/report/global-online-video-platform-market-analysis-share-2018)
- SkyQuest (via GII Korea): $9.62B (2023) and $11.27B (2024), rising to $40.1B by 2032 at a 17.2% CAGR — [GII Korea](https://www.giikorea.co.kr/report/sky1623794-online-video-platforms-market-size-share-growth.html)
- Market Research Future: about $109.7B in 2025, 16.4% CAGR. Its definition evidently includes consumer streaming, so it is not comparable — [MRFR](https://www.marketresearchfuture.com/de/reports/online-video-platform-market-29550)
- Reliability: these are syndicated, paywalled reports with undisclosed methods. The 100x spread shows the definitions are incompatible. Do not quote them as facts without the caveat.
- Hard proxies:
  - Kaltura Q4 2025 revenue: $45.5M — [SEC 8-K](https://www.sec.gov/Archives/edgar/data/1432133/000162828026018155/kaltura-q42025earningsrele.htm)
  - Brightcove sold for about $233M — [BusinessWire](https://www.businesswire.com/news/home/20250204639441/en)
  - Vimeo sold for about $1.38B — [TechCrunch](https://techcrunch.com/2025/10/31/what-is-bending-spoons-everything-to-know-about-aols-acquirer/)
- Buyer evidence from this pass: edtech platforms whose customers host on Vimeo, a martial-arts school app, and independent OTT services such as Dropout — [HN](https://news.ycombinator.com/item?id=46707699). Kaltura's acquisitions (PathFactory for B2B content marketing, eSelf for AI avatars) point to enterprise, marketing and education buyers — [Kaltura 10-Q](https://www.sec.gov/Archives/edgar/data/0001432133/000162828026033466/kltr-20260331.htm)

### Inferences

- The developer-API slice (Mux, Cloudflare Stream, Bunny, api.video) is probably a low-billions-or-less market. Exit values of $233M (Brightcove) and $1.38B (Vimeo) for companies with large revenue bases signal a mature, slow-growth incumbent segment. That is a weak market for a new SaaS but a reasonable one for an open-source wedge that undercuts on cost.

### Gaps

- No vertical breakdown found (e-learning, fitness, religious streaming, sports, telehealth). Vertical demand claims would need dedicated sources.
- No revenue figures for Mux, Bunny or Wistia (private).

## 6. Existing open-source video infrastructure and traction

### Takeaway

Open source is strong on components (FFmpeg, players, live media servers) but nearly empty for an integrated, API-first "Mux-shaped" VOD and live platform. Live servers (SRS, MediaMTX) have 20–29k stars and portals (PeerTube, MediaCMS) are present. The only explicit "open-source Mux alternative" found, Hovod, has 48 stars.

### Cited Findings

GitHub stars and last push, queried via the GitHub API on 2026-10-26 — [GitHub API](https://api.github.com):

| Repo                                                                              | Stars  | License             | Last push                       | Role                                                                                                                               |
| --------------------------------------------------------------------------------- | ------ | ------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| [FFmpeg/FFmpeg](https://github.com/FFmpeg/FFmpeg)                                 | 65,725 | LGPL/GPL            | 2026-10-25                      | Transcoding core                                                                                                                   |
| [videojs/video.js](https://github.com/videojs/video.js)                           | 40,015 | Apache-2.0 (custom) | 2026-10-25                      | Player                                                                                                                             |
| [ossrs/srs](https://github.com/ossrs/srs)                                         | 29,366 | MIT                 | 2026-10-25                      | Live server (RTMP/SRT/WebRTC/HLS)                                                                                                  |
| [bluenviron/mediamtx](https://github.com/bluenviron/mediamtx)                     | 20,512 | MIT                 | 2026-10-25                      | Live/RTSP/WebRTC relay                                                                                                             |
| [video-dev/hls.js](https://github.com/video-dev/hls.js)                           | 17,011 | Apache-2.0          | 2026-10-24                      | HLS player                                                                                                                         |
| [Chocobozzz/PeerTube](https://github.com/Chocobozzz/PeerTube)                     | 15,364 | AGPL-3.0            | 2026-10-16                      | Federated video portal                                                                                                             |
| [arut/nginx-rtmp-module](https://github.com/arut/nginx-rtmp-module)               | 14,026 | BSD-2               | 2024-12-24 (stale)              | Legacy live                                                                                                                        |
| [owncast/owncast](https://github.com/owncast/owncast)                             | 11,625 | MIT                 | 2026-10-25                      | Single-stream live                                                                                                                 |
| [shaka-project/shaka-player](https://github.com/shaka-project/shaka-player)       | 8,261  | Apache-2.0          | 2026-10-24                      | DASH/HLS/DRM player                                                                                                                |
| [mediacms-io/mediacms](https://github.com/mediacms-io/mediacms)                   | 5,165  | AGPL-3.0            | 2026-10-22                      | Video CMS/portal                                                                                                                   |
| [ant-media/Ant-Media-Server](https://github.com/ant-media/Ant-Media-Server)       | 4,744  | Open core           | 2026-10-25                      | WebRTC live (enterprise paid)                                                                                                      |
| [gpac/gpac](https://github.com/gpac/gpac)                                         | 3,317  | LGPL-2.1            | 2026-10-23                      | Packaging/MP4Box                                                                                                                   |
| [OvenMediaLabs/OvenMediaEngine](https://github.com/OvenMediaLabs/OvenMediaEngine) | 3,294  | AGPL-3.0            | 2026-10-22                      | Sub-second live                                                                                                                    |
| [muxinc/media-chrome](https://github.com/muxinc/media-chrome)                     | 2,760  | MIT                 | 2026-10-23                      | Player UI components (Mux)                                                                                                         |
| [shaka-project/shaka-packager](https://github.com/shaka-project/shaka-packager)   | 2,641  | BSD-style           | 2026-08-21                      | Packaging/DRM encryption                                                                                                           |
| [livepeer/go-livepeer](https://github.com/livepeer/go-livepeer)                   | 587    | MIT                 | 2026-10-20                      | Decentralized transcoding node                                                                                                     |
| [Synapsr/Hovod](https://github.com/Synapsr/Hovod)                                 | 48     | —                   | 2026-10-22 (created 2026-02-23) | Self-described "open-source Mux alternative": upload, HLS 360p–4K, S3, dashboard, analytics, AI transcription, single Docker image |

- Livepeer's official timeline: its 2024 pivot to "real-time AI video infrastructure" (Cascade), and in 2025 "majority of network fees now driven by AI inference, beyond transcoding." Its roadmap admits the network "cannot consistently convert decentralized transcoding capacity into production-grade workloads" — [Livepeer docs: evolution](https://docs.livepeer.org/v2/home/about/evolution); [Livepeer roadmap](https://roadmap.livepeer.org/p/upgrade-transcoding-capabilities)
- Backblaze publishes a sample "Mux / Cloudflare Stream-style pipeline at object-storage cost" (FFmpeg ladder 360/720/1080, B2, hls.js; 0 stars, Aug 2026). Storage vendors are actively courting this use case — [GitHub](https://github.com/backblaze-b2-samples/ffmpeg-hls-vod-transcoder)
- Self-hosted directories list Mux alternatives, but none are drop-in API equivalents — [selfhostyourself.com](https://selfhostyourself.com/alternative-to/mux-video)

### Inferences

- The gap is the integration layer: API, auth, multi-tenant orgs, upload, encode queue, packaging, signed playback, webhooks, analytics, player and dashboard, all on S3-compatible storage. Each piece exists separately (FFmpeg, Shaka Packager/GPAC, hls.js/Video.js/media-chrome, SRS/MediaMTX for live). No project with real traction assembles them into a Mux-like product.
- Licensing matters. The live servers are mostly MIT; PeerTube, MediaCMS and OvenMediaEngine are AGPL. An MIT project can embed MIT/Apache components freely.
- Livepeer's shift away from transcoding toward AI suggests decentralized transcoding did not find product-market fit. An "AI on video" layer (transcripts, chapters, search) is where the funded energy has moved; Hovod and Kaltura are both bundling it.

### Gaps

- No funding data for Hovod, Ant Media or OvenMediaLabs. The Livepeer 2025 funding amount was not found.
- No Supabase-style video BaaS projects with traction were identified. Possible absence, not confirmed.
- No usage or adoption metrics (docker pulls, production deployments) beyond GitHub stars.
- The Cloudinary/ImageKit/Gumlet video pricing comparison was not covered.
