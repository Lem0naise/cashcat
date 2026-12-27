type Archivable = { is_archived?: boolean | null };

export function isCategoryArchived(category: Archivable | null | undefined): boolean {
    return category?.is_archived === true;
}

export function activeCategories<T extends Archivable>(categories: T[]): T[] {
    return categories.filter((category) => !isCategoryArchived(category));
}
