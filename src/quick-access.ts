import type { QuickAccessItem } from './types';

export function rememberItem(items: QuickAccessItem[], item: QuickAccessItem, limit = 12): QuickAccessItem[] {
	return [item, ...items.filter((old) => old.uri !== item.uri)].slice(0, limit);
}

export function validQuickItems(value: unknown): QuickAccessItem[] {
	if (!Array.isArray(value)) return [];
	return value.filter((item: unknown): item is QuickAccessItem => {
		if (!item || typeof item !== 'object' || !('uri' in item) || !('name' in item) || !('subtitle' in item)) return false;
		return typeof item.uri === 'string' && /^spotify:(track|album|playlist|artist|episode|show):[a-zA-Z0-9]+$/.test(item.uri)
			&& typeof item.name === 'string' && typeof item.subtitle === 'string';
	}).slice(0, 30);
}
