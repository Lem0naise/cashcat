# Archive categories: implementation plan

- **Status:** Proposed, awaiting review
- **Branch:** `feature/archive-categories`
- **Date:** 2026-12-27
- **Scope:** Add archive/restore for budget categories while preserving transaction and reporting history.

## Goal

Replace the "delete or reassign every transaction" dead end for temporary categories with an archive lifecycle. Archiving must:

1. Keep every historical transaction, assignment, and report intact.
2. Remove the category from active budgeting, pickers, recurring schedules, imports, and suggestions.
3. Freeze rollover after the archive month so old balances do not keep carrying forward.
4. Release future budget assignments so money is not trapped in an invisible category.
5. Make restore explicit and safe.
6. Reuse the account convention where it fits, without adding a second meaning of "active".

## Findings from the current code

These shape the plan and differ from parts of the original sketch:

- **UI writes categories directly with Supabase.** `manage-budget-modal.tsx` updates/deletes `categories` directly, while MCP uses `cashcat-service`. Archive invariants therefore need to live in the database, not only in one TypeScript path.
- **Rollover is implemented five times.** Copies exist in `cashcat-service/helpers.ts`, `api/v1/categories/budget-left/route.ts`, `api/v1/groups/route.ts`, `budget/page.tsx`, and `transaction-modal.tsx`. Updating only the service helper would leave the budget UI and API out of sync.
- **`/api/v1/categories` is GET-only.** There are no category `POST` or `PATCH` routes today. MCP exposes category writes; REST does not. This plan updates REST reads and leaves category write endpoints out of scope.
- **Every picker calls `useCategories()`.** That hook returns all categories, including future archived rows. Filtering only in the hook would break Stats, Export, and history labels, so filtering must happen per surface (or through an explicit selector helper).
- **Category choices are resolved in several ways.** `resolveCategory`, direct Supabase queries, import auto-matching, saved vendor mappings, and the `review_transactions` SQL function can all assign a category. All need archived-category handling.
- **Groups have no archive state and should not get one.** A group with only archived categories should disappear from active budget views naturally. Its row must remain because archived categories still reference it and need their group name for history.

## Design decisions

### 1. Schema and invariants

Add a migration `supabase/migrations/20261227_archive_categories.sql`:

- `categories.is_archived boolean not null default false`
- `categories.archived_at timestamptz null`
- Check constraint requiring `archived_at` to be set exactly when `is_archived` is true.
- Partial index on `categories (user_id, is_archived)` for active-category queries.
- A `BEFORE INSERT OR UPDATE OF is_archived` trigger on `categories` that:
  - on transition to archived: sets `archived_at = now()`, deactivates active `recurring_transactions` for that category, and deletes `assignments` for that category in months after the archive month;
  - on transition to restored: clears `archived_at`; paused schedules stay paused (restore does not unexpectedly restart bills);
  - preserves `archived_at` when other category fields change.
- Update `review_transactions` to reject assigning an archived category, while still allowing confirming an existing review without changing its archived category.

The trigger keeps UI, MCP, REST, and direct SQL writes consistent and makes archive side effects atomic. The archive month is the UTC calendar month of `archived_at`, matching the service's existing UTC month helpers. Document the month-boundary caveat; user time zones can be a separate follow-up.

Do not reuse `is_active`: accounts interpret it as closed/reopened and the brief explicitly asks for `is_archived` / `archived_at`. Explicit naming avoids queries accidentally treating archived categories as closed accounts.

### 2. Rollover cutoff

Create one shared pure helper in `src/lib/rollover.ts` and use it everywhere (including the service `helpers.ts` re-export used by existing tests):

```ts
calculateRolloverForCategory({
  categoryId,
  targetMonth,
  assignments,
  payments,
  archiveMonth, // YYYY-MM from archived_at, or undefined
})
```

Rules:

- Active category: unchanged behavior.
- Archived category, target at or before the archive month: calculate normally up to the target month.
- Archived category, target after the archive month: include activity through the **archive month inclusive**, then stop. The rollover is frozen at the balance leaving the archive month.
- Payments or assignments dated after the archive month never enter rollover, even if they exist from legacy data.
- Restoring removes the cutoff. With no new activity while archived, the balance resumes from the same frozen value.

Test matrix: archive mid-month, target month before/equal/after archive, activity after archive ignored, assignment in archive month included, leap/year boundary, and restore.

### 3. Archive side effects and budget semantics

On archive:

- Historical transactions and assignments stay untouched.
- Future-month assignments (`month > archive month`) are deleted so they cannot hold funds invisibly.
- Active recurring schedules targeting the category are paused.
- The category disappears from active budget totals. Any unspent archive-month balance is no longer counted in active category balances; under the existing zero-based math it becomes part of what is left to assign, rather than being silently transferred. No automatic transfer between categories is invented.
- An overspent archived category no longer hides the deficit: the account balance versus active category balance still exposes it as a negative left-to-assign.

While archived:

- No new transaction, split leg, recurring schedule, budget assignment, budget move, review assignment, vendor mapping, or import auto-match may target it.
- Editing an existing transaction whose category is already archived is allowed as long as the category is unchanged (so users can fix amount/date/description without silent recategorization). Changing the date to a month after the archive month is rejected if it would put spending outside the frozen window.
- Stats, transactions, search, and export still resolve its name and include its history.

On restore:

- Category becomes selectable for new activity again and rollover resumes.
- Restored category starts with no future assignments; paused recurring schedules stay paused and can be explicitly resumed.

### 4. Default visibility policy

Default to hiding archived categories everywhere active decisions are made; opt in explicitly for history/management.

| Surface | Default | Opt-in / historical behavior |
| --- | --- | --- |
| `listCategories` service/MCP/API | Active only | `include_archived=true` or `is_archived=true` filter (API) |
| `getBudgetLeft` service/MCP/API | Active only | `include_archived=true` |
| Group counts/totals | Active categories only | `include_archived=true` |
| Vendor suggestions and batch suggester | Active only | None; saved mappings/history pointing to archived categories are ignored |
| Category management UI | Active groups/categories | Collapsed "Archived" section with Restore |
| Budget page | Active only | No archived rows or totals |
| Transaction / quick-add / split pickers | Active only | Current archived category shown greyed and selected when editing an existing transaction |
| Review queue | Active options | Current archived category shown greyed; cannot apply it to other rows |
| Bulk edit category pickers | Active only | List can still label existing archived-category rows |
| Recurring modal | Active category for new schedules | Existing schedule shows archived/paused state |
| Import mapping / auto-categorization | Active only | Ignore saved mappings to archived categories |
| Export | Includes archived categories | Marked "(archived)" in the picker; keep existing CSV/JSON column shape |
| Stats, Sankey, Share | Includes archived history | Optional archived tag in labels/legends |

For the REST `GET /api/v1/categories` flag precedence:

- default: active only;
- `is_archived=true`: archived only;
- `is_archived=false`: active only;
- `include_archived=true`: both, unless `is_archived` is also supplied, in which case the explicit filter wins.

## Implementation phases

### Phase 1: Schema, types, shared primitives

- Add migration, check constraint, index, trigger, and updated `review_transactions`.
- Update `src/types/supabase.ts` (`Category`, insert/update types) with `is_archived` and `archived_at`.
- Add `src/lib/rollover.ts` with `archiveMonth` support and cutoff helpers.
- Add category visibility helpers, e.g. `isCategoryArchived`, `activeCategories`, `archiveCutoffMonth`.

### Phase 2: Service and MCP behavior

`src/lib/cashcat-service/categories.ts`:

- Include `is_archived` / `archived_at` in category selects.
- `listCategories`: add `include_archived?: boolean`, default false.
- `getBudgetLeft`: add `include_archived?: boolean`, default false; fetch archived metadata for cutoff; use shared rollover.
- `updateCategory`: accept `archived?: boolean`, map to `is_archived` (`true` archive, `false` restore). The DB trigger owns `archived_at` and side effects.
- `deleteCategory`: accept `archive_if_in_use?: boolean`. Mirror `deleteAccount`:
  - in use and flag false: existing `409 category_in_use` with guidance to pass `archive_if_in_use=true`;
  - in use and flag true: archive and return `{ archived: true, deleted: false, category }`;
  - unused: existing delete behavior, returning `{ deleted: true, archived: false, ... }`;
  - dry run reports `action: "archive" | "delete"` and transaction count.
- `suggestCategoryForVendor` and `createBatchCategorySuggester`: use active categories only; history and saved-mapping lookups skip IDs not in the active map.

Related services:

- `resolveCategory`: add `includeArchived` option, default active-only. History and management callers opt in. Audit callers: transaction create/split/bulk, recurring create/update, assignments, vendor mappings stay active-only; update/delete category, transaction filters, and history reads include archived.
- `transactions.ts`: reject new assignments to archived categories; allow update that preserves an existing archived category; reject date moves past the cutoff; batch resolver uses active categories.
- `assignments.ts`: reject `assignBudget` / `moveBudget` for archived categories.
- `recurring.ts`: reject create/update targeting archived categories; defensive processing skips and pauses schedules pointing at archived categories.
- `extras.ts`: financial overview and full context default to active categories/budget rows/group counts; add opt-in `include_archived` where useful.
- `listGroups`: counts/totals exclude archived categories by default; add `include_archived` opt-in.
- `setVendorMapping`: reject archived target categories.

`src/lib/mcp/server.ts`:

- `cashcat_update_category`: add `archived` boolean ("archive or restore").
- `cashcat_delete_category`: add `archive_if_in_use` boolean default `true` (matching `cashcat_delete_account`) and pass it through; update description and dry-run output.
- `cashcat_get`: accept `include_archived` for `categories` and `categories/budget-left`.
- `cashcat://categories` and financial overview default to active only.
- Keep the tool count at 33; no new category tool needed.

### Phase 3: REST API

- `src/app/api/v1/categories/route.ts`:
  - add `is_archived`, `archived_at` to `CATEGORY_FIELDS`;
  - parse `is_archived` and `include_archived` booleans;
  - apply the precedence above;
  - include flag metadata in list meta.
- `src/app/api/v1/categories/budget-left/route.ts`:
  - add `include_archived` (default false);
  - exclude archived categories by default;
  - use the shared rollover helper with `archiveMonth`;
  - expose `is_archived` if requested through fields.
- `src/app/api/v1/groups/route.ts`:
  - exclude archived categories from `category_count`, `month_*` totals, and rollover unless `include_archived=true`;
  - use shared rollover helper.
- Do not add category `POST` / `PATCH` endpoints in this feature. REST category writes do not exist today; archive/restore is available through MCP and UI. If API key users need category writes, plan that as a separate endpoint addition.
- Update `src/app/docs/api/page.tsx` for the new fields and filters.

### Phase 4: UI

`manage-budget-modal.tsx`:

- Add `Archive` beside `Delete` for active categories and `Restore` in the archived section.
- Archiving updates `is_archived` only (trigger handles timestamp, schedule pause, future assignment release). Show confirmation explaining history is kept and future assignments are released.
- Keep `Delete` for unused categories; surface a clearer "archive instead" error if the database rejects a delete because transactions exist.
- Active group list shows only groups with active categories. Add a collapsed `Archived (n)` section grouping archived categories by their original group, with archived date and Restore.
- Exclude archived categories from goal averages, group counts, and totals in the modal.

`budget/page.tsx`:

- Build budget rows from active categories only.
- Exclude archived category IDs from future-assignment totals, underfunded calculations, fill/mass-assign, auto-balance, group tabs, and totals.
- Update the client rollover call to the shared helper (with cutoff).

Transaction surfaces:

- `quick-add-row.tsx`: active categories only; do not prefill a recent vendor's category if that category is archived.
- `transaction-modal.tsx`: active options for new transactions/splits; if editing an existing transaction with an archived category, inject that category as a greyed selected option labelled "Archived" so saving does not silently recategorize; hide remaining-budget hint for archived selections; use shared rollover for active categories.
- `bulk-edit-modal.tsx`: active-only category pickers and quick select; archived labels only on existing transaction rows.
- `review-queue.tsx`: active options; current archived value greyed; RPC rejects changing to archived.
- `recurring-modal.tsx`: active picker for new schedules; existing archived-category schedule shows archived/paused state and cannot be resumed until restored or recategorized.
- `import-modal.tsx`: filter categories to active for mapping pickers and auto-match; ignore saved mappings to archived categories; keep archived names out of new mapping targets.
- `export-modal.tsx`: keep all categories available, show "(archived)" marker in the picker, preserve output columns.
- `stats/page.tsx`, `stats/sankey/*`, `share-modal.tsx`: continue to resolve archived categories and include their history; add an optional subtle archived tag where category labels are shown. No data exclusion.

## Tests

Unit tests (`vitest`, no new test framework required):

- Rollover: before/equal/after archive month, activity after archive ignored, archive month included, restore, year boundary, active behavior unchanged.
- Visibility/filter helpers: default active filtering, explicit archived/opt-in, group grouping with only archived categories, archive month derivation from UTC timestamp.
- Service tests with mocked Supabase/admin client:
  - `listCategories` / `getBudgetLeft` defaults and `include_archived`.
  - `updateCategory` archive/restore updates flag only.
  - `deleteCategory`: in-use 409 without flag, archive result with flag, true delete unused, dry-run shape.
  - suggestions and batch suggester ignore archived categories and mappings/history pointing to them.
  - write guards for transactions, assignments, recurring, review, vendor mappings.
  - transaction update preserves unknown archived category, rejects switching to archived or moving past cutoff.
- MCP tests:
  - `cashcat_update_category` exposes `archived`;
  - `cashcat_delete_category` exposes `archive_if_in_use` default true;
  - `cashcat_get` exposes `include_archived`;
  - tool count remains 33.
- API tests or extracted pure query-builder tests:
  - categories flag precedence and field projection;
  - budget-left defaults;
  - group counts/totals exclude archived by default.

Database checks (run against a Supabase test database or local stack, not covered by Vitest):

- Trigger sets/clears `archived_at`, pauses recurring schedules, deletes only future assignments.
- Check constraint rejects inconsistent flag/timestamp.
- `review_transactions` rejects archived category assignment.
- RLS still allows owner archive/restore from the UI.

Manual QA checklist:

1. Archive a category with transactions and assignments; verify history remains in Transactions, Stats, Export, and old reports.
2. Verify it disappears from Budget, quick-add, new transaction, split, review, recurring, import, and suggestions.
3. Edit an old transaction in the archived category; category remains selected and greyed; changing other fields succeeds; changing to another active category works.
4. Verify rollover freezes after the archive month and does not grow in later months.
5. Verify future-month assignments are released and active schedules are paused.
6. Restore; verify category reappears, rollover resumes, and paused schedules remain paused until manually resumed.
7. Verify group with only archived categories disappears from active Budget and Manage Budget active groups, while archived section still shows group name.
8. Verify MCP `cashcat_delete_category` with history archives only when requested and returns the documented shapes.
9. Run `npx tsc --noEmit`, `npx vitest run`, and `npm run build`.

## Rollout and compatibility

- Migration is additive and safe: existing rows default to `is_archived = false`, `archived_at = null`.
- Existing API clients keep seeing active categories by default. Clients that need archived rows opt in with `include_archived` or `is_archived=true`.
- Changing `cashcat_delete_category` default to archive when in use matches `cashcat_delete_account` and avoids MCP 409s, but should be called out in MCP docs and changelog as a behavior change.
- No data backfill or destructive migration is required.
- Docs to update: API docs, MCP docs, Categories & Groups help page, docs search content, and changelog entry when released.

## Open choices for review

1. **Archive month timezone:** proposal uses UTC because services already do. If local-time archival is important around month boundaries, add a stored user time zone or explicit archive-month value before implementation.
2. **REST category writes:** proposal keeps `/api/v1/categories` read-only. If API clients must archive/restore, add a separate scoped design for category `POST` / `PATCH` endpoints.
3. **Historical budget view:** proposal hides archived categories from the Budget page for every month and keeps history in Stats/Transactions/Export. If viewing old months in Budget should show archived rows read-only, add a "show archived" toggle as a small follow-up.
4. **MCP delete default:** proposal matches accounts (`archive_if_in_use` defaults to true). If preserving the old 409-on-omit behavior is preferred, default it to false and require explicit opt-in.
