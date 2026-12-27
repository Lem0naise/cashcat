import { getAdminClient } from '@/lib/auth-api';
import {
    assertValidMonth,
    getCurrentMonth,
    resolveCategory,
    roundCurrency,
    ServiceError,
} from './helpers';

export async function listAssignments(
    userId: string,
    opts: { month?: string; from_month?: string; to_month?: string; category_id?: string; category_name?: string } = {}
) {
    const supabase = getAdminClient();
    let categoryId = opts.category_id;
    if (!categoryId && opts.category_name) {
        const cat = await resolveCategory(userId, { category_name: opts.category_name, includeArchived: true });
        categoryId = cat.id;
    }

    let query = supabase
        .from('assignments')
        .select('id, category_id, month, assigned, rollover, created_at')
        .eq('user_id', userId)
        .order('month', { ascending: true });

    if (opts.month) {
        query = query.eq('month', assertValidMonth(opts.month));
    } else {
        if (opts.from_month) query = query.gte('month', assertValidMonth(opts.from_month, 'from_month'));
        if (opts.to_month) query = query.lte('month', assertValidMonth(opts.to_month, 'to_month'));
    }
    if (categoryId) query = query.eq('category_id', categoryId);

    const { data, error } = await query;
    if (error) {
        throw new ServiceError(500, 'query_failed', 'Failed to fetch assignments', error.message);
    }
    return (data || []) as Array<Record<string, any>>;
}

export interface AssignBudgetInput {
    category_id?: string;
    category_name?: string;
    month?: string;
    assigned?: number;
    delta?: number;
    dry_run?: boolean;
}

export async function assignBudget(userId: string, input: AssignBudgetInput) {
    if (input.assigned === undefined && input.delta === undefined) {
        throw new ServiceError(400, 'validation_failed', 'Provide either assigned (absolute amount) or delta (relative adjustment).');
    }
    if (input.assigned !== undefined && input.delta !== undefined) {
        throw new ServiceError(400, 'validation_failed', 'Provide either assigned or delta, not both.');
    }

    const month = input.month ? assertValidMonth(input.month) : getCurrentMonth();
    const category = await resolveCategory(userId, {
        category_id: input.category_id,
        category_name: input.category_name,
    });

    const supabase = getAdminClient();
    const { data: existing } = await supabase
        .from('assignments')
        .select('id, assigned, rollover')
        .eq('user_id', userId)
        .eq('category_id', category.id)
        .eq('month', month)
        .maybeSingle();

    const previousAssigned = Number((existing as any)?.assigned ?? 0);
    const nextAssigned = input.assigned !== undefined
        ? roundCurrency(Number(input.assigned))
        : roundCurrency(previousAssigned + Number(input.delta));

    if (!Number.isFinite(nextAssigned)) {
        throw new ServiceError(400, 'validation_failed', 'Resulting assigned amount must be a finite number.');
    }

    if (input.dry_run) {
        return {
            dry_run: true,
            category: { id: category.id, name: category.name },
            month,
            previous_assigned: previousAssigned,
            new_assigned: nextAssigned,
            delta: roundCurrency(nextAssigned - previousAssigned),
        };
    }

    const { data, error } = await (supabase
        .from('assignments') as any)
        .upsert(
            {
                user_id: userId,
                category_id: category.id,
                month,
                assigned: nextAssigned,
            },
            { onConflict: 'category_id,month' }
        )
        .select('*')
        .single();

    if (error || !data) {
        throw new ServiceError(400, 'upsert_failed', 'Failed to update budget assignment.', error?.message);
    }

    return {
        updated: true,
        category: { id: category.id, name: category.name },
        month,
        previous_assigned: previousAssigned,
        new_assigned: nextAssigned,
        assignment: data,
    };
}

export interface MoveBudgetInput {
    from_category_id?: string;
    from_category_name?: string;
    to_category_id?: string;
    to_category_name?: string;
    month?: string;
    amount: number;
    dry_run?: boolean;
}

export async function moveBudget(userId: string, input: MoveBudgetInput) {
    const amount = roundCurrency(Number(input.amount));
    if (!Number.isFinite(amount) || amount <= 0) {
        throw new ServiceError(400, 'validation_failed', 'amount must be a positive number.');
    }

    const month = input.month ? assertValidMonth(input.month) : getCurrentMonth();
    const [fromCategory, toCategory] = await Promise.all([
        resolveCategory(userId, {
            category_id: input.from_category_id,
            category_name: input.from_category_name,
        }),
        resolveCategory(userId, {
            category_id: input.to_category_id,
            category_name: input.to_category_name,
        }),
    ]);

    if (fromCategory.id === toCategory.id) {
        throw new ServiceError(400, 'validation_failed', 'from_category and to_category must be different.');
    }

    const fromPreview = await assignBudget(userId, {
        category_id: fromCategory.id,
        month,
        delta: -amount,
        dry_run: true,
    });
    const toPreview = await assignBudget(userId, {
        category_id: toCategory.id,
        month,
        delta: amount,
        dry_run: true,
    });

    if (input.dry_run) {
        return {
            dry_run: true,
            month,
            amount,
            from: fromPreview,
            to: toPreview,
        };
    }

    const [fromRes, toRes] = await Promise.all([
        assignBudget(userId, { category_id: fromCategory.id, month, delta: -amount }),
        assignBudget(userId, { category_id: toCategory.id, month, delta: amount }),
    ]);

    return {
        moved: true,
        month,
        amount,
        from: fromRes,
        to: toRes,
    };
}
