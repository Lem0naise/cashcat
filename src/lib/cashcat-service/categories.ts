import { getAdminClient } from '@/lib/auth-api';
import { archiveCutoffMonth } from '@/lib/rollover';
import {
    suggestCategory as suggestVendorKeywordCategory,
    resolveCategory as resolveKeywordCategory,
} from '@/app/utils/vendor-categories';
import {
    assertValidDate,
    assertValidMonth,
    calculateRolloverForCategory,
    fetchAllPaymentsUpToDate,
    getCurrentMonth,
    getMonthBounds,
    resolveCategory,
    resolveGroup,
    roundCurrency,
    ServiceError,
} from './helpers';

export async function listGroups(
    userId: string,
    opts: {
        month?: string;
        include_budget_totals?: boolean;
        include_category_count?: boolean;
        include_archived?: boolean;
    } = {}
) {
    const supabase = getAdminClient();
    const { data: groups, error } = await supabase
        .from('groups')
        .select('id, name, created_at')
        .eq('user_id', userId)
        .order('name');

    if (error) {
        throw new ServiceError(500, 'query_failed', 'Failed to fetch groups', error.message);
    }

    let rows = (groups || []) as Array<Record<string, any>>;
    if (rows.length === 0) return rows;

    const includeCounts = opts.include_category_count ?? true;
    const includeTotals = opts.include_budget_totals ?? false;

    if (includeCounts || includeTotals) {
        const { data: categories, error: catErr } = await supabase
            .from('categories')
            .select('id, group, is_archived')
            .eq('user_id', userId);
        if (catErr) {
            throw new ServiceError(500, 'query_failed', 'Failed to fetch categories for groups', catErr.message);
        }

        const allCatList = (categories || []) as Array<{ id: string; group: string; is_archived: boolean }>;
        const catList = opts.include_archived
            ? allCatList
            : allCatList.filter((c) => !c.is_archived);
        if (includeCounts) {
            const counts = new Map<string, number>();
            for (const c of catList) counts.set(c.group, (counts.get(c.group) || 0) + 1);
            rows = rows.map((g) => ({ ...g, category_count: counts.get(g.id) || 0 }));
        }

        if (includeTotals) {
            const month = opts.month ? assertValidMonth(opts.month) : getCurrentMonth();
            const budgetRows = await getBudgetLeft(userId, {
                month,
                include_zero: true,
                include_archived: opts.include_archived,
            });
            const catToGroup = new Map(catList.map((c) => [c.id, c.group]));
            const totals = new Map<string, { assigned: number; spent: number; rollover: number; budget_left: number }>();

            for (const b of budgetRows) {
                const gid = catToGroup.get(b.category_id);
                if (!gid) continue;
                const current = totals.get(gid) || { assigned: 0, spent: 0, rollover: 0, budget_left: 0 };
                current.assigned = roundCurrency(current.assigned + b.assigned);
                current.spent = roundCurrency(current.spent + b.spent);
                current.rollover = roundCurrency(current.rollover + b.rollover);
                current.budget_left = roundCurrency(current.budget_left + b.budget_left);
                totals.set(gid, current);
            }

            rows = rows.map((g) => {
                const t = totals.get(g.id) || { assigned: 0, spent: 0, rollover: 0, budget_left: 0 };
                return {
                    ...g,
                    month,
                    month_assigned: t.assigned,
                    month_spent: t.spent,
                    month_rollover: t.rollover,
                    month_budget_left: t.budget_left,
                };
            });
        }
    }

    return rows;
}

export async function createGroup(userId: string, input: { name: string; dry_run?: boolean }) {
    const name = input.name?.trim();
    if (!name) throw new ServiceError(400, 'validation_failed', 'Group name is required.');

    if (input.dry_run) {
        return { dry_run: true, group: { user_id: userId, name } };
    }

    const supabase = getAdminClient();
    const { data, error } = await (supabase
        .from('groups') as any)
        .insert({ user_id: userId, name })
        .select('*')
        .single();

    if (error || !data) {
        throw new ServiceError(400, 'insert_failed', 'Failed to create group.', error?.message);
    }

    return { created: true, group: data };
}

export async function updateGroup(
    userId: string,
    input: { group_id?: string; group_name?: string; name: string; dry_run?: boolean }
) {
    const existing = await resolveGroup(userId, { group_id: input.group_id, group_name: input.group_name });
    const newName = input.name?.trim();
    if (!newName) throw new ServiceError(400, 'validation_failed', 'New group name is required.');

    if (input.dry_run) {
        return { dry_run: true, group_id: existing.id, updates: { name: newName } };
    }

    const supabase = getAdminClient();
    const { data, error } = await (supabase
        .from('groups') as any)
        .update({ name: newName })
        .eq('id', existing.id)
        .eq('user_id', userId)
        .select('*')
        .single();

    if (error || !data) {
        throw new ServiceError(400, 'update_failed', 'Failed to update group.', error?.message);
    }

    return { updated: true, group: data };
}

export async function deleteGroup(userId: string, input: { group_id?: string; group_name?: string; dry_run?: boolean }) {
    const existing = await resolveGroup(userId, { group_id: input.group_id, group_name: input.group_name });
    const supabase = getAdminClient();

    const { count } = await supabase
        .from('categories')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('group', existing.id);

    if ((count || 0) > 0) {
        throw new ServiceError(
            409,
            'group_in_use',
            `Group '${existing.name}' still contains ${count} categories. Move or delete those categories first.`
        );
    }

    if (input.dry_run) {
        return { dry_run: true, group: existing };
    }

    const { error } = await supabase
        .from('groups')
        .delete()
        .eq('id', existing.id)
        .eq('user_id', userId);

    if (error) {
        throw new ServiceError(400, 'delete_failed', 'Failed to delete group.', error.message);
    }

    return { deleted: true, id: existing.id, name: existing.name };
}

export async function listCategories(
    userId: string,
    opts: {
        group_id?: string;
        group_name?: string;
        q?: string;
        goal_type?: string;
        include_archived?: boolean;
    } = {}
) {
    const supabase = getAdminClient();
    let groupId = opts.group_id;
    if (!groupId && opts.group_name) {
        const group = await resolveGroup(userId, { group_name: opts.group_name });
        groupId = group.id;
    }

    let query = supabase
        .from('categories')
        .select('id, name, group, goal, goal_type, rollover_enabled, timeframe, created_at, is_archived, archived_at, groups(name)')
        .eq('user_id', userId)
        .order('name');

    if (!opts.include_archived) query = query.eq('is_archived', false);
    if (groupId) query = query.eq('group', groupId);
    if (opts.q) query = query.ilike('name', `%${opts.q}%`);
    if (opts.goal_type) query = query.eq('goal_type', opts.goal_type);

    const { data, error } = await query;
    if (error) {
        throw new ServiceError(500, 'query_failed', 'Failed to fetch categories', error.message);
    }

    return (data || []).map((row: any) => {
        const groupsValue = row.groups as { name?: string }[] | { name?: string } | null | undefined;
        const groupName = Array.isArray(groupsValue) ? groupsValue[0]?.name : groupsValue?.name;
        const out = { ...row, group_name: groupName || null };
        delete out.groups;
        return out;
    });
}

export interface CreateCategoryInput {
    name: string;
    group_id?: string;
    group_name?: string;
    goal?: number | null;
    goal_type?: 'spending' | 'savings' | 'emergency_fund';
    rollover_enabled?: boolean;
    timeframe?: { type: 'monthly' | 'yearly' | 'once'; start_date?: string; end_date?: string };
    dry_run?: boolean;
}

export async function createCategory(userId: string, input: CreateCategoryInput) {
    const name = input.name?.trim();
    if (!name) throw new ServiceError(400, 'validation_failed', 'Category name is required.');

    const group = await resolveGroup(userId, { group_id: input.group_id, group_name: input.group_name });
    const goalType = input.goal_type || 'spending';
    if (!['spending', 'savings', 'emergency_fund'].includes(goalType)) {
        throw new ServiceError(400, 'validation_failed', "goal_type must be 'spending', 'savings', or 'emergency_fund'.");
    }

    const payload = {
        user_id: userId,
        name,
        group: group.id,
        goal: input.goal ?? null,
        goal_type: goalType,
        rollover_enabled: input.rollover_enabled ?? true,
        timeframe: input.timeframe ?? { type: 'monthly' },
    };

    if (input.dry_run) {
        return { dry_run: true, category: { ...payload, group_name: group.name } };
    }

    const supabase = getAdminClient();
    const { data, error } = await (supabase
        .from('categories') as any)
        .insert(payload)
        .select('*')
        .single();

    if (error || !data) {
        throw new ServiceError(400, 'insert_failed', 'Failed to create category.', error?.message);
    }

    return { created: true, category: { ...data, group_name: group.name } };
}

export interface UpdateCategoryInput {
    category_id?: string;
    category_name?: string;
    name?: string;
    group_id?: string;
    group_name?: string;
    goal?: number | null;
    goal_type?: 'spending' | 'savings' | 'emergency_fund';
    rollover_enabled?: boolean;
    timeframe?: { type: 'monthly' | 'yearly' | 'once'; start_date?: string; end_date?: string };
    archived?: boolean;
    dry_run?: boolean;
}

export async function updateCategory(userId: string, input: UpdateCategoryInput) {
    const existing = await resolveCategory(userId, {
        category_id: input.category_id,
        category_name: input.category_name,
        includeArchived: true,
    });

    const updates: Record<string, unknown> = {};
    if (input.name !== undefined) {
        const trimmed = input.name.trim();
        if (!trimmed) throw new ServiceError(400, 'validation_failed', 'Category name cannot be empty.');
        updates.name = trimmed;
    }
    if (input.group_id || input.group_name) {
        const group = await resolveGroup(userId, { group_id: input.group_id, group_name: input.group_name });
        updates.group = group.id;
    }
    if (input.goal !== undefined) updates.goal = input.goal;
    if (input.goal_type !== undefined) updates.goal_type = input.goal_type;
    if (input.rollover_enabled !== undefined) updates.rollover_enabled = input.rollover_enabled;
    if (input.timeframe !== undefined) updates.timeframe = input.timeframe;
    if (input.archived !== undefined) updates.is_archived = input.archived;

    if (Object.keys(updates).length === 0) {
        throw new ServiceError(400, 'validation_failed', 'No update fields provided.');
    }

    if (input.dry_run) {
        return { dry_run: true, category_id: existing.id, updates };
    }

    const supabase = getAdminClient();
    const { data, error } = await (supabase
        .from('categories') as any)
        .update(updates)
        .eq('id', existing.id)
        .eq('user_id', userId)
        .select('*')
        .single();

    if (error || !data) {
        throw new ServiceError(400, 'update_failed', 'Failed to update category.', error?.message);
    }

    return { updated: true, category: data };
}

export interface DeleteCategoryInput {
    category_id?: string;
    category_name?: string;
    archive_if_in_use?: boolean;
    dry_run?: boolean;
}

export async function deleteCategory(
    userId: string,
    input: DeleteCategoryInput
) {
    const existing = await resolveCategory(userId, {
        category_id: input.category_id,
        category_name: input.category_name,
        includeArchived: true,
    });

    const supabase = getAdminClient();
    const { count: txCount } = await supabase
        .from('transactions')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('category_id', existing.id);
    const inUse = (txCount || 0) > 0;

    if (inUse && !input.archive_if_in_use) {
        throw new ServiceError(
            409,
            'category_in_use',
            `Category '${existing.name}' is referenced by ${txCount} transactions. Pass archive_if_in_use=true to archive it instead of deleting.`
        );
    }

    if (input.dry_run) {
        return {
            dry_run: true,
            category: existing,
            action: inUse ? 'archive' : 'delete',
            transaction_count: txCount || 0,
        };
    }

    if (inUse) {
        const { data, error } = await (supabase
            .from('categories') as any)
            .update({ is_archived: true })
            .eq('id', existing.id)
            .eq('user_id', userId)
            .select('*')
            .single();

        if (error) {
            throw new ServiceError(400, 'update_failed', 'Failed to archive category.', error.message);
        }

        return { archived: true, deleted: false, category: data };
    }

    await supabase.from('assignments').delete().eq('user_id', userId).eq('category_id', existing.id);
    const { error } = await supabase
        .from('categories')
        .delete()
        .eq('id', existing.id)
        .eq('user_id', userId);

    if (error) {
        throw new ServiceError(400, 'delete_failed', 'Failed to delete category.', error.message);
    }

    return { deleted: true, archived: false, id: existing.id, name: existing.name };
}

export interface BudgetLeftRow {
    category_id: string;
    category_name: string;
    group: string;
    group_id: string;
    goal: number | null;
    goal_type: string;
    month: string;
    assigned: number;
    rollover: number;
    spent: number;
    budget_left: number;
    is_archived: boolean;
    archived_at: string | null;
}

export async function getBudgetLeft(
    userId: string,
    opts: {
        month?: string;
        as_of_date?: string;
        only_overspent?: boolean;
        include_zero?: boolean;
        include_archived?: boolean;
    } = {}
): Promise<BudgetLeftRow[]> {
    const month = opts.month ? assertValidMonth(opts.month) : getCurrentMonth();
    const { startDate, endDate } = getMonthBounds(month);
    const asOfDate = opts.as_of_date ? assertValidDate(opts.as_of_date, 'as_of_date') : endDate;

    if (asOfDate < startDate || asOfDate > endDate) {
        throw new ServiceError(400, 'invalid_parameter', 'as_of_date must be within the selected month.');
    }

    const supabase = getAdminClient();
    let categoryQuery = supabase
        .from('categories')
        .select('id, name, goal, goal_type, group, is_archived, archived_at, groups(name)')
        .eq('user_id', userId)
        .order('name');
    if (!opts.include_archived) categoryQuery = categoryQuery.eq('is_archived', false);
    const { data: categories, error: catErr } = await categoryQuery;

    if (catErr) {
        throw new ServiceError(500, 'query_failed', 'Failed to fetch categories', catErr.message);
    }

    const catList = (categories || []) as any[];
    if (catList.length === 0) return [];

    const categoryIds = catList.map((c) => c.id);
    const [assignmentsRes, allPayments] = await Promise.all([
        supabase
            .from('assignments')
            .select('category_id, month, assigned')
            .eq('user_id', userId)
            .in('category_id', categoryIds)
            .lte('month', month),
        fetchAllPaymentsUpToDate(userId, endDate),
    ]);

    if (assignmentsRes.error) {
        throw new ServiceError(500, 'query_failed', 'Failed to fetch assignments', assignmentsRes.error.message);
    }

    const allAssignments = (assignmentsRes.data || []) as Array<{
        category_id: string;
        month: string;
        assigned: number | null;
    }>;

    const monthAssignments = new Map<string, number>();
    for (const a of allAssignments) {
        if (a.month === month) monthAssignments.set(a.category_id, Number(a.assigned ?? 0));
    }

    const spentByCategory = new Map<string, number>();
    for (const tx of allPayments) {
        if (!tx.category_id || tx.date < startDate || tx.date > asOfDate) continue;
        spentByCategory.set(tx.category_id, (spentByCategory.get(tx.category_id) || 0) + Math.abs(tx.amount));
    }

    let rows: BudgetLeftRow[] = catList.map((cat) => {
        const groupsValue = cat.groups as { name?: string }[] | { name?: string } | null | undefined;
        const groupName = Array.isArray(groupsValue) ? groupsValue[0]?.name : groupsValue?.name;
        const assigned = roundCurrency(monthAssignments.get(cat.id) || 0);
        const spent = roundCurrency(spentByCategory.get(cat.id) || 0);
        const rollover = calculateRolloverForCategory(
            cat.id,
            month,
            allAssignments,
            allPayments,
            archiveCutoffMonth(cat.archived_at)
        );
        const budgetLeft = roundCurrency(assigned + rollover - spent);

        return {
            category_id: cat.id,
            category_name: cat.name,
            group: groupName || cat.group || 'Uncategorized',
            group_id: cat.group,
            goal: cat.goal,
            goal_type: cat.goal_type,
            month,
            assigned,
            rollover,
            spent,
            budget_left: budgetLeft,
            is_archived: cat.is_archived === true,
            archived_at: cat.archived_at ?? null,
        };
    });

    if (opts.include_zero === false) {
        rows = rows.filter((r) => !(r.assigned === 0 && r.spent === 0 && r.rollover === 0));
    }
    if (opts.only_overspent) {
        rows = rows.filter((r) => r.budget_left < 0);
    }

    return rows;
}

export interface CategorySuggestionItem {
    category_id: string;
    category_name: string;
    group_name: string | null;
    confidence: 'high' | 'medium' | 'low';
    source: 'saved_mapping' | 'transaction_history' | 'vendor_rules' | 'category_name_match';
    reason: string;
}

export async function suggestCategoryForVendor(
    userId: string,
    input: { vendor: string; description?: string }
): Promise<{
    query: { vendor: string; description: string | null };
    best_match: CategorySuggestionItem | null;
    suggestions: CategorySuggestionItem[];
    available_categories: Array<{ id: string; name: string; group_name: string | null }>;
}> {
    const vendor = (input.vendor || '').trim();
    const description = (input.description || '').trim();
    const searchText = [vendor, description].filter(Boolean).join(' ');
    const normalizedVendor = vendor.toLowerCase().trim();

    const supabase = getAdminClient();
    const [categories, mappingsRes, pastTxRes] = await Promise.all([
        listCategories(userId),
        supabase
            .from('import_mappings')
            .select('match_type, match_value, match_normalized, category_id')
            .eq('user_id', userId)
            .eq('match_type', 'vendor'),
        vendor
            ? supabase
                .from('transactions')
                .select('category_id, vendor')
                .eq('user_id', userId)
                .eq('type', 'payment')
                .ilike('vendor', `%${vendor}%`)
                .not('category_id', 'is', null)
                .order('date', { ascending: false })
                .limit(50)
            : Promise.resolve({ data: [], error: null }),
    ]);

    const catById = new Map<string, { id: string; name: string; group_name: string | null }>(
        categories.map((c: any) => [c.id, { id: c.id, name: c.name, group_name: c.group_name }])
    );

    const suggestions: CategorySuggestionItem[] = [];
    const seenIds = new Set<string>();

    const pushSuggestion = (item: CategorySuggestionItem) => {
        if (seenIds.has(item.category_id)) return;
        seenIds.add(item.category_id);
        suggestions.push(item);
    };

    // 1. Saved import_mappings
    for (const m of (mappingsRes.data || []) as any[]) {
        if (!m.category_id || !catById.has(m.category_id)) continue;
        const norm = String(m.match_normalized || m.match_value || '').toLowerCase();
        if (norm && (norm === normalizedVendor || normalizedVendor.includes(norm) || norm.includes(normalizedVendor))) {
            const cat = catById.get(m.category_id)!;
            pushSuggestion({
                category_id: cat.id,
                category_name: cat.name,
                group_name: cat.group_name,
                confidence: 'high',
                source: 'saved_mapping',
                reason: `Matches your saved vendor rule for "${m.match_value}"`,
            });
        }
    }

    // 2. Historical transaction frequency
    const freq = new Map<string, number>();
    for (const tx of (pastTxRes.data || []) as any[]) {
        if (!tx.category_id || !catById.has(tx.category_id)) continue;
        freq.set(tx.category_id, (freq.get(tx.category_id) || 0) + 1);
    }
    const sortedHistory = Array.from(freq.entries()).sort((a, b) => b[1] - a[1]);
    for (const [catId, count] of sortedHistory.slice(0, 3)) {
        const cat = catById.get(catId)!;
        pushSuggestion({
            category_id: cat.id,
            category_name: cat.name,
            group_name: cat.group_name,
            confidence: count >= 2 ? 'high' : 'medium',
            source: 'transaction_history',
            reason: `Used ${count} time${count === 1 ? '' : 's'} previously for "${vendor}"`,
        });
    }

    // 3. Built-in UK/US/EU vendor keyword dictionary
    if (searchText) {
        const keywordSuggestion = suggestVendorKeywordCategory(searchText);
        if (keywordSuggestion) {
            const matchedCat = resolveKeywordCategory(keywordSuggestion, categories);
            if (matchedCat) {
                const cat = catById.get(matchedCat.id)!;
                pushSuggestion({
                    category_id: cat.id,
                    category_name: cat.name,
                    group_name: cat.group_name,
                    confidence: keywordSuggestion.confidence,
                    source: 'vendor_rules',
                    reason: keywordSuggestion.reason,
                });
            }
        }
    }

    // 4. Direct substring match against user's category names
    if (searchText) {
        const lowerSearch = searchText.toLowerCase();
        for (const cat of catById.values()) {
            const lowerName = cat.name.toLowerCase();
            if (lowerName.length >= 3 && lowerSearch.includes(lowerName)) {
                pushSuggestion({
                    category_id: cat.id,
                    category_name: cat.name,
                    group_name: cat.group_name,
                    confidence: 'low',
                    source: 'category_name_match',
                    reason: `Text mentions category name "${cat.name}"`,
                });
            }
        }
    }

    return {
        query: { vendor, description: description || null },
        best_match: suggestions[0] || null,
        suggestions,
        available_categories: Array.from(catById.values()),
    };
}

function normalizeMatchKey(text: string): string {
    return text
        .toLowerCase()
        .replace(/['’`]/g, '')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Loads categories, saved vendor mappings, and recent categorized payment history ONCE
 * so bulk imports (up to 1,000 rows) can auto-categorize every row in-memory in milliseconds.
 */
export async function createBatchCategorySuggester(userId: string) {
    const supabase = getAdminClient();
    const [categories, mappingsRes, recentTxRes] = await Promise.all([
        listCategories(userId),
        supabase
            .from('import_mappings')
            .select('match_type, match_value, match_normalized, category_id')
            .eq('user_id', userId)
            .eq('match_type', 'vendor'),
        supabase
            .from('transactions')
            .select('category_id, vendor')
            .eq('user_id', userId)
            .eq('type', 'payment')
            .not('category_id', 'is', null)
            .order('date', { ascending: false })
            .limit(1000),
    ]);

    const catById = new Map<string, { id: string; name: string; group_name: string | null }>(
        categories.map((c: any) => [c.id, { id: c.id, name: c.name, group_name: c.group_name }])
    );

    const mappings = ((mappingsRes.data || []) as any[])
        .filter((m) => m.category_id && catById.has(m.category_id))
        .map((m) => ({
            raw: String(m.match_value || ''),
            norm: normalizeMatchKey(String(m.match_normalized || m.match_value || '')),
            compact: normalizeMatchKey(String(m.match_normalized || m.match_value || '')).replace(/\s+/g, ''),
            categoryId: String(m.category_id),
        }))
        .filter((m) => m.norm.length > 0);

    // Build normalized vendor -> category frequency table from recent categorized payments
    const historyFreq = new Map<string, Map<string, number>>();
    for (const tx of (recentTxRes.data || []) as any[]) {
        if (!tx.category_id || !catById.has(tx.category_id) || !tx.vendor) continue;
        const norm = normalizeMatchKey(String(tx.vendor));
        if (!norm) continue;
        let counts = historyFreq.get(norm);
        if (!counts) {
            counts = new Map();
            historyFreq.set(norm, counts);
        }
        counts.set(tx.category_id, (counts.get(tx.category_id) || 0) + 1);
    }

    const suggest = (vendor: string, description?: string | null): { id: string; name: string } | null => {
        const cleanVendor = (vendor || '').trim();
        const cleanDesc = (description || '').trim();
        const normVendor = normalizeMatchKey(cleanVendor);
        const compactVendor = normVendor.replace(/\s+/g, '');
        const searchText = [cleanVendor, cleanDesc].filter(Boolean).join(' ');

        // 1. Saved vendor mappings
        if (normVendor) {
            for (const m of mappings) {
                if (
                    m.norm === normVendor ||
                    m.compact === compactVendor ||
                    (m.norm.length >= 3 && normVendor.includes(m.norm)) ||
                    (normVendor.length >= 3 && m.norm.includes(normVendor))
                ) {
                    const cat = catById.get(m.categoryId);
                    if (cat) return { id: cat.id, name: cat.name };
                }
            }
        }

        // 2. Historical transaction frequency (exact normalized match first, then substring)
        if (normVendor) {
            const exactCounts = historyFreq.get(normVendor);
            if (exactCounts && exactCounts.size > 0) {
                const top = Array.from(exactCounts.entries()).sort((a, b) => b[1] - a[1])[0];
                const cat = catById.get(top[0]);
                if (cat) return { id: cat.id, name: cat.name };
            }

            if (normVendor.length >= 4) {
                const agg = new Map<string, number>();
                for (const [histVendor, counts] of historyFreq.entries()) {
                    if (histVendor.length >= 4 && (histVendor.includes(normVendor) || normVendor.includes(histVendor))) {
                        for (const [catId, cnt] of counts.entries()) {
                            agg.set(catId, (agg.get(catId) || 0) + cnt);
                        }
                    }
                }
                if (agg.size > 0) {
                    const top = Array.from(agg.entries()).sort((a, b) => b[1] - a[1])[0];
                    const cat = catById.get(top[0]);
                    if (cat) return { id: cat.id, name: cat.name };
                }
            }
        }

        // 3. Built-in UK/US/EU vendor keyword dictionary
        if (searchText) {
            const keywordSuggestion = suggestVendorKeywordCategory(searchText);
            if (keywordSuggestion) {
                const matchedCat = resolveKeywordCategory(keywordSuggestion, categories);
                if (matchedCat) {
                    return { id: matchedCat.id, name: matchedCat.name };
                }
            }
        }

        // 4. Direct substring match against user's category names
        if (searchText) {
            const lowerSearch = searchText.toLowerCase();
            for (const cat of catById.values()) {
                const lowerName = cat.name.toLowerCase();
                if (lowerName.length >= 4 && lowerSearch.includes(lowerName)) {
                    return { id: cat.id, name: cat.name };
                }
            }
        }

        return null;
    };

    return {
        categories,
        catById,
        suggest,
    };
}
