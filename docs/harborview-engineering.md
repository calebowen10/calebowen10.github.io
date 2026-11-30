# Harborview Water report — engineering and maintenance guide

Status: proposed hardening branch; not a production certification. Owner: repository maintainer (Caleb Owen); ownership is a proposed responsibility, not a claim that a formal team exists. Original engineering repository remains unchanged.

## Architecture and provenance
The original project controls repository is the authority for the synthetic municipal scenario, WBS, schedule, costs and forecast methods. The browser reads seven public processed CSV files at the immutable revision c037550bebe0ed9268a248d2f6b15e6b0abb5841. Reporting cutoff: 2026-03-31. No personal data, credentials, write operations, backend, or paid service is required by design. This does not represent real utility performance or licensed engineering design.

- water-capital.html: presentation, report navigation, CSP, existing visual design.
- assets/harborview-core.js: CSV parsing, normalization, validation, bounded fetch, formatting and filtering.
- assets/harborview-report.js: configured reserve, source revision, orchestration, chart and DOM rendering.
- tests/audit_water_data.py: independent Python financial, forecast and schedule reconciliation.
- tests/harborview-core.test.cjs: snapshot and negative-case unit/integration tests.
- tests/harborview-browser.spec.cjs: Chromium regression suite with deterministic source fixtures, desktop and mobile viewports, failure simulation.
- .github/workflows/harborview-quality.yml: proposed push/PR/scheduled quality gate; GitHub Actions must be enabled.

Data flow: immutable CSVs → bounded fetch → CSV schema and numeric normalization → reconciliation → reporting. Any fatal initial load/validation failure suppresses reports and shows diagnostics. The browser exposes reporting date, source revision and validation status. Source source-of-truth is https://github.com/calebowen10/water-capital-program-controls/tree/c037550bebe0ed9268a248d2f6b15e6b0abb5841/02_data/processed .

## Data dictionary and metric lineage

All financial amounts are nominal USD; dates ISO calendar dates; monthly keys YYYY-MM. Null CPI/SPI indicates denominator unavailable/zero, not zero performance. Future baseline months retain PV and blank actuals. PROGRAM row is a supplied aggregate, never a project to count again.

| Source | Grain / keys | Fields / reporting uses |
|---|---|---|
| evm_project_status.csv | project or PROGRAM, status date | BAC, PV, EV, AC, CV, SV, CPI, SPI, EAC, ETC, VAC, Scenario_Status, EAC_Method; primary KPI source |
| evm_program_month.csv | reporting month | Monthly and cumulative PV/EV/AC; fixed program trend and cost pressure |
| evm_project_month.csv | project + month | baseline monthly/cumulative PV and scenario monthly/cumulative EV/AC; project trend; future baseline only |
| schedule_reconciliation_final.csv | project | prior/recovery baseline dates, finish variance in calendar days, recovery status |
| phase4b_scenario_assumptions.csv | project | scenario type, scope description, synthetic workday shift and cost factor |
| wbs.csv | WBS_Code | project name, control account, work package and responsible role; display names and project references |
| synthetic_commitment_register.csv | Commitment_ID | project/activity, authorized commitment, incurred cost at cutoff, unincurred commitment |

Metric definitions: BAC = budget at completion; PV = budgeted planned work; EV = budgeted completed work; AC = actual incurred cost. CV = EV − AC; SV = EV − PV; CPI = EV/AC; SPI = EV/PV; VAC = BAC − EAC; ETC = EAC − AC; earned % = EV/BAC. Zero denominator → unavailable. EAC: closed projects use final incurred cost; future projects retain BAC (not performance forecast); measured projects use BAC/CPI on underlying unrounded figures; program EAC sums project EACs, not BAC/program CPI. Unincurred commitment = max(0, authorized minus incurred). Finish variance = recovery finish minus prior approved finish, calendar days. Recovery count = records marked recovery. Risk count = measured projects with CPI or SPI below 0.95; critical threshold 0.90. These are report thresholds, not a universal engineering standard. Approved envelope = program BAC + configured $7.5M contingency (source README); headroom = approved envelope − EAC. Project headroom uses project BAC − EAC. Forecast exposure = absolute negative VAC. Scatter radius scales with square root of BAC. Scorecard compares CPI/SPI to 1, EAC to BAC, VAC to zero. Exception rankings use measured indices and forecast variance. Status labels are descriptive and do not replace source Scenario_Status.

Filter contract: Executive summary uses whole program or individually selected project; status applies to charts and exceptions, not summary. Program trends fixed. Scorecard and risk top-line totals are intentionally program-wide; their project charts/table/risk callout use both filters. Project Detail uses independent project selector. A no-match combination yields empty project charts, not zero program funding. UI labels identify scopes. Reset clears both global slicers, restores CPI and default P03 detail.

## Local development and tests
Use Python 3.12+ and Node 22. From repository root:
1. python tests/download_harborview_fixtures.py
2. HARBORVIEW_FIXTURES=tests/fixtures python tests/audit_water_data.py
3. npm install --ignore-scripts
4. npm audit --audit-level=high
5. npm test
6. npx playwright install chromium
7. python -m http.server 8765
8. In a second terminal, npm run e2e

On Windows use the equivalent PowerShell environment assignment or let Python download its own fixtures. Do not commit generated fixtures, node_modules or test results. Browser tests intercept only the two expected external hosts for deterministic local tests; live smoke uses real network. Test dependencies have exact direct versions; transitive versions still require a committed lockfile generated and verified in a network-enabled environment. Browser tests are not evidence until CI reports success.

## Security, release and monitoring
CSP restricts scripts to own origin and jsDelivr, data connections to raw.githubusercontent.com, blocks object/embed and forms; inline CSS remains allowed because chart/table styling needs it. Script CDN versions are pinned but SRI hashes not yet verified. No secret should be added to the HTML, CSVs, or workflow. Review repository secret scanning settings and dependency alerts; npm audit covers npm packages, not original workbooks or every CDN artifact. No formal penetration test or full-history secret scan has been conducted.
GitHub Actions uses read-only token permissions and bounded job duration. Scheduled weekly runs validate source availability and local regression and run live smoke. GitHub sends workflow failure notifications subject to account settings. A scheduled workflow runs only once on default branch and may be delayed/disabled by GitHub; enable Actions and watch failures. Branch protection must require the quality job, and Pages must be configured to deploy only reviewed main changes; these settings are not established by this branch. Do not merge until required CI passes and screenshots/rendering are reviewed. Deployment configuration is not changed by this PR. To rollback, revert the merge commit, confirm Pages publishes the revert and rerun smoke. For new snapshots, verify source commit, update SOURCE_REVISION and Python audit BASE together, check approved reserve and reporting date, rerun all checks and open a reviewed PR. Keep prior revisions reachable. No live editing to main.

## Incident runbook
If validation fails: do not override the checks; compare the failing record with immutable source, check CSV schema/encoding/cutoff, fix upstream only when authorized. If network fails: check pinned raw URLs and CDN availability, retry after outage. If browser fails: inspect workflow logs and uploaded test results, reproduce locally, fix on branch, rerun CI. If numbers differ: reconcile source rows independently, verify selected filters and units. Never substitute zero for missing actuals. If a dependency alert appears: review severity and applicability, update pinned version in both HTML and package file and rerun full suite.

## Current audit evidence and limitations
389 independent source-record assertions were executed against the pinned CSVs, all passed (13 status, 15 monthly, 432 project-month, 12 schedule, 12 scenario, 213 WBS, 28 commitments). This is not proof of the original engineering models or full browser behavior. Local network DNS was unavailable, so the Python script, npm vulnerability audit and Chromium regression must run on CI. The branch is not merged. Remaining work: verify CI results, dependency lockfile and SRI, full-history secret scan, enforce branch protection/deployment gate, and verify scheduled notification delivery. Formal production certification is not claimed.
