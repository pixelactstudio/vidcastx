# Trust, Authenticity, AI and Moderation Problems in Video (2023–2026)

Research date: 2026-10-26. About 21 searches and fetches. Many hits were secondary or vendor blogs, so the confidence of each claim is flagged inline. The Gaps sections list claims I know from background but could not verify in this session; they are not cited as fact.

## 1. Scale and harm of deepfake and synthetic video

### Takeaway

Deepfake-enabled fraud is real, measurable and growing fast. The FBI logged $893M in AI-linked losses in 2025, its first year tracking the category, and calls that a floor. The anchor case is Arup's ~US$25M loss on a fully deepfaked video call. Growth percentages from vendors are large but use different baselines, so they are not comparable with each other.

### Cited Findings

- **FBI IC3 2025 Annual Report:** first report in IC3's 25-year history with a dedicated AI section. It logged 22,364 complaints with an AI-related descriptor and $893M in adjusted losses, and says the figure is a floor because attribution depends on victims recognising AI. — [IC3 2025 Annual Report (PDF)](https://www.ic3.gov/AnnualReport/Reports/2025_IC3Report.pdf); [SecureWorld summary](https://www.secureworld.io/industry-news/ai-enabled-fraud-topped-893m-fbi)
- **FBI IC3 2025, by category:** more than $30M in AI-involved business email compromise (BEC), more than $19M in confidence/romance scams with a likely AI link, and more than $5M in "distress" scams. Total cyber-enabled losses were nearly $21B. — [SecureWorld](https://www.secureworld.io/industry-news/ai-enabled-fraud-topped-893m-fbi); [FBI press release](https://www.fbi.gov/news/press-releases/cryptocurrency-and-ai-scams-bilk-americans-of-billions)
- **FBI IC3 2025, employment scams:** about $13M lost to AI-involved employment scams that used voice deepfakes in online interviews. Secondary source only. — [Stingrai summary](https://www.stingrai.io/blog/deepfake-statistics-2026)
- **Arup:** the UK engineering firm lost about US$25M (HK$200M). An employee in Hong Kong joined a video call where the "CFO" and every other participant were deepfakes, then made 15 transfers to 5 Hong Kong bank accounts. Hong Kong police disclosed the case in February 2024; Arup identified itself as the victim in May 2024. Arup confirmed that fake voices and images were used. — [CFO Dive](https://www.cfodive.com/news/scammers-siphon-25m-from-engineering-firm-arup-via-ai-deepfake-cfo/716501/); [AI Incident Database (quotes CNN, "Finance worker pays out $25 million after video call with deepfake 'chief financial officer'")](https://incidentdatabase.ai/ja/reports/3622); [PurpleSec](https://purplesec.us/breach-report/arup-deepfake/)
- **Arup, follow-up:** as of early 2025, no arrests had been announced and the funds had not been recovered. Single secondary source. — [PurpleSec](https://purplesec.us/breach-report/arup-deepfake/)
- **Sumsub Identity Fraud Report 2025–2026 (published 25 Nov 2025):** based on 4M+ fraud attempts plus a survey of 1,200+ end users and 300+ fraud professionals. Deepfakes are 11% of the top first-party fraud schemes. AI-assisted document forgery went from 0% to 2% in 2025, or about 1 in 50 forged documents. — [Sumsub newsroom](https://sumsub.com/newsroom/sumsubs-annual-report-fraud-shifts-to-complex-multi-step-schemes-in-2025-agentic-ai-scams-poised-to-surge-in-2026/)
- **Sumsub, other figures:** "sophisticated" fraud rose from 10% of identity fraud in 2024 to 28% in 2025, while the overall identity-fraud rate fell from 2.6% to 2.2%. Sumsub Q1 data is also quoted as showing a 700% global rise in deepfake fraud between Q1 2024 and Q1 2025. Both come via secondary aggregators. — [Trusona](https://www.trusona.com/blog/deepfake-fraud-statistics-2026); [Keepnet](https://keepnetlabs.com/blog/deepfake-statistics-and-trends)
- **Conflicting Sumsub figure:** StationX cites "6.5% of fraud attempts" for deepfakes in 2025. This measures something different from the 11% figure, so the two should not be combined. — [StationX](https://app.stationx.net/articles/deepfake-statistics)
- **Deloitte:** projects US losses from generative-AI-enabled fraud rising from $12.3B (2023) to $40B by 2027, a 32% CAGR. Secondary citation. — [Keepnet](https://keepnetlabs.com/blog/deepfake-statistics-and-trends)
- **Pindrop:** reports a more than 1,300% rise in deepfake fraud attempts in contact centres in 2024, based on 1.2B calls. Vendor figure, via an aggregator. — [Stingrai](https://www.stingrai.io/blog/deepfake-statistics-2026)

### Inferences

- The defining harm vector for video is real-time impersonation (live calls, KYC liveness checks). Uploaded files matter less here. A hosting platform cannot directly fix live-call fraud.
- A platform can still help in two ways: attesting that a _recorded_ asset is authentic (provenance), and fast takedown of non-consensual intimate imagery (NCII).
- The vendor growth rates (700%, 1,100%, 1,300%) are marketing-grade numbers. The FBI and IC3 figures are the most defensible ones to cite.

### Gaps

- I did not retrieve the primary Deloitte report, any Sensity report (from memory, Sensity's 2019 study found about 96% of deepfakes online were non-consensual pornography; not verified here), or Europol's IOCTA / "Facing reality" deepfake reports.
- I found no reliable aggregate figures on election-disinformation deepfakes in 2024–2026. Known incidents from background include the Biden robocall in New Hampshire (Jan 2024) and Slovakia's 2023 audio deepfake; neither was verified in this session.
- I found no quantified data on how much NCII and deepfake pornography is _video_ specifically.

## 2. Content provenance: C2PA / Content Credentials, watermarking, SynthID

### Takeaway

C2PA is real but thin for video. YouTube shows "Captured with a camera" only for C2PA 2.1+ capture with no edits. TikTok reads credentials. Cloudflare preserves credentials for _images_ only. Open-source signing (c2pa-rs, c2patool) handles MP4 and MOV files and file-based fragmented MP4, but signing a multi-rendition HLS/DASH presentation is still an open gap. That is exactly what a transcoding platform produces, so ordinary transcoding breaks the provenance chain. Invisible watermarks such as SynthID can be removed under research attacks.

### Cited Findings

- **YouTube:** launched the "Captured with a camera" disclosure on 16 Oct 2024 through a CAI/C2PA partnership. The label appears under "How this content was made" in the description. It requires capture tools with C2PA 2.1+ support. Edits to sound or visuals, or edits that break traceability, remove the label. A missing label does _not_ mean a video is synthetic. — [Tubefilter, 2024-10-16](https://www.tubefilter.com/2024/10/16/youtube-transparency-disclosure-c2pa-cai-generative-ai/); [MediaNama, Oct 2024](https://www.medianama.com/2024/10/223-youtube-launches-captures-with-camera-label-tackle-deepfakes/)
- **YouTube, at launch:** "major camera manufacturers are still working to implement the necessary support." — [Tubefilter](https://www.tubefilter.com/2024/10/16/youtube-transparency-disclosure-c2pa-cai-generative-ai/)
- **TikTok:** reported as the first video-sharing platform to implement Content Credentials (May 2024). The reported number of labelled videos conflicts between sources (1.3B vs 3B); these are secondary blogs. — [MakeInfluence](https://www.makeinfluence.com/en/academy/content-credentials-c2pa-how-platforms-label-ai-assisted-content); [TextSight](https://www.textsight.ai/blog/c2pa-content-credentials-guide/)
- **Platforms overall:** major distribution platforms display credentials when present but do not require them, and most social platforms strip metadata on upload. LinkedIn is cited as an exception for images. Secondary source. — [TextSight](https://www.textsight.ai/blog/c2pa-content-credentials-guide/)
- **Capture hardware:** the Sony PXW-Z300 is cited as the first professional video camera with C2PA for video. Google Pixel video credentials are reported only through user reports (around July 2026), and Pixel 9 video support is not confirmed. — [c2paviewer supported devices](https://c2paviewer.com/supported-devices)
- **Nikon:** a certificate revocation disrupted Nikon's signing service, an example of PKI fragility. — [c2paviewer](https://c2paviewer.com/supported-devices)
- **Midjourney:** does not embed C2PA as of early 2026. — [TextSight](https://www.textsight.ai/blog/c2pa-content-credentials-guide/)
- **Cloudflare:** added "Preserve Content Credentials" to Cloudflare Images in Feb 2025, because CDN transforms such as resizing or format changes previously stripped C2PA. The setting is account-wide for hosted images and per zone for remote transforms. It applies to **images only**. — [Cloudflare docs](https://developers.cloudflare.com/images/transform-images/preserve-content-credentials/); [SDxCentral](https://www.sdxcentral.com/news/cloudflare-launches-one-click-content-credentials-to-track-image-authenticity-and-preserve-creator-attribution/)
- **c2pa-rs (official) supported video and audio formats:** avi, mov, mp4 (`video/mp4`, `application/mp4`), m4a, mp3, wav and flac. Fragmented MP4 (DASH) is supported "only for file-based operations from the Rust library". HLS is not mentioned. — [c2pa-rs supported-formats.md](https://github.com/contentauth/c2pa-rs/blob/main/docs/supported-formats.md)
- **c2patool 0.9.5 (older release, about 2 years old):** said fragmented MP4 was "not yet supported", which shows how recently fragmented support arrived. — [crates.io c2patool 0.9.5](https://crates.io/crates/c2patool/0.9.5)
- **Multi-rendition signing gap:** an open issue says the SDK cannot sign several fMP4 renditions as one HLS/DASH presentation with a shared manifest store. Signing each rendition independently "authenticates separate assets", and C2PA 2.4 §A.5.3 requires identical manifest stores in the initialization segments. The issue is on a fork (mstattma/c2pa-rs), so it may be ahead of or behind upstream. — [GitHub issue #13](https://github.com/mstattma/c2pa-rs/issues/13)
- **Community workarounds:** Qualabs' open-source toolkit signs DASH segments with c2patool as they are produced, for live streams, and a third-party Go library offers `SignFragmented` for DASH/CMAF sets. Neither is official. — [qualabs/c2pa-live-video-toolkit](https://github.com/qualabs/c2pa-live-video-toolkit); [c2pa-inspector issue #22](https://github.com/richardwooding/c2pa-inspector/issues/22)
- **CAI course material:** the Content Authenticity Initiative's implementer course includes a section on signing and validating fragmented video. — [learn.contentauthenticity.org](https://learn.contentauthenticity.org/)
- **SynthID-Image watermark:** a 2026 preprint reports SynthID-Image "suffers a catastrophic failure" under advanced removal attacks, with a 100% attack success rate listed for UnMarker. — [MarkNull, arXiv 2608.10166](https://arxiv.org/pdf/2608.10166)
- **UnMarker:** reported via IEEE Spectrum to fully defeat HiDDeN and similar watermarks and to reach 79% success against SynthID, which Google disputes. Secondhand; not verified against the original. — [Seorce summary](https://seorce.com/posts/can-ai-watermarks-be-removed-or-bypassed-what-the-research-says)
- **SynthID-Text:** vulnerable to paraphrasing and back-translation. — [arXiv 2508.20228](https://arxiv.org/html/2508.20228v1)
- **Forensic readiness:** a 2026 empirical study is titled "AI Watermark Evidence Fails Forensic Readiness". Title only; contents not reviewed. — [arXiv 2607.16010](https://arxiv.org/html/2607.16010v1)

### Inferences

- **The transcoding gap is the central opening for VidcastX.** A video platform necessarily re-encodes (ABR ladder, HLS/CMAF segments), and doing so destroys the capture device's signature. The right C2PA pattern is to verify the ingest manifest, then emit a new signed manifest whose "ingredient" is the original and whose actions are "transcoded". The open-source tooling for that, especially for HLS/CMAF multi-rendition presentations, is immature. Cloudflare solved the equivalent problem for images but not, as far as I found, for Stream video.
- **No mainstream web video player shows Content Credentials inline.** I did not verify this. A player-side badge that verifies the manifest would be differentiating if confirmed.
- **Watermarks are a weak signal** and should be one input among several, alongside signed provenance, rather than a sole determinant.

### Gaps

- Meta "AI info" labels, LinkedIn's CR icon, and Cloudflare Stream (video) C2PA support: no primary source found this session.
- I could not confirm whether any video.js, hls.js, Shaka or Mux Player plugin displays C2PA.
- No video-specific SynthID robustness study was found. VideoMarkBench was mentioned only in passing.
- Current C2PA spec version and whether upstream c2pa-rs has closed the HLS/CMAF presentation gap: unverified.

## 3. Regulation forcing action

### Takeaway

2025–2026 is when obligations became binding: China (Sept 2025), India (Feb 2026), the US TAKE IT DOWN Act (May 2026) and EU AI Act Art. 50 (Aug 2026). For a _video host_, the concrete duties are fast NCII takedown with re-upload blocking (US: 48h, India: 2–3h), detecting and displaying AI labels or metadata on upload (China, India), and deepfake labelling by deployers (EU). All of these favour tooling that reads and preserves provenance metadata and hashes content.

### Cited Findings

- **EU AI Act Art. 50:** transparency obligations apply from 2 Aug 2026. The Commission's final Art. 50 guidelines were published 20 Jul 2026 and are non-binding. The voluntary Code of Practice on Transparency of AI-Generated Content was confirmed adequate for showing compliance with Art. 50(2), (4) and (5). — [Faegre Drinker, Jul 2026](https://www.faegredrinker.com/en/insights/publications/2026/7/eu-ai-act-commission-confirms-transparency-code-of-practice-as-adequate-and-publishes-final-version-of-its-guidelines-on-transparency-obligations); [EC FAQ](https://digital-strategy.ec.europa.eu/en/faqs/transparency-obligations-under-article-50-ai-act); [Art. 50 text](https://artificialintelligenceact.eu/article/50/)
- **EU Code of Practice:** providers of generative systems are expected to apply multilayered machine-readable marking of outputs. Deployers must label deepfakes, with only light disclosure for evidently artistic, satirical or fictional works. The Commission takes a broad territorial view: content on the globally accessible internet may trigger the obligation even without EU targeting. — [Paul Weiss](https://www.paulweiss.com/insights/client-memos/eu-finalises-transparency-rules-for-ai-generated-content); [TechPolicy.Press](https://www.techpolicy.press/the-eus-ai-transparency-code-of-practice-explained/); [Peterka Partners](https://blog.peterkapartners.com/article-50-of-the-ai-act-in-practice-transparency-of-ai-systems-content-labeling-and-deepfakes/)
- **US TAKE IT DOWN Act:** platform duties effective 19 May 2026. Covered platforms must remove NCII, including AI-generated intimate depictions per secondary sources, within 48 hours of a valid request, along with known identical copies, and must provide a clear request mechanism. Civil penalties are up to $53,088 per violation. — [FTC business blog, May 2026](https://www.ftc.gov/business-guidance/blog/2026/05/take-it-down-act-enforcement-starts-now-what-know-about-ftc-tida); [FTC press release](https://www.ftc.gov/news-events/news/press-releases/2026/05/ftc-chairman-ferguson-advises-companies-comply-take-it-down-act)
- **TAKE IT DOWN Act enforcement:** the FTC sent warning letters to at least 15 companies (including Amazon, Meta, Microsoft and X) and opened a complaint portal (TakeItDown.ftc.gov, consumer alert Sept 2026). Counsel advise building hashing to catch reposts and keeping compliance records. — [FTC consumer alert, Sept 2026](https://consumer.ftc.gov/consumer-alerts/2026/09/did-online-platform-fail-quickly-take-down-your-intimate-images-report-it-ftc); [WilmerHale, Jun 2026](https://www.wilmerhale.com/en/insights/client-alerts/20260615-the-take-it-down-act-goes-live)
- **China, labelling measures:** effective 1 Sep 2025 alongside the mandatory national standard GB 45438-2025. They require dual labels: an explicit visible or audible one and an implicit metadata one carrying the provider and a content ID. Distribution platforms must check uploads for metadata labels and inform users. — [Harris Sliwoski](https://harris-sliwoski.com/chinalawblog/chinas-new-ai-labeling-rules-what-every-china-business-needs-to-know/); [MMLC](https://mmlcgroup.com/china-ai-labelling-rules/)
- **China, enforcement:** the CAC named three ByteDance products for non-compliance on 28 Apr 2026. Single secondary source. — [regulations.ai](https://regulations.ai/regulations/RAI-CN-NA-CONTENT-2025)
- **India, IT Rules amendment:** notified 10 Feb 2026, effective 20 Feb 2026. It defines "synthetically generated information" (audio-visual, not plain text). It requires visible labels, embedded permanent metadata and a unique identifier where feasible, which must not be removed. Takedown deadlines are reported as 3 hours for flagged unlawful content and 2 hours for NCII including deepfake nudity; sources differ on exact windows. — [HLC](https://www.hlc.com/en/publications/india-introduces-mandatory-labelling-for-ai-and-3hour-takedown-for-illegal-content); [Legal500](https://www.legal500.com/intelligence/india/media-telecoms-it-entertainment/2026-it-rules-amendments-ai-content-labelling-and-intermediary-obligations)
- **India, criticism:** the Internet Freedom Foundation criticises the rules' reliance on detection and labelling tools that "work poorly". — [IFF](https://internetfreedom.in/it-intermediary-amendment-rules-2026-contradict-their-purpose/)
- **UK Online Safety Act:** illegal-harms risk assessments were due by 31 Mar 2025, including for "small but risky" services. Fines are up to the greater of 10% of turnover or £18M, and courts can order blocking. An estimated 100,000 services are in scope. — [The Register, Jan 2025](https://www.theregister.com/2025/01/14/online_safety_act/); [Techdirt, Dec 2024](https://www.techdirt.com/2024/12/20/death-of-a-forum-how-the-uks-online-safety-act-is-killing-communities/)
- **UK enforcement against an offshore site:** Ofcom fined a US-hosted suicide forum £950,000, and a partial geoblock was treated as sufficient. Single source. — [TechTimes, Jul 2026](https://www.techtimes.com/articles/321336/20260723/online-safety-act-cannot-block-suicide-forum-linked-to-164-uk-deaths-ofcom-admits.htm)

### Inferences

- **A self-hosted operator is the "platform" under these laws, not the software author.** An OSS project that ships compliance primitives can materially lower the operator's burden. Useful primitives:
  - NCII request intake with a 48h SLA clock
  - perceptual-hash re-upload blocking
  - C2PA / implicit-label detection on ingest
  - visible AI labels in the player
  - audit logs
- India's and China's metadata-label requirements, and the EU's machine-readable marking, all converge on C2PA-style embedded metadata. Preserving that metadata through transcoding becomes a compliance issue, not only a nice-to-have.

### Gaps

- **EU DSA:** obligations for hosting services (Art. 16 notice-and-action, Art. 17 statements of reasons) and the small-enterprise exemptions were not researched this session.
- **EU Digital Omnibus:** whether the late-2025 package delayed any Art. 50 provisions (for example a grace period for 50(2) marking) is unverified.
- **US state deepfake laws:** election and NCII laws (e.g., California AB 2655/2839 and court challenges) were not covered.
- **TAKE IT DOWN Act scope:** the exact statutory definition of "covered platform" was not verified.

## 4. Moderation burden for small and self-hosted platforms

### Takeaway

The burden is documented mostly through the UK Online Safety Act forum closures and the Stanford finding of known child sexual abuse material (CSAM) on the fediverse. Free tooling exists but is gated: Cloudflare's CSAM Scanning Tool only works if you are on Cloudflare, and PhotoDNA, Safer and NCMEC access involve vetting. I found no documented case of a PeerTube instance closing specifically over CSAM. Closures on record cite cost and time.

### Cited Findings

- **Stanford Internet Observatory (Jul 2023):** found 112 matches of known CSAM in about 325,000 Mastodon posts over two days across the top 25 instances, using PhotoDNA and SafeSearch. It noted Mastodon "has no built-in mechanism to report CSAM to the relevant child safety organizations" and recommended PhotoDNA plus CyberTipline integration. Coverage citing 600+ items includes suspected material. — [SiliconANGLE](https://siliconangle.com/2023/07/24/researchers-stanford-sound-alarm-mastodons-significant-child-abuse-material-problem/); [Silicon Republic](https://www.siliconrepublic.com/business/mastodon-child-sexual-abuse-csam-fediverse)
- **UK closures:**
  - Microcosm, about 300 small forums including LFGSS, was shut down by its operator, who deleted the forums on 16 Mar 2025 and called compliance "effectively impossible".
  - Dads With Kids and The Hamster Forum also closed.
  - Lemmy.zip, hosted in Finland, cited legal risk.
    — [Techdirt](https://www.techdirt.com/2024/12/20/death-of-a-forum-how-the-uks-online-safety-act-is-killing-communities/); [PrivacySavvy](https://privacysavvy.com/news/privacy/uk-online-safety-act-free-speech)
- **Cloudflare CSAM Scanning Tool:** announced 18 Dec 2019 as free for all customers. It uses fuzzy hashing against NCMEC lists, blocks matches with HTTP 451 and notifies the customer. It was later updated to remove the need for the customer's own NCMEC credentials, with Cloudflare reporting matches to NCMEC directly as a third party; the date of that change was not found. — [Cloudflare blog](https://blog.cloudflare.com/the-csam-scanning-tool); [Cloudflare child safety](https://www.cloudflare.com/trust-hub/child-safety/); [INHOPE](https://inhope.org/articles/cloudflare-simplifying-the-fight-against-csam)
- **PeerTube moderation model:** moderation is each instance's own responsibility. Guides recommend account approval before uploads, upload limits, and automated known-CSAM checks where required. Managed hosts (e.g., Cloud68) explicitly exclude moderation from support. — [HN thread](https://news.ycombinator.com/item?id=42389394); [Cloud68](https://cloud68.co/managed-hosting/peertube); [Fediview guide](https://fediview.com/articles/peertube-launch-decentralized-video-platform/)
- **PeerTube closure example (scitech.video):** shut down over time, maintenance cost and low usage, not CSAM. — [Schallbert's blog](https://blog.schallbert.de/en/fediverse-ups-and-downs/)
- **Proposed US STOP CSAM Act:** would penalise providers that "intentionally host or store" CSAM or fail to file satisfactory CyberTipline reports. Status not verified. — [Wikipedia](https://en.wikipedia.org/wiki/STOP_CSAM_Act)

### Inferences

- The Cloudflare tool scans _images_ served through Cloudflare's cache. Video CSAM needs frame and keyframe extraction plus video hashing (e.g., PhotoDNA for Video, Meta's open-source TMK+PDQF / PDQ), which is a heavier pipeline. VidcastX already runs FFmpeg in the transcoder, so a pluggable "trust & safety hook" stage at transcode time would be cheap to add. It could do keyframe extraction, perceptual hashes, matching against operator-supplied hash lists, quarantine, and an NCMEC/report export.
- The real barrier for small hosts is access to hash lists and the legal reporting workflow, not compute. An OSS platform cannot grant list access, but it can make integration a configuration switch. Integration targets: Thorn Safer, PhotoDNA, Cloudflare, and Tech Coalition / GIFCT hash-sharing for members.

### Gaps

- No primary data was found on Thorn Safer pricing or eligibility, Microsoft PhotoDNA licensing for small hosts, or GIFCT membership requirements and hash-sharing access.
- No primary source was found for PhotoDNA-for-video availability or Meta's PDQ/TMK open-source video hashing. From memory, Meta open-sourced PDQ and TMK+PDQF in 2019; not verified here.
- No incident was found of a PeerTube instance shut down specifically over CSAM. This absence is a finding.
- Typical cost figures for running moderation on a small instance: not found.

## 5. Copyright: Content ID-like matching and AI training scraping

### Takeaway

Fingerprint matching outside YouTube is sold by a handful of enterprise vendors: Audible Magic, and Pex, now owned by Vobile. Nothing open-source and turnkey for video surfaced. Creators have strong evidence that their videos were scraped for AI training without consent.

### Cited Findings

- **Proof News (Jul 2024):** subtitles from 173,536 YouTube videos across 48,000+ channels were in the "YouTube Subtitles" dataset inside EleutherAI's Pile. The dataset was used by Anthropic, Nvidia, Apple, Salesforce and others. The channels include Khan Academy, MIT, Harvard, NPR, BBC, MrBeast and PewDiePie. Anthropic and Salesforce confirmed using the Pile. Creators were not asked. YouTube says scraping violates its terms. — [Proof News](https://www.proofnews.org/apple-nvidia-anthropic-used-thousands-of-swiped-youtube-videos-to-train-ai/); [The Register, 2024-07-17](https://www.theregister.com/2024/07/17/youtube_video_subtitles_ai/)
- **Proof News search tool:** Proof News built a lookup tool so creators can check whether their videos are in AI training data. — [Proof News search](https://www.proofnews.org/youtube-ai-search/)
- **Audible Magic:** a recognition layer that platforms integrate. It does not charge rightsholders to register works and claims a "near-zero" false-positive rate; that is a vendor claim. — [Audible Magic](https://audiblemagic.com/?p=5417); [Third Chair comparison](https://usethirdchair.com/blog/top-content-id-companies-for-music-rights-teams)
- **Pex and Vobile:** Pex was acquired by Vobile. Pex is positioned for user-generated content (UGC) identification and Vobile for enterprise rights teams. — [Hypebot](https://www.hypebot.com/hypebot/tag/content-id); [Third Chair](https://usethirdchair.com/blog/top-content-id-companies-for-music-rights-teams)

### Inferences

- An OSS platform plausibly cannot ship a global reference database the way Content ID does. It can ship an adapter interface for commercial matchers, plus self-service perceptual-hash matching within an operator's own catalogue to detect re-uploads, which the TAKE IT DOWN Act already pushes toward.
- On AI scraping, a self-hosted platform gives creators control the big platforms do not: robots/AI-crawler directives, signed URLs, rate limiting, and C2PA "do not train" assertions. C2PA includes a training-and-data-mining assertion, which I know from background but did not verify this session.

### Gaps

- No 2025–2026 data was found on Content ID false-claim rates or disputes, or on pricing for Audible Magic or Pex.
- Status of lawsuits by YouTube creators against AI companies (2024–2026) and of YouTube's third-party training opt-in (Dec 2024): not verified this session.
- Whether any open-source video fingerprinting library is production-grade: not found.

## 6. Evidence of demand: newsrooms, courts, human-rights documentation

### Takeaway

Demand for verifiable video is proven in the human-rights and legal-evidence space: eyeWitness has 20,000+ verified items from Ukraine, ProofMode has added C2PA, and WITNESS runs a deepfake forensics response force. Courts still discount user-generated video without a clear chain of custody. This niche needs exactly what a self-hostable platform offers: custody, provenance retention and control over data location.

### Cited Findings

- **eyeWitness to Atrocities:** an International Bar Association initiative founded in 2015. Its app stamps time and location and uploads to a secure server that keeps a "trusted chain of custody". Ukrainian users deposited 20,000+ verifiable videos, photos and audio files of alleged war crimes, and part of that material was submitted to the UN Commission of Inquiry. — [eyeWitness](https://www.eyewitness.global/); [IBA press release](https://www.ibanet.org/eyeWitness-to-atrocities-app-surpasses-collection-of-20000-verifiable-items-of-potential-human-rights-violations-in-Ukraine-and-group-submits-evidence-to-UN-COI)
- **Mock-jury study (2026):** user-generated evidence was considered insufficient to convict in the tested scenario. Jurors cited editing and anonymous sources as reasons for scepticism even after expert verification. — [ScienceDirect, Journal of Criminal Justice](https://www.sciencedirect.com/science/article/pii/S0047235226001340)
- **ProofMode:** developed by Guardian Project, WITNESS and Okthanks since 2013. It adds signed C2PA actions, claims and attestations, via C2PA 1.x (SimpleC2PA on the C2PA Rust library) and a C2PA 2.x beta built with Adobe's mobile SDKs. It is credited as an early inspiration for C2PA. — [Guardian Project: ProofMode and C2PA](https://guardianproject.info/code/c2pa); [TWiT](https://twit.tv/posts/tech/content-authentication-ai-era)
- **WITNESS Deepfakes Rapid Response Force:** connects journalists and fact-checkers with media-forensics experts to analyse suspected AI-manipulated content, because frontline actors lack access to forensics. — [WITNESS gen-ai](https://www.gen-ai.witness.org/deepfakes-rapid-response-force)
- **WITNESS inside C2PA:** co-chaired C2PA's Threats and Harms Task Force, which ran a harms and misuse assessment of the spec. — [IETF 113 slides](https://datatracker.ietf.org/meeting/113/materials/slides-113-hrpc-harms-modelling-in-the-c2pa-witness-00.pdf); [WITNESS blog, 2022](https://blog.witness.org/2022/01/potentially-systematic-provenance-and-authenticity-infrastructure/)

### Inferences

- **Concrete buyer profiles for a self-hostable, provenance-preserving video platform:**
  - NGOs and legal teams that cannot put evidence on YouTube (takedowns, data jurisdiction)
  - newsrooms that must prove footage is unaltered
  - organisations that need on-premises custody logs
- **What these buyers need:** ingest that _verifies and keeps_ C2PA/ProofMode manifests, hashes of the immutable original (keeping the master, which VidcastX already does), append-only access/custody logs, and playback that shows the provenance chain. This is distinctive versus Mux, Cloudflare Stream and YouTube.
- **Caution:** courts still weigh human testimony and custody. Provenance metadata helps but does not guarantee admissibility, per the mock-jury evidence.

### Gaps

- **Body cameras:** no source was found for C2PA or signing in body cameras (e.g., Axon) or for insurance-claims video verification.
- **Newsrooms:** no source was found for adoption of C2PA video workflows (e.g., BBC Verify, AFP, Reuters).
- **Community sentiment:** no HN or Reddit sentiment on C2PA was collected. Known criticisms from background, not verified here, are privacy concerns, "absence of label means nothing", and stripping by platforms.
- **Market size:** no figures were found on demand or spending by legal-evidence and human-rights organisations on video infrastructure.
