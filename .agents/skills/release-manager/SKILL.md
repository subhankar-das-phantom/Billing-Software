---
name: release-manager
description: >-
  Use this skill when preparing, documenting, testing, or publishing a new version or patch
  in the Bharat Enterprise platform. Enforces changelog-first documentation, README updates,
  legal/terms compliance checks, automated build validations, and signed git flow.
---

# Release Manager Skill

This skill guides the agent through the standardized release protocol, ensuring zero regression, complete documentation, and signed version tagging.

---

## 📋 Step-by-Step Release Procedure

### Step 1: Update `CHANGELOG.md` & Version Discipline
- **Anti-Inflation Rule on `dev`**: During an active development milestone on `dev`, do NOT invent new version headers (`v2.6.1`, `v2.6.2`) for every intermediate fix, asset refresh, or sub-task before a production merge has occurred. Group ongoing work under the **target milestone version**.
- **1:1 Tag-to-Changelog Invariant**: **Every single `## [vX.Y.Z]` entry in `CHANGELOG.md` MUST have an exact, matching Git tag and GitHub release.** Never leave phantom untagged versions in `CHANGELOG.md`.
- **Valid Release URLs**: Format headers as `## [vX.Y.Z](https://github.com/subhankar-das-phantom/Billing-Software/releases/tag/vX.Y.Z) — YYYY-MM-DD — Title`. Only include the URL if the tag will be created and pushed in Phase 5B.
- Detail the problem, root cause, and categorized component modifications (`frontend`, `backend`, `compliance`, `devops`).
- **Mandatory Benchmarks & Performance Metrics Section**: Whenever a release changes performance, bundle/chunk sizes, network latency, MongoDB indexing/aggregations, caching, concurrency, or export scalability, add a `### 📊 Benchmarks & Performance Metrics (Verified)` table (`Metric / Workload | Before | After | Verified Impact / Guarantee`) under the version entry.
  - **Verified Numbers Only (Zero Fabrication)**: Every reported number MUST be measured directly from real build logs (`vite build` raw/gzip chunk sizes, module counts, build duration), test harness timings/trial counts (`testPaiseMath`, regression pass counts), query/lookup complexity reductions, or verified before/after observations. Never invent or guess benchmark figures.

### Step 2: Update `README.md`
- Update the version badge on line 3 to `vX.Y.Z`.
- Update feature highlights or subscription matrices if capabilities changed.

### Step 3: Audit Legal & Compliance Documents
- Check `frontend/src/pages/Legal/PrivacyPolicyPage.jsx` if user roles, auth, data retention, or telemetry were modified.
- Check `frontend/src/pages/Legal/TermsPage.jsx` if payment processing, billing cycles, or SaaS subscription tiers were updated.

### Step 4: Run Automated Build Validations & Capture Benchmark Metrics
Run all checks synchronously, verify 0 errors, and capture exact metrics (chunk raw/gzip sizes, build time, test counts & timings) for `CHANGELOG.md` and GitHub Release Notes:
```powershell
cd backend; npm run typecheck; npm run test:regression
cd frontend; npm run build
```
- If the release includes live non-prod MongoDB concurrency/migration suites or micro-benchmarks (e.g., `testPaiseMath.ts`, `testCreditNoteRegression.ts`, `testDebitNoteRegression.ts`), record exact pass counts and timings after verifying `backend/.env` targets a non-production cluster.

---

### Step 5: Git Flow, Production Gate & Signed Tagging

> [!CAUTION]
> **PRODUCTION MERGE GATE (`master` is Production):**
> - You may **ONLY** commit and push to `dev` (`git push origin dev`).
> - **DO NOT merge into `master` or create version tags** unless the user explicitly commands **"merge"** (or gives unambiguous approval to merge into production).
> - If the user has not said **"merge"**, stop after pushing to `dev` and inform the user that changes are committed and pushed to `dev`, ready for testing.

Execute the release flow in two strictly gated phases:

#### Phase 5A: Commit & Push to `dev` (Always Executed)
- **Granular Commits by Purpose**: Group changes into clear commits (`fix(...)` for bug fixes, `feat(...)` for new feature creation or components, `docs(...)` for documentation/changelogs, `chore(...)` for rule or configuration updates, `perf(...)` for optimizations).
- **PowerShell Escaping Rule**:
  > [!TIP]
  > When writing commit messages in PowerShell, wrap descriptions in single quotes (`'...'`) or escape `$` as `` `$ `` (e.g. `` `$in ``) to prevent PowerShell from misinterpreting MongoDB query operators or symbols as undefined shell variables.

```powershell
# 1. Ensure on dev branch
git checkout dev

# 2. Stage & commit fixes / optimizations:
git add <fix-files>
git commit -m 'fix(<scope>): <description>'

# 3. Stage & commit creations / new features:
git add <feature-files>
git commit -m 'feat(<scope>): <description>'

# 4. Stage & commit documentation:
git add CHANGELOG.md README.md <doc-files>
git commit -m 'docs(<scope>): <description>'

# 5. Stage & commit chores/agents:
git add .agents/
git commit -m 'chore(agents): <description>'

# 6. Push to dev ONLY
git push origin dev
```

*🛑 STOP HERE unless the user has explicitly said **"merge"**.*

---

#### Phase 5B: Production Merge, Tag Parity & Release Push (`master`) — ONLY upon explicit "merge" command

> [!IMPORTANT]
> **Multi-Version Parity Audit**:
> Before merging into `master`, inspect `CHANGELOG.md` and compare against existing git tags (`git tag -l`).
> - If `CHANGELOG.md` contains multiple new versions (e.g., `v2.6.0`, `v2.6.1`, `v2.6.2`), **EVERY SINGLE ONE MUST BE TAGGED**.
> - Identify the historical commit for each earlier version and tag it: `git tag -s vX.Y.Z <commit-hash> -m "Release vX.Y.Z - <Title>"`.
> - Never merge `master` with only one tag if the changelog documents multiple versions.
> - **Mandatory Copy-Paste Ready Output**: Pushing to `master` automatically obligates the agent to output the complete, 1-click copy-paste-ready GitHub Release Notes in the chat response as defined in Step 6.

```powershell
# 1. Checkout master and pull latest
git checkout master
git pull origin master

# 2. Merge dev into master with rich descriptive context
git merge --no-ff dev -m "<type>(<scope>): merge vX.Y.Z — <Title> into master`n`n### 🎯 Problem & Motivation`n- Explanation of what broke, what was missing, or what capability was requested.`n`n### 🔍 Root Cause Analysis`n- Technical breakdown of why the bug or limitation occurred.`n`n### 🛠️ Key Changes & Architectural Decisions`n- Detailed summary of fixes and enhancements.`n- If new components or files are added, explain WHY they were introduced.`n`n### 📊 Benchmarks & Performance Metrics`n- Verified before/after bundle sizes, latency, DB lookup/index improvements, and suite timings.`n`n### 📁 Key Files Modified`n- path/to/file1.jsx: Specific modifications`n- path/to/file2.ts: Specific modifications`n`n### ✅ Verification & Quality Assurance`n- Build checks (npm run typecheck, npm run build): PASS`n- Test results and verification summary"

# 3. Create cryptographically signed tag for the latest release
git tag -s vX.Y.Z -m "Release vX.Y.Z - <Title>"

# 4. If earlier versions in CHANGELOG lack tags, tag them at their respective commits:
# git tag -s vX.Y.A <commitA> -m "Release vX.Y.A - <Title>"
# git tag -s vX.Y.B <commitB> -m "Release vX.Y.B - <Title>"

# 5. Return to working branch (dev)
git checkout dev

# 6. Push production branch and ALL tags to remote
git push origin master; git push origin --tags
```

---

#### Phase 5C: Post-Release Feature-Branch Propagation (ONLY when explicitly requested by the user)
When the user explicitly instructs to propagate a `master` release into active long-lived feature branches (e.g., `feature/super-admin-control-plane`, `feature/bharat-intelligence`, `feature/bharat-intelligence-drafts`), follow topological ancestry order to avoid duplicate conflict resolution:
1. Check ancestry via `git merge-base --is-ancestor` and merge down the chain (`master` → `feature/super-admin-control-plane` → `feature/bharat-intelligence` → `feature/bharat-intelligence-drafts`).
2. **Preserve Shared Query-Service Parity on BI Branches**: When `customerController.js`, `gstReportController.js`, or `reportsController.js` conflict because BI delegates them to shared AI/REST query services (`customerQueryService.js`, `gstQueryService.js`, `reportsQueryService.js`), ALWAYS keep the delegation AND port the release's backend fixes directly into those shared query services.
3. **Preserve Atomic AI Draft Consumption on BI-Drafts**: When `creditNoteController.js`, `purchaseController.ts`, `validators.js`, `CreditNoteCreatePage.jsx`, or `InvoiceCreatePage.jsx` conflict, preserve transactional `draftId` / `consumeDraftAtomic` inside the service transaction and `useAiDraftPrefill` + `AiDraftBanner` on the frontend.
4. **Verify Every Conflicted Branch Merge**: Run `backend: npm run typecheck` (and `frontend: npx vite build` whenever frontend files conflicted) before committing each merge. Only push branches that already have a remote tracking branch unless asked otherwise, and finish by returning to `dev` (`git checkout dev`).

---

### Step 6: Present In-Chat 1-Click Copy-Paste-Ready Release Notes

> [!CAUTION]
> **MANDATORY IN-CHAT CODEBLOCK (100% COPY-PASTE READY — NO ARTIFACT-ONLY LINKS):**
> - Never just provide a link to a markdown file or an artifact (e.g. `[release_notes.md](...)`).
> - Never ask the user to open a file or find a document to copy release notes.
> - **You MUST output the full, unabridged release notes directly inside a fenced markdown codeblock (` ```markdown ... ``` `) in the chat response.**
> - The content inside the codeblock must be **100% ready for GitHub Releases** — complete with titles, overview, problem/root cause, categorized features, **a verified `## 📊 Benchmarks & Performance Metrics (Verified)` before/after table (1:1 parity with `CHANGELOG.md`)**, tables of modified files, and QA results. Zero placeholders, zero unresolved variables, zero post-editing needed.
> - **Mandatory Release Benchmarks Rule**: Every GitHub Release body MUST document the release's verified benchmarks & performance metrics (never leave benchmarks only in `CHANGELOG.md` and omit them from the GitHub Release). Include measured before/after numbers across whichever dimensions apply:
>   - Frontend bundle/chunk raw & gzip sizes, vendor chunk isolation, and build time (`vite build`)
>   - Navigation/render latency, CLS/paint feedback, CORS preflights, and transfer compression
>   - Backend query/aggregation `$lookup` counts, ESR index scans, cache deduplication, and payload bounds
>   - Concurrency/streaming export ceilings and precision/property-based test timings & pass counts
>   - **Zero Fabrication**: Only report numbers measured directly from build outputs, profiler/network checks, DB query plans, or automated test runs.
> - **Zero Local Machine Paths (Privacy & Public Release Sanitation)**: Inside the GitHub release notes codeblock, NEVER include local filesystem paths or URLs (e.g. `file:///...`, `C:\...`, `D:\...`, `d:\...`, `/Users/...`). All file references must strictly use clean, repository-relative paths (`frontend/src/...`, `backend/src/...`) or standard markdown code backticks (`FileName.jsx`). Local paths break on GitHub and leak private PC directory structures.
> - The user must be able to click the single-click "Copy" button on the codeblock in the chat UI and paste it directly into GitHub's release body textarea.
> - **Direct Pre-filled Link**: Provide the direct pre-filled GitHub URL immediately above the codeblock:
>   `https://github.com/subhankar-das-phantom/Billing-Software/releases/new?tag=vX.Y.Z&title=Release+vX.Y.Z+-+<Title>`
> - If multiple versions were merged in the batch, output a separate pre-filled link and a dedicated copy-paste codeblock for **each** version so the user can release all of them with 1 click each.

The release note block must include:
- **Overview & Operational Impact**: Executive summary of what the version delivers.
- **Problem & Root Cause**: Why the changes were necessary.
- **Categorized Change Highlights**: Grouped logically (`🎨 Frontend UI & Accessibility`, `🔧 Backend Services & APIs`, `📋 Legal & Compliance Documents`, `⚙️ Configuration & Tooling`).
- **📊 Benchmarks & Performance Metrics (Verified)**: Standardized before/after markdown table matching `CHANGELOG.md` 1:1:
  ```markdown
  | Metric / Workload | Before (`vX.Y.Z-prev`) | After (`vX.Y.Z`) | Verified Impact / Guarantee |
  | --- | --- | --- | --- |
  ```
- **Key Files Modified**: Clear bulleted list or table of modified files and what changed in each.
- **Verification & QA Status**: Confirmation that `npm run typecheck`, regression suites, and `npm run build` passed with 0 errors.
