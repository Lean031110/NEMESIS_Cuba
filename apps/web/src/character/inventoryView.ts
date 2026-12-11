import type { IconName } from '../ui';
import type { InventoryItem } from './characterApi';

const CATEGORY_ICONS: Readonly<Record<string, IconName>> = {
  alimentos: 'food',
  bebidas: 'food',
  medicina: 'heart',
  salud: 'heart',
  energia: 'bolt',
  energía: 'bolt',
  combustible: 'bolt',
  transporte: 'compass',
  herramientas: 'bolt',
  materiales: 'box',
  hogar: 'box',
};

export function inventoryIcon(category: string): IconName {
  return CATEGORY_ICONS[category.trim().toLowerCase()] ?? 'box';
}

export function categoryLabel(category: string): string {
  const trimmed = category.trim();
  if (trimmed === '') {
    return 'Otros';
  }
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

export function quantityLabel(item: InventoryItem): string {
  return `${item.units.toLocaleString('es-CU')} ${item.unit}`;
}

export function inventoryItemLabel(item: InventoryItem): string {
  return `${item.displayName}: ${quantityLabel(item)}, ${categoryLabel(item.category)}`;
}
