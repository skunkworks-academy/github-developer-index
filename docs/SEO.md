# Search operations
Build: node scripts/build-seo.mjs. Generated pages and sitemap are deployment artifacts, not committed snapshots. Only populated live countries are included. The generator preserves published ranks and labels the sample limitation.
Google Search Console and Bing Webmaster Tools: verify ownership, submit https://github.skunkworksacademy.com/sitemap.xml, inspect homepage and country URLs. IndexNow: configure repository variable INDEXNOW_KEY, publish the matching key file via Pages, and run the notification step only after successful deployment. Acceptance does not guarantee indexing.
Search reporting: export Google Search Console and Bing Webmaster Tools performance reports monthly, separately by engine, page and query. Record clicks, impressions, CTR (clicks/impressions), average position, indexed pages, date range and source. Missing data must remain unavailable, not zero. No authenticated analytics or verification credentials are configured by this change. Lighthouse CI reports lab measurements, not field Core Web Vitals. Review artifacts before release.

## Release hardening
Run node scripts/validate-seo.mjs after the generator; every populated country must have a matching canonical URL, JSON-LD distribution, sitemap entry and local brand resources. The homepage omits lastmod rather than asserting a dataset refresh date represents every homepage change.

## Private search reporting
Run the following in a private execution environment (not a public GitHub Actions artifact):

    node scripts/search-report.mjs 2026-10-01 2026-10-31 /private/search-october.json

Set GSC_ACCESS_TOKEN to a short-lived OAuth access token with webmasters.readonly scope and verified property access. Use a secret manager, never commit credentials. Set BING_REPORT_FILE to a private normalized JSON export with site, source (Bing Webmaster Tools), startDate, endDate and daily array of date, clicks, impressions, optional position. The Bing adapter intentionally uses an export until current authenticated API access and its response contract can be verified. Missing sources return not-configured, not zero. Google property totals and page rows are separate; Google API may omit page rows. Do not compare unlike search scopes as identical. The script writes private files exclusively and refuses public/ output. Keep reports outside the repository; never upload confidential search queries or metrics to public CI artifacts.

Official references: https://developers.google.com/webmaster-tools/v1/searchanalytics/query and https://learn.microsoft.com/en-us/bingwebmaster/.

IndexNow remains opt-in using INDEXNOW_KEY repository variable. Ownership keys are public proof files, not API secrets. Verify the deployed key file and live URLs before enabling. No automatic search console ownership changes or sitemap submissions are made.
