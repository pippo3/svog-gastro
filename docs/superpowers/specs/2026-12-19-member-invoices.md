# Personal monthly invoices — approved design

Approved by Christian on 2026-12-19; execution, commit, push and Raspberry deployment explicitly authorized. Follow the conversation over historical prototype-only requirements. Do not modify the existing uncommitted AGENTS.md or BUILD.md. REQUIREMENTS.md and DEPLOYMENT.md referenced there do not exist; ARCHITECTURE.md, DESIGN.md, docs/API-CONTRACT.md and operations docs are available.

## Business contract

- Cash payment OR request an invoice for subsequent transfer. Creation/admin/download exclusively local cashier/board. Manual email outside system. Keep cash/bank receipt reporting by actual payment date, never count issuance as money or additional sales.
- Choose person and service month YYYY-MM. Include unpaid, uninvoiced consumption up to Berlin month end (all earlier months included). Never include consumption after that cutoff. Deduct all effective payments received up to issue time, including payments after the selected month.
- Previously issued but unpaid invoices up to service cutoff appear only informational with original number and current residual. They do not increase the new invoice's amount. Already paid sums never charged again. Every position must be traceable to booked historical prices and original service date/month; prevent double invoicing and overpayment.
- Number G + issue year/month + monthly four-digit counter (G2026120001), assigned atomically only on final issuance, never reused. Service month independent of issue month. Preview has no final number. Reject future service months. Default due date14days afterissue (operator proposal accepted as execution default).
- Immutable issued snapshot and ORIGINAL PDF bytes retained; download always same bytes. Status/open remainder separate from immutable original. Storno with reason preserves original/number; corrections never silently rewrite issued amounts. Protect issued lines from consumption correction until affected invoice is cancelled, if needed to avoid invalidating documents. No unrequested refund system.
- New bank payment flow selects an invoice and records receipt only after real payment. Support partial payments and explicit invoice-reference allocation; historical unlinked bank payments still settle balances. Unreferenced cash/legacy payments use oldest debt first. Payment and correction rules must be coherent with personal month balance and old issued invoices.
- Billing address required before issue, admin only. Updated private member file has first,last,number,street,postalCode,city,email; no DOB/fees needed. Public bootstrap must never expose billing details. Store issuer outsideGit; startup/baseline other features must work when invoicing not yetconfigured.
- Issuer supplied by user and sample PDF is authoritative content/layout. Exact tax text: Gemäß §19 UStG wird keine Umsatzsteuer berechnet. PDF A4 white, minimal black typography, sender line + recipient address upperleft, invoice metadata upperright, item table, amount/due date/reference, three-column footer address/contact/bank. Repeated headers/footer and multi-page tables must not overlap. No generic Demo branding in production. Test instance PDFs clearly marked TEST.
- PDF bytes stored in SQLite BLOB with immutable snapshot so existing coherent backup includes archive. 28day backup retention must not delete live invoice records. CLI restore validates new known migration version; old-release rollback remains coherent.

## Test environment decision

Deploy real version on production port8080 preserving ALL existing transactions. Separate TEST instance port8081 copies master data/admin password hashes only, with distinct DB, keys, cookie names and a visible test banner. Seed three completed months (September–November2026) with synthetic ledger movements and useful unpaid/partial/paid cases. Do not put private master data, addresses, passwords, PDFs or generated SQLite into Git. Later test reset must preserve master data and be scoped to test DB; do not clear anything now. No demo transactions in production.

## Parallel boundaries

Backend owns apps/api (including CLI,migrations,test), packages/shared (including invoice types/allocation) and API contract. Web owns apps/web only (may add invoice component/styles/tests), coordinating API shapes with backend. Operations owns deploy + docs/operations only, maintaining current live USB scripts/fstab/28dayretention. Root owns plan/spec, integration tests, private address/issuer import, test-instance setup, build/commit/push/deploy coordination and final review.

## Proposed API handoff (backend may refine but must immediately notify web/root)

GET /api/v1/admin/invoices?personId=... => {invoices:[summary]}; GET /admin/invoices/preview?personId&month => preview snapshot; POST /admin/invoices {personId,month,previewToken?} with CSRF+Idempotency-Key => {invoice:detail}; GET /admin/invoices/:id => detail; GET /admin/invoices/:id/pdf => application/pdf archived bytes; POST /admin/invoices/:id/cancel {reason}; GET/PATCH /admin/people/:id/billing => {profile:{street,postalCode,city,country?,email?}}. Payment optional invoiceId, persisted allocation. Backend exports exact types from @svog/shared. API createApplication supports optional testEnvironment flag and cookiePrefix to isolate same-host8081 cookies; root main.ts integration after backend ownership release.
