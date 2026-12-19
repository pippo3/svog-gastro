# Personal monthly invoices Implementation Plan

> **For agentic workers:** Use executing-plans with bounded parallel backend/web/operations ownership and a final fresh-context branch review. User explicitly authorized commits, push and deployment; no additional approval gate.

**Goal:** Issue immutable personal monthly invoice PDFs, settle them by real payments, and deploy an isolated three-month test environment alongside production.
**Architecture:** Angular admin UI; Express/SQLite transactional invoice/line/payment allocation; stored PDF BLOB; existing native systemd and coherent backup.
**Tech Stack:** Existing Angular21/PrimeNG, Node24.24, Express, better-sqlite3/Drizzle, local PDF resources.
**Spec:** docs/superpowers/specs/2026-12-19-member-invoices.md

## Tasks
- [x] Backend: test unpaid/cutoff/legacy/invoiced allocation cases RED then implement invoice domain/types, migration, address storage and authenticated API. PDF original stable, numbering concurrent/idempotent, no double-debt/revenue. Update restore schema validation and regression tests.
- [x] Web: admin invoices page, billing address, preview vs finalissue, archive download, cancellation/status/partialpayment integration; no public access. Tabletportrait/landscape verification. Exact PDF layout produced with backend.
- [x] Operations: preserve/track current USB mount, archive and 28dayrotation customizations; ensure new SQLite archive backed up/restored; safely support test-instance scripts and no production-data reset.
- [x] Root: private source normalization, issuer/profile import, test-instance flag + cookies, three-month simulator outside production. Preserve user modified AGENTS/BUILD. No private data in Git.
- [x] Verify: full build/unit/API/ops/browser, PDF render and contents, invoice monthend vs later payment, oldinvoice informational, retries/numbering, server access, corrections/cancel/partial, backups/restoration. Fresh independent review then fixes.
- [x] Publish: thematic Conventional Commits; push origin feature/member-invoices, noforce. Native ARM64 preflight/backup/update exactcommit, preserve USB/scripts. Private profile import and test DB/setup, production+test login/PDF/backup checks. Hand off production and test URLs.

## Ledger
- Baseline4955b89; original workingtree contains usermodifiedAGENTS and untrackedBUILD; neither will be staged. Feature branch feature/member-invoices created. Relevant missing REQUIREMENTS/DEPLOYMENT resolved through existing docs and explicit user design, no extra gate.
- Ruling: separate test instance instead of fake transactions in production, because later cleanup must never delete genuine business records. Needs distinct cookies on samehostname.
- Ruling: snapshots and PDF stored inSQLite, simplifying backups and preventing lost filesystem document/db pairs.

- Verification: full build successful; 104 unit/API/operations tests passed (33 shared, 38 API, 4 web, 5 sync, 24 operations). All 10 browser workflows passed, including offline use and tablet/phone widths. One interrupted browser run was repeated after a large host clock/suspension jump. Production dependency audit: zero findings. Documentation check: zero errors.
- PDF inspection: synthetic one-page A4 (595.28 x 841.89pt) and 65-line/five-page examples rendered with Poppler; address/header, totals, exact tax sentence, bank/footer and previous-invoice information verified visually and via extracted text. Private issuer and spreadsheet-derived profiles remain ignored runtime files.
- Independent bounded review found no concrete financial/security/data-loss issue; root additionally checked provisioning safeguards and added stale-preview regression.

- Deployment verified on native Raspberry ARM64: versioned releases activated using update.sh, consistent pre-update rollback bundles retained, issuer configured privately, 25 billing profiles matched to 28 existing members. Three existing members still need complete addresses; nine other valid spreadsheet rows did not match existing member numbers and were not silently added as masters.
- Production remains 28 people / 11 articles / 0 bookings / 0 payments / 0 invoices. Separate test instance on8081 contains September-November2026 scenarios; live issuance and bank partial receipt tested there only. Production/test session cookies reject each other. Actual TEST PDF verified unchanged after receipt.
- Live readiness race and missing bootstrap test flag were reproduced and corrected with regressions; additional targeted API/operations tests passed (total106). GitHub x64 and ARM64 checks passed for feature and integration corrections.
- Backup verification: local bundle and independent USB tar.gz SHA256 checks passed; SQLite integrity ok, all3migrations, issuer JSON/config/key present. Local and USB hourly timers active; retention28days. SD is the current system medium, not a second independent backup device.
- User-owned AGENTS.md and BUILD.md were preserved and excluded from commits.
