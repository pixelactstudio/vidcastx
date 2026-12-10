# Institutional video pain (2023–2026): education, government, public sector, nonprofits, healthcare, archives, enterprise

Research date: 2026-10-26. Events before 2023 are marked **[context]**. Vendor blogs (3Play, Verbit, Kaltura, Kapwing, Acolad, Wasabi, etc.) are flagged where used because they sell remediation or storage.

## 1. Accessibility law deadlines and the captioning / audio-description backlog (ADA Title II, Section 504, EAA, cost, lawsuits, deletions)

### Takeaway

US public entities now have a hard but moving WCAG 2.1 AA deadline for web video: captions and audio description for prerecorded media. DOJ pushed it back one year on 2026-04-20 because entities could not comply and automated remediation was not reliable enough, and the National Federation of the Blind is suing to undo the delay. The cost of human captioning (about $2/min) and audio description ($7.50–$12.50+/min) against huge backlogs pushes institutions to triage, label content as "archive", or take it down. The 2017 UC Berkeley case is the reference precedent for deletion. I found no documented 2025–2026 mass deletion.

### Cited Findings

**ADA Title II rule and the 2026 extension**

- The DOJ's Title II web rule (2024) requires state and local governments, including public universities, to meet WCAG 2.1 Level AA for web content and mobile apps. — [ADA.gov small entity compliance guide](https://www.ada.gov/resources/small-entity-compliance-guide/)
- Interim Final Rule published **2026-04-20**, effective immediately, four days before the original deadline. Entities serving 50,000+ people moved from 2026-04-24 to **2027-04-26**. Entities under 50,000 and special districts moved from 2027-04-26 to **2028-04-26**. The standard is still WCAG 2.1 AA. Comments were due 2026-06-22. — [Duane Morris, Apr 2026](https://www.duanemorris.com/alerts/doj_extends_ada_title_ii_digital_accessibility_deadlines_one_year_0426.html); [Reed Smith](https://www.reedsmith.com/articles/doj-extends-digital-accessibility-compliance-dates-under-title-ii-of-the-ada/); [UPCEA, Apr 2026](https://upcea.edu/doj-extends-accessibility-deadline-to-april-2027-policy-matters-april-2026/)
- DOJ's stated reasons:
  - It "overestimated the capabilities (whether staffing or technology) of covered entities to comply."
  - Automated remediation tools were not reliable enough, "especially for complex educational and STEM content."
  - Large university systems lacked staff, expertise or budget.
  - Litigation exposure under Title II's private right of action.
  - Source: [Duane Morris](https://www.duanemorris.com/alerts/doj_extends_ada_title_ii_digital_accessibility_deadlines_one_year_0426.html). One summary says DOJ cited the "limits of generative artificial intelligence for remediation": [UPCEA / search summary of multiple law-firm alerts](https://upcea.edu/doj-extends-accessibility-deadline-to-april-2027-policy-matters-april-2026/).
- HHS Section 504 rule (covers recipients of HHS funding, such as hospitals and health systems): its first deadline was 2026-05-11. HHS then issued its own interim final rule moving it to **2027-05-11**. — [Deque, 2026](https://www.deque.com/blog/nfb-sues-doj-and-hhs-over-deadline-extensions-ada-title-ii-and-section-504/); earlier status in [Jackson Lewis](https://www.jacksonlewis.com/insights/doj-extends-public-entities-compliance-deadline-ada-related-website-accessibility-hhss-may-2026-deadline-still-looms)
- **NFB lawsuit:** filed **2026-05-21** in the US District Court for the District of Maryland against DOJ and HHS. It alleges the interim rules violated the APA's notice-and-comment requirements and were arbitrary and capricious. I found no ruling as of Oct 2026. — [Seyfarth / ADA Title III blog, Jun 2026](https://www.adatitleiii.com/2026/06/national-federation-of-the-blind-challenges-last-minute-deadline-extensions-for-website-and-mobile-app-accessibility/); [Deque](https://www.deque.com/blog/nfb-sues-doj-and-hhs-over-deadline-extensions-ada-title-ii-and-section-504/)
- Law firms say the extension does not suspend the underlying Title II effective-communication obligations, and private plaintiffs "can (and likely will) still sue during the extension period." — [Duane Morris](https://www.duanemorris.com/alerts/doj_extends_ada_title_ii_digital_accessibility_deadlines_one_year_0426.html); [Seyfarth ADA Title III blog, Apr 2026](https://www.adatitleiii.com/2026/04/doj-extends-ada-title-ii-website-accessibility-deadlines-for-governmental-entities-but-litigation-and-compliance-risks-remain/)

**The archive exception is narrow**

- Archived content is exempt only if all of these hold:
  - it was created before the compliance date;
  - it is kept only for reference, research or recordkeeping;
  - it has not been changed since it was archived;
  - it sits in a clearly identified archive area.
  - Content still used for instruction must be accessible. — [Ohio State accessibility, archived content exception](https://accessibility.osu.edu/title-ii/archived-content-exception)
- DOJ's own example: council minutes created after the compliance date are not exempt, even if posted in an "archive" section. — [ADA.gov small entity guide](https://www.ada.gov/resources/small-entity-compliance-guide/)

**How universities are coping (triage, not full remediation)**

- University of Washington: "we are unable to caption all UW videos, so we ask that you prioritize videos." Its advice is to remove videos that are no longer needed and to append "(ARCHIVE)" to the titles of historical ones. — [UW Accessible Technology](https://www.washington.edu/accesstech/videos/uw-videos)
- University of Michigan recommends a "Create, Fix, Remove" framework for existing content. — [Michigan Record](https://record.umich.edu/articles/new-ada-title-ii-regulations-top-things-to-know/)
- Wayne State: files labeled archival and posted before 2027-04-26 do not need to be made accessible unless someone requests it. — [Wayne State](https://accessibility.wayne.edu/policy-guidelines/ada-title-ii)
- A vendor blog suggests setting old, low-view content to "unlisted" while working through the backlog. This is a vendor suggestion, not legal guidance. — [search result summary of Transcribr blog](https://www.transcribr.io/blog/ada-title-ii-video-compliance-2026)
- Records-law conflict: several states require meeting recordings to stay publicly available for set periods, and destruction follows approved retention schedules. Unpublishing is therefore not the same as deleting. — [BoxCast blog (vendor)](https://www.boxcast.com/blog/how-to-comply-with-ada-title-ii-captioning-requirements)

**Cost of captioning and audio description**

- Rev public list prices:
  - $1.99 per video minute for English human captions;
  - $3.25/min for Spanish;
  - $0.25/min for AI captions;
  - +$1.25/min for rush turnaround.
  - Source: [Rev support: Pricing](https://support.rev.com/hc/en-us/articles/18893487380365-Pricing)
- 3Play Media, under a 2026 contract amendment listed by a reseller (VHEAP): $0.02/min for AI-only captions, $0.50/min for AI with light human review, $0.80/min for alignment of an existing transcript, and +$1.45/min for Spanish. — [VHEAP 3Play page](https://vheap.org/3play-media/)
- 3Play audio description on a Minnesota state contract (undated):
  - standard AD $8.50/min ($510/hr) at 5-day turnaround;
  - $12.50/min at 1-day turnaround;
  - extended AD +$5.00/min.
  - Source: [MN.gov cost data](https://mn.gov/admin/assets/Cost%20Data%203Play%20Media_tcm36-569448.pdf). Cornell's older rates (2020): $7.50 standard and $12.00 extended per minute. — [Cornell IT](https://it.cornell.edu/video-accessibility-captioning/pricing-3play-media-human-captioning-services)
- WCAG 2.1 AA includes Success Criterion 1.2.5, audio description for prerecorded video. This is what makes AD, not just captions, a Title II obligation. — [W3C Understanding SC 1.2.5](https://www.w3.org/WAI/WCAG21/Understanding/audio-description-prerecorded.html)
- Vendors are racing to ship AI audio description aimed at Title II. Verbit released AI AD in Jan 2026; ScreenPal also launched AI AD. Neither gave cost figures. — [Verbit press release](https://verbit.ai/article/verbit-releases-ai-audio-description-to-help-organizations-scale-accessibility-and-meet-ada-title-ii-requirements); [ScreenPal blog](https://screenpal.com/blog/new-ai-audio-descriptions)

**Lawsuits and deletion precedent [context]**

- NAD v. MIT settled in **Feb 2020**. MIT agreed to caption publicly available online content, including YouTube and SoundCloud. Content posted before 2019-01-01 must be captioned or removed only on request. Harvard reached a similar settlement months earlier (2019). Both suits were filed in 2015. — [PBS NewsHour](https://www.pbs.org/newshour/education/mit-to-caption-online-videos-after-discrimination-lawsuit); [DREDF case page](https://dredf.org/national-association-deaf-et-al-v-massachusetts-institute-technology/)
- **UC Berkeley (2017):** after a DOJ finding, Berkeley removed more than 20,000 public online videos instead of captioning them, citing cost. — [JD Supra, 2017](https://www.jdsupra.com/legalnews/uc-berkley-to-remove-more-than-20-000-44803/privacy.aspx); [Law Street Media](https://lawstreetmedia.com/tech/mit-to-caption-content-after-reaching-ada-settlement/)

**European Accessibility Act (in force 2025-06-28)**

- Taylor Wessing reads the EAA's AV duties as covering access to audiovisual media services, meaning devices plus the digital services that provide access. TV and on-demand services are the reference category. Subtitles, AD and sign language must be transmitted fully, synchronized, and user-controllable. Enforcement is national; in Germany it is split between the BFSG and the State Media Treaty. — [Taylor Wessing, 2025](https://www.taylorwessing.com/en/interface/2025/media-hot-topics-2025/access-to-audiovisual-media-services-under-the-european-accessibility-act)
- Captioning vendors claim the EAA requires captions on "any public-facing video". That is broader than the legal reading above. — [Kapwing](https://www.kapwing.com/resources/how-to-get-closed-captions-that-meet-european-accessibility-act-eaa-requirements/); [Acolad](https://www.acolad.com/en/services/translation/multimedia/eu-accessibility-act-video-content). This contradicts Taylor Wessing's narrower scope.

### Inferences

- Caption and AD cost now scales linearly with backlog minutes. A 10,000-hour lecture archive is 600,000 minutes. At Rev's $1.99/min that is about $1.2M for captions alone, and at $8.50/min about $5.1M for standard AD. This is my arithmetic from list prices; negotiated rates are lower. Numbers like this are why triage, archiving and deletion happen.
- DOJ explicitly blaming unreliable automated remediation is a market signal: "AI captioning plus AD that is good enough, with a human review workflow" is the unsolved problem. A self-hostable platform could win with:
  - built-in local ASR (for example Whisper-class models) at near-zero marginal cost;
  - review and correction UIs;
  - AI-drafted AD with human sign-off;
  - per-asset compliance status (captioned, reviewed, AD present, archive-exempt, date archived).
- "Archive area" mechanics (labeling, immutability, date-of-archive, request-to-remediate workflow) map directly onto the legal exception and are product features, not just policy.
- The deadline is uncertain: the NFB suit could shorten it. Institutions therefore have to plan for April 2027 at the latest, which keeps demand live through 2027–2028.

### Gaps

- I found **no documented 2025–2026 case** of a university, city or school district mass-deleting public video to avoid Title II. Searches turned up only guidance recommending removal or unlisting. This may be happening quietly; it needs local news searches.
- No current Verbit price list was found. No independent per-institution backlog sizes (hours of uncaptioned video) were found.
- I could not confirm the claim about the EAA's treatment of pre-2025 archived video against the directive text.
- I did not cover Section 508 federal enforcement news for 2023–2026.

## 2. Data sovereignty and residency; vendor landscape (Panopto, Kaltura, YuJa, Echo360, Vimeo, Microsoft Stream, Zoom)

### Takeaway

2025–2026 brought concrete government exits from US software: the ICC to openDesk, the Danish digital ministry to LibreOffice, and Schleswig-Holstein off Exchange. The triggers were sanctions risk and CLOUD Act exposure. US hyperscalers answered with "sovereign" regions, but those are still US-owned. Video is downstream of these office-suite moves; I found no flagship "government moves lecture or council video off US cloud" story yet.

On the vendor side:

- **Concentrated and sticky:** UK universities renew Panopto by "single supplier for technical reasons" direct awards.
- **Kaltura** is flat on revenue and pivoting to AI avatars.
- **Vimeo** was bought by Bending Spoons and gutted.
- **Microsoft Stream classic's** retirement forced migrations and threatened deletion of unmigrated video.

### Cited Findings

**Sovereignty moves (2025–2026)**

- **ICC (Oct–Nov 2025):** moving about 1,800 workstations from Microsoft 365 to openDesk, the open-source suite built by ZenDiS, a German public-sector body. The move is widely linked to reports that Prosecutor Karim Khan lost Microsoft email access after US sanctions in May 2025. Microsoft disputed that it had cut off the ICC. — [Computing, 2025](https://www.computing.co.uk/news/2025/open-source/international-criminal-court-drops-microsoft); [heise](https://heise.de/-10964189); [TechSpot](https://www.techspot.com/news/110095-international-criminal-court-replacing-microsoft-office-sovereign-eu.html)
- **Denmark (June 2025):** Minister Caroline Stage Olsen said about half of the Ministry of Digitalisation's staff would move to LibreOffice, aiming to drop Office by year end, with a fallback to Microsoft if it proved too complex. An early "Windows to Linux" claim was retracted. Copenhagen and Aarhus announced phase-outs; Copenhagen cited the risk of being cut off if US tensions escalated. — [Computing](https://www.computing.co.uk/news/2025/denmark-digital-ministry-drops-microsoft); [heise](https://heise.de/-10438942); [The Record](https://therecord.media/denmark-digital-agency-microsoft-digital-independence); [OMG Ubuntu (retraction)](https://www.omgubuntu.co.uk/2025/06/denmark-government-replaces-microsoft-with-linux-libreoffice)
- **Schleswig-Holstein:** the state finished moving email off Exchange and Outlook to Open-Xchange and Thunderbird, covering more than 40,000 mailboxes and over 100 million emails and calendar entries. Office removal and Nextcloud replacing SharePoint come next. — [heise, 2025](https://heise.de/-10733737). The 2021 plan targeted dropping Windows, Office, **Zoom** and other proprietary tools (Jitsi named) by end of 2026. — [FOSS Force, 2021 [context]](https://fossforce.com/2021/11/a-german-state-is-saying-goodbye-windows-hello-linux/). A 2026 overview cites the US CLOUD Act and licensing costs as drivers. — [The Drop Times, 2026](https://www.thedroptimes.com/70889/schleswig-holstein-open-source-migration)
- **CLOUD Act admission:** in June 2025 French Senate testimony, Microsoft France's legal lead reportedly said the company cannot guarantee that EU-stored data is safe from US authorities' access. — [PPC Land](https://ppc.land/aws-launches-european-sovereign-cloud-to-address-data-sovereignty-concerns/). One analysis attributes a similar admission to AWS; this is unverified. — [SoftwareSeni](https://www.softwareseni.com/is-the-aws-european-sovereign-cloud-actually-sovereign-a-technical-and-legal-analysis)
- **AWS European Sovereign Cloud:** launched Jan 2026 with its first region in Brandenburg and a planned €7.8B investment by 2040. It remains wholly owned by Amazon.com Inc., which is the core of the sovereignty criticism. — [TechInformed](https://techinformed.com/aws-launches-eu-only-cloud-as-data-sovereignty-requirements-and-enforcement-activity-expand/); [The Register, May 2026](https://www.theregister.com/paas-and-iaas/2026/05/21/aws-parades-orgs-that-took-up-its-offer-for-euro-sovereign-cloud/5244197)

**Video-specific sovereignty and public-sector cost (police bodycam)**

- Axon's own estimate of evidence storage was $20–80 per officer per month. — [Wasabi blog (vendor), citing Axon](https://wasabi.com/?p=77609)
- Spokane pays about $321k/yr on a five-year Axon contract (about $1.5M). — [KREM](https://krem.com/article/news/investigations/spokane-police-spent-about-320k-on-body-camera-storage-per-year/293-1a9d05ef-42f1-4c11-805a-1219ad9456e2)
- Duluth paid $5k for cameras but faced $78k in storage fees over two years. — [GovTech](https://govtech.com/public-safety/Storage-Costs-Cloud-Police-Cam-Issue.html)
- A village in Illinois found Axon cloud costs hard to predict, and said leaving would require extracting all stored data, which would be "time-consuming and costly". — [Antioch, IL report, 2020 [context]](https://www.antioch.il.gov/download/briefing_room/2020/102820/02-Police-Worn-Body-Cameras.pdf)

**Vendors and market structure**

- **Kaltura:**
  - FY2025 revenue $180.9M, up 1% YoY; adjusted EBITDA $18.6M (reported 2026-03-16).
  - Acquired eSelf.ai (AI avatars) in Q4 2025 and agreed to acquire PathFactory.
  - Its 10-K says more than 40% of US R1 universities are customers.
  - Sources: [Kaltura FY2025 results via Barchart](https://www.barchart.com/story/news/779055/kaltura-announces-fourth-quarter-and-full-year-2025-financial-results); [Kaltura 10-K FY2025](https://www.sec.gov/Archives/edgar/data/1432133/000162828026018182/kltr-20251231.htm)
- **Panopto lock-in shows up in procurement records:**
  - UWE Bristol: a 3-year cloud license of about £352,800 ex VAT, direct-awarded as "single supplier for technical reasons" (Sept 2025).
  - Swansea: a 1-year renewal at £84,480 (Jul 2025).
  - Cardiff Met: about £177k ex VAT, also direct award.
  - Ca' Foscari Venice: €87,100 for Panopto Core, 15,000 FTE, 12 months from July 2026.
  - Birmingham (2024): extended because replacing Panopto "would adversely impact our immediate strategic goals".
  - Sources: [UK Find a Tender 068940-2025](https://www.find-tender.service.gov.uk/Notice/068940-2025); [Find a Tender 021771-2024](https://www.find-tender.service.gov.uk/Notice/021771-2024); [Ca' Foscari award](https://apps.unive.it/trasparenza/web/attach/bandi/BC2AF27378/2026-UNVE000-0175584/df92650718fca3de1ae8413cde13f88d) (per search-result summaries; individual figures not all re-verified on fetch)
- **Platform churn is common and costly:**
  - Dundee retired Panopto and Kaltura for YuJa [2019 context].
  - Oulu UAS (Finland) moved from YuJa to Panopto in 2025 and ran both in parallel during the switch.
  - Sources: [Dundee CTIL](https://ctil.dundee.ac.uk/?p=28845); [OAMK](https://oamk.fi/en/the-media-management-system-changes-panopto-replaces-yuja)
- **Microsoft Stream (Classic) retirement (2023–2024):**
  - Schools warned that unmigrated videos would be deleted. U Toronto's date was 2023-08-29; U Kentucky said Microsoft would delete videos by 2024-04-15.
  - Some, like UW-Milwaukee, ran bulk migrations to OneDrive and SharePoint.
  - Brock pointed users to YuJa instead.
  - Sources: [U Kentucky](https://its.uky.edu/events/retirement-microsoft-stream-classic); [U Toronto Engineering](https://edtech.engineering.utoronto.ca/?p=24753); [UWM KB](https://kb.uwm.edu/107327); [Brock](https://brocku.ca/brock-news/2024/01/brock-its-urges-users-to-save-stream-classic-files/)
- **Vimeo:**
  - Bending Spoons bought it for about $1.38B all-cash, closing in late 2025.
  - About 10% of staff were cut in Sept 2025 ahead of the sale. A later round, reportedly around Jan 2026, hit most of the company, including the video team.
  - There is no official pricing change yet. Commentators expect Bending Spoons' usual playbook of price rises and stagnation (speculation).
  - Sources: [heise](https://heise.de/-11152120); [RedShark News](https://www.redsharknews.com/vimeo-decline-bending-spoons-layoffs); [TechCrunch, Oct 2025](https://techcrunch.com/2025/10/31/what-is-bending-spoons-everything-to-know-about-aols-acquirer/). Sources conflict on the dates.

### Inferences

- Sovereignty pressure in 2025–2026 is real but has hit office, email and collaboration first. Video (lecture capture, council streams, bodycam evidence, telehealth recordings) is a logical next wave with no obvious open-source "openDesk for video". openDesk bundles Jitsi and others for conferencing, not VOD or archive. This is speculation, but it points at a gap.
- Government buyers in the EU increasingly want software they can run on national or sovereign infrastructure (STACKIT, OVH, Scaleway, IONOS). A Mux-shaped, S3-compatible, self-hostable stack fits that buying pattern better than US SaaS. This is inferred from the ICC, Danish and Schleswig-Holstein rationale.
- Direct-award renewals justified by "technical reasons" show switching costs are the moat: LMS integrations, embedded links, caption and asset migration. An open-source platform wins only if it ships **importers** (Kaltura, Panopto, YuJa, Vimeo, Stream) and **stable embed and redirect URLs**.
- Vendor instability (Vimeo after Bending Spoons, Stream classic's forced migration) is a recurring trauma. "You own the stack and the data, and nothing can be retired out from under you" is a credible pitch, backed by evidence.

### Gaps

- I found no 2025–2026 example of a European university or government specifically moving lecture capture or council video off a US vendor for sovereignty reasons. This needs German- and French-language searches (for example "Vorlesungsaufzeichnung Datenschutz Panopto").
- No public Panopto or YuJa ownership or pricing news for 2025–2026 was found. Echo360's current ownership was not verified.
- Courts, parliaments and telehealth video sovereignty were not researched in depth. Bodycam data is mostly 2018–2022 cost data, with no 2025 residency material.

## 3. Archiving and preservation (broadcasters, libraries, archives, the Internet Archive, link rot, retention)

### Takeaway

The magnetic-media "Deadline 2025" has passed with large undigitized backlogs; Australian national institutions estimated only about 30% of tape could be saved at then-current funding. The Internet Archive, the de facto public-interest backstop, was breached and knocked offline in Oct 2024 and spent 2023–2025 in existential copyright litigation. Link rot is heavy: 38% of 2013 webpages are gone, and 21% of government pages have broken links. Institutions need preservation-grade, self-owned video archives, and today mostly lack them.

### Cited Findings

- **Deadline 2025:** Australia's NFSA named three risks:
  - obsolete playback machines and the end of spare parts;
  - retiring technicians;
  - tape deterioration.
  - At current investment, only about 30% of magnetic tape could be saved in time.
  - Source: [NFSA Deadline 2025](https://www.nfsa.gov.au/preservation/deadline-2025)
- The National Archives of Australia reported more than 220,000 hours of tape needing digitisation in 2020. In 2023 it said 190,000 AV items remained at risk after about 75,000 were digitised. "Every hour of tape takes at least an hour to digitise." — [NAA media release](https://naa.gov.au/about-us/media-and-publications/media-releases/priceless-av-records-fade-national-memory-within-seven-years); [Region Media 2020 [context]](https://region.com.au/thousands-of-hours-of-archives-could-be-lost-by-2025-naa/392926); [PS News, Sept 2023](https://psnews.com.au/magnetic-records-attract-time-warning/11267/)
- A FIAT/IFTA World Conference 2025 session was titled "Last chance to play: time is running out for legacy video digitization". This shows broadcaster archives still treat it as live. — [FIAT/IFTA 2025 schedule](https://fiatiftaworldconference2025.sched.com/event/25l45/last-chance-to-play-time-is-running-out-for-legacy-video-digitization)
- **Internet Archive breach (Oct 2024):** about 31M accounts (emails and bcrypt hashes) were exposed, the site was defaced via a JS library, and DDoS attacks followed. The site and Wayback Machine went offline and came back read-only. — [Infosecurity Magazine](https://www.infosecurity-magazine.com/news/internet-archive-breach-31m/); [SecurityWeek](https://www.securityweek.com/31-million-users-affected-by-internet-archive-hack/); [Dark Reading](https://www.darkreading.com/cyberattacks-data-breaches/internet-archive-slowly-revives-ddos-barrage)
- **Internet Archive litigation:**
  - The Great 78 suit from UMG, Sony and other labels settled in Sept 2025 on confidential terms; claimed damages were reported at about $621M–$693M.
  - In Hachette, the 2nd Circuit affirmed against IA in Sept 2024. This date comes from a secondary dossier, so verify it.
  - Sources: [Digital Music News, Sept 2025](https://www.digitalmusicnews.com/2025/09/16/great-78-project-lawsuit-settlement/); [Giga Law](https://giga.law/daily-news/2025/9/15/music-publishers-internet-archive-settle-lawsuit-over-old-recordings); [The Register 2023](https://www.theregister.com/2023/08/14/internet_archive_sued_by_music_labels/)
- **Link rot (Pew, May 2024):**
  - 38% of webpages that existed in 2013 are no longer available;
  - 21% of government webpages contain at least one broken link, with city government pages especially affected;
  - 54% of Wikipedia pages have at least one dead reference link.
  - Source: [Pew Research Center](https://www.pewresearch.org/data-labs/2024/05/17/when-online-content-disappears/)
- **Government meeting video retention:** several US states require meeting recordings to remain public for set periods, and destruction follows retention schedules. This creates tension with accessibility-driven takedowns. — [BoxCast (vendor)](https://www.boxcast.com/blog/how-to-comply-with-ada-title-ii-captioning-requirements)

### Inferences

- Public-interest video depends on single points of failure: the Internet Archive, YouTube, and vendors that can retire products (Stream classic) or get acquired (Vimeo). An institution-owned archive tier is a clear need:
  - fixity checks;
  - preservation masters next to access renditions;
  - durable, citable URLs;
  - retention schedules;
  - export to open formats.
- Accessibility law (remediate or remove), records law (retain) and storage cost (delete) pull in opposite directions. A product that encodes **retention policy plus archive-exception status plus caption status** per asset sits right at that conflict.

### Gaps

- No 2025–2026 cost-per-TB figures for preservation storage at broadcasters or libraries, and no post-2025 outcome data on Deadline 2025.
- No specific state-by-state meeting-video retention statutes were gathered; only a vendor summary.
- No data on YouTube-specific disappearance of public-interest video.

## 4. Search and reuse inside video; "dark" meeting-recording libraries

### Takeaway

Most institutional video is never watched again. Microsoft cut Teams recording defaults to auto-expire because fewer than 1% are watched after 120 days. William & Mary found 60% of its Panopto library was never-viewed Zoom recordings over four years old, and will delete them from 2026-12-01. Institutions are responding with deletion policies rather than making the content findable. Transcript-level search, clipping and summarization over these libraries are the obvious unmet need, but I found little hard survey data.

### Cited Findings

- Microsoft introduced auto-expiration for Teams meeting recordings in OneDrive and SharePoint (default 60 days, 30 for A1 licenses). It reasoned that most recordings are not watched after 60 days. The default was later changed to 120 days, citing data that fewer than 1% of recordings are watched after 120 days. — [M365 Admin (handsontek)](https://m365admin.handsontek.net/teams-meeting-recordings-auto-expiration-in-onedrive-and-sharepoint/); [Office365ITPros](https://office365itpros.com/tag/auto-expiration); [Petri](https://petri.com/?p=673367). These are 2021–2022 [context]; I did not confirm whether 120 days is still the default in 2026.
- **William & Mary (Aug 2026):** "60% of videos stored in Panopto are Zoom meeting recordings that have never been viewed and are more than four years old." Zoom-integration recordings archived and unwatched for 24 months will be deleted starting **2026-12-01**. Other content archives after 13 months of inactivity. — [W&M IT announcement](https://www.wm.edu/offices/it/announcements/zoom-to-panopto-meeting-recording-retention-policy.php)
- Many Zoom community threads report recordings that failed to save or convert, or went missing. These are reliability complaints in the meeting-recording pipeline. — [Zoom Community example](https://community.zoom.com/meetings-2/missing-recordings-49309)

### Inferences

- Storage cost plus zero discoverability drives "delete by default". A platform that keeps recordings cheaply in tiered storage, with a transcript, embeddings and chapters, could turn deletion into search and reuse. This depends on transcripts being cheap, which local ASR makes possible. VidcastX's Postgres plus pgvector stack fits this.
- Meeting recordings also carry PII and confidential content, so self-hosting has a privacy argument over sending them to third-party AI summarizers. This is speculation and not sourced here.

### Gaps

- I found no rigorous 2024–2026 enterprise survey on meeting-recording volume, the share never viewed, or knowledge loss. Vendor "dark data" reports were not located.
- No data on semantic search adoption inside Panopto, Kaltura or Stream (for example Kaltura or Panopto AI search features), or on willingness to pay.

## 5. Open-source players: Opencast, PeerTube (apps.education.fr), MediaCMS, Kaltura CE

### Takeaway

Opencast is the established open-source lecture-capture stack. It is Apereo-hosted, centered on German-speaking universities (ETH Zurich, Münster, TU Graz) and still active, with its 2025 summit in Graz and the Tobira portal roadmap. PeerTube has real public-sector traction in France, where the education ministry runs federated instances, and EU funding to make it institution-ready. Neither is a Mux-shaped, API-first infrastructure layer. Kaltura CE has no sign of active life.

### Cited Findings

- **Opencast:**
  - Started at UC Berkeley in 2007 (as Matterhorn), renamed Opencast in 2015, joined Apereo in 2016.
  - It is "free open-source software for automated video capture, processing, managing, and distribution, mainly for academic institutions".
  - Sources: [Wikipedia](<https://en.wikipedia.org/wiki/Opencast_(software)>); [Apereo Opencast page](https://www.apereo.org/programs/software/opencast)
- Apereo pitches Opencast as "a cost-effective alternative to proprietary solutions that come with ever-increasing licensing costs." — [Apereo](https://www.apereo.org/programs/software/opencast)
- Board chair Olaf Schulte (ETH Zurich) says the community has become "more European" with a focus in German-speaking countries. — [Apereo interview](https://www.apereo.org/content/apereo-foundation-fast-interview-olaf-schulte-chair-opencast)
- The 2025 International Opencast Summit was held at TU Graz, Feb 26–28, 2025, with a Tobira roadmap session. — [Apereo news](https://www.apereo.org/news/2024/2025-international-opencast-summit-graz-university-technology)
- Wikipedia lists Opencast 20.2 (July 2026) as the stable release; this is unverified. — [Wikipedia](<https://en.wikipedia.org/wiki/Opencast_(software)>)
- A University of Münster committer founded a company offering hosted Opencast. This suggests institutions want Opencast without running it. — [Opencast.org author page](https://opencast.org/author/oaseth/page/3) (per search summary)
- **PeerTube in French education:**
  - The ministry runs federated, thematic PeerTube instances through apps.education.fr ("Tubes" portal).
  - Each instance gives 20 GB per account.
  - Viewing needs no login; uploading requires a professional account.
  - It launched as a beta during COVID.
  - Sources: [education.gouv.fr](https://www.education.gouv.fr/continuite-pedagogique-faciliter-le-travail-distance-avec-appseducationfr-457389); [Académie de la Réunion](https://portail.ac-reunion.fr/ladoclela/books/ent-metice/page/apps-education/export/pdf)
- Scaleway partnered with the ministry to build PeerTube instances: a "sovereign provider", controlled by the ministry, one platform per each of 30 académies. Article date unverified. — [Next.ink](https://next.ink/brief-article/scaleway-sest-associe-au-ministere-de-leducation-pour-batir-des-instances-peertube/)
- PeerTube v7 shipped at the end of 2024 with an official mobile app. Framasoft's 2024 budget was 94% donation-funded. — [Framasoft AMA repost (Lemmy), May 2025](https://lemmy.spv.sh/post/8543/15314)
- **"PeerTube for Institutions"** (NLnet NGI0 Commons Fund, started April 2025, co-funded by the Swiss SERI) aims to "make PeerTube easier to manage and moderate at scale". It covers channel ownership transfer and shared admin, moderator and admin tooling, instance customization, a setup wizard, and tablet/TV/offline apps. That is an implicit list of institutional pain points. — [NLnet project page](https://nlnet.nl/project/PeerTube-for-Institutions/)
- **Kaltura CE:** historically a self-hosted AGPLv3 edition. I found no current release activity or end-of-life notice. — [Tech Monitor (launch-era)](https://www.techmonitor.ai/?p=28549); [OSDN listing](https://es.osdn.net/projects/freshmeat_kaltura-community-edition-ce-o)

### Inferences

- The open-source landscape splits into a lecture-capture suite (Opencast: capture agents, LMS workflows, heavy Java stack) and a federated YouTube alternative (PeerTube: community video, donation-funded and small-team). Neither is a developer-first video API like Mux, with upload, transcode, playback, captions, search, webhooks and SDKs, that institutions and their integrators can build on. That gap is where VidcastX could sit, potentially as a backend Opencast or PeerTube-style front ends could use. This is speculation.
- The NLnet grant list (multi-admin, ownership transfer, moderation at scale) shows what institutions miss in PeerTube: multi-tenant governance and org-level RBAC. VidcastX's Owner/Admin/Member org model already points this way.
- Hosted Opencast companies existing at all suggests institutions want "open-source with an exit, run by someone else". That supports an open-core or managed-hosting business on top of an MIT core.

### Gaps

- No count of Opencast institutions, and no Opencast user complaints (complexity, Java/Karaf ops burden, UI). This needs the Opencast mailing lists or a community survey.
- **MediaCMS** was not researched; no data on adoption or complaints.
- No PeerTube usage statistics for apps.education.fr (users, videos, hours) were found. The DNE or projet.apps.education.fr would be the sources.
- No Hacker News or Reddit (r/sysadmin, r/highereducation, r/accessibility) threads were successfully surfaced. Searches returned institutional pages instead, so practitioner sentiment on Kaltura, Panopto and YuJa pricing and support is undocumented here.
- Healthcare and telehealth video (HIPAA, retention, residency) and nonprofit-specific video pain were not covered with sources.
