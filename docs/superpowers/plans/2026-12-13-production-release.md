# Raspberry production release Implementation Plan

> **For agentic workers:** Implement the independently owned server and operations tasks in parallel; root integrates the shared contracts and browser. Review the full branch after tests.

**Goal:** Replace the browser-only prototype with a deployable, tested club application and push the verified release to the authorized GitHub repository.

**Architecture:** Angular in apps/web, Express/SQLite/Drizzle in apps/api, shared pure accounting in packages/shared. Raspberry is authoritative; browser grants no financial or administrative privileges. Native systemd deployment and UUID-verified SD backup.

**Tech Stack:** Angular 21, PrimeNG Community 21, TypeScript, Express 5, better-sqlite3, Drizzle, Node 24, SQLite.

**Spec:** ARCHITECTURE.md, DESIGN.md, docs/API-CONTRACT.md and accepted conversation requirements.

## Global Constraints

- HTTP on trusted local LAN is explicitly approved. No TLS requirement for local operation; outgoing sync is HTTPS.
- No default production users, passwords, fictional transactions or browser financial persistence.
- Whole integer cents; historical prices; FIFO allocation; cash and bank separate in receipt.
- PDF A4, white print background, stamp area 62.5 × 20 mm on first page.
- Public guests/consumption allowed; member administration cashier/board only; personal accounts require server PIN.
- Existing NVMe critical SMART warning blocks operational production signoff, not code development/push. No remote deployment in this task.

## Review Focus

- Duplicate requests after lost responses, including across restart, never duplicate money/consumption.
- Public/member requests cannot retrieve another person's balance or access admin routes.
- Europe/Berlin boundaries include DST, year transitions and retrospective bank receipts.
- Missing/wrong SD mount never redirects backups silently to the root filesystem.
- Invalid restore/update cannot silently combine old code with a new schema.

## Task 1: Shared contracts and repository structure (root)

Create apps/web from accepted sources and packages/shared (domain, date-range, receipt, PIN format only). Create root workspaces, locks, scripts and this API contract. Port meaningful accounting tests, remove runtime seed and credential model. Test month boundaries and immutable prices before integration. Keep obsolete prototype only in Git history/reference docs; remove production demo paths.

## Task 2: Authoritative server (backend owner)

Create apps/api/src/{db,auth,services,routes}, versioned migrations and tests. Implement docs/API-CONTRACT.md exactly. Test anonymous denial, session/PIN separation, restart persistence, idempotency conflict, transactions, cash/bank receipt, correction, overpayment, limits and hostile inputs. Run API test suite and type build. No secrets in audit/logs.

## Task 3: Native operations and optional report synchronization (operations owner)

Create deploy/systemd, deploy/scripts, config.example.env and operations docs. Implement local/SD backups with matching mount UUID, integrity/foreign-key validation, encryption for exported external backups, retention and restore/update safety. Add optional outgoing authenticated HTTPS snapshot publisher / separately protected read-only receiver with explicit disabled default. Test meaningful script failure cases and synchronization without a live endpoint. Do not execute against Pi or format anything.

## Task 4: Connect accepted UI to server (root)

Replace MockService with API-backed AppStore, remove all browser financial storage/default credentials. Refactor each action to await committed response. PIN access server-side, lock on leave/idle/logout, fail closed. Keep cart/request ID for safe retries; display offline/errors and stale price conflicts. Keep design, date comparisons, receipts, print stamp. Add admin account setup/password workflow and payment reversal. Test anonymous kiosk/member/cashier/board flows in browser over ordinary HTTP.

## Task 5: Verification and publishing (root + fresh reviewer)

Build workspaces; run shared, API, browser and release-script tests; validate real PDF. Add Linux ARM64 CI because Windows cannot prove native Pi module compatibility. Review full branch for authorization and money invariants; fix material issues. Integrate existing GitHub initial commit without force push; commit code and push verified history. Report actual checks and outstanding hardware/cloud endpoint setup candidly.

## Decisions and execution ledger

- User explicitly authorized complete implementation, cleanup, commits and GitHub push; no extra approval gate is added.
- Existing Design.md prototype-only scope is superseded by current production request; visual rules retained.
- Work branch production/raspberry-release. Native Windows directory lock required copying sources and removing only verified obsolete source paths; local old node_modules is ignored.
- Backend and deployment have separate file ownership and consume the written contract; integration remains root-owned.

- 13.12.2026: Tasks 1–5 implementiert. Vollbuild erfolgreich; 73 Fach-/Integrations-/Betriebstests und 6 HTTP-Browserabnahmen bestanden. Tatsächlicher PDF-Download A4 und Stempel 62,5 × 20 mm auf Seite 1 geprüft.
- Abschließende unabhängige Prüfung: PIN-Abbruch, verspätete Mutationsantworten, Reload nach fehlgeschlagenem Logout und veraltete Restore-Sequenzen korrigiert und nachgeprüft.
- Produktions-Audit ohne bekannte Befunde; hoher tar-Befund ausschließlich im Werkzeugbaum dokumentiert. Linux x64/ARM64 CI ergänzt; Hardwareabnahme und separate Online-Gegenstelle bleiben Betreiberaufgaben.
- Ursprüngliche GitHub-Historie ohne Force-Push integriert; geprüfter Abschlussstand wird auf production/raspberry-release veröffentlicht.
