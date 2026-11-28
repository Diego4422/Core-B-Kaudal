export const movementTypes = ['income', 'expense'] as const;
export type MovementType = (typeof movementTypes)[number];

export const categoryIds = [
  'sales', 'services', 'investments', 'operations', 'software',
  'marketing', 'payroll', 'taxes', 'other',
] as const;
export type Category = (typeof categoryIds)[number];

export const categories: Record<Category, { label: string; type: MovementType | 'both' }> = {
  sales: { label: 'Ventas', type: 'income' },
  services: { label: 'Servicios', type: 'income' },
  investments: { label: 'Rendimientos', type: 'income' },
  operations: { label: 'Operación', type: 'expense' },
  software: { label: 'Software y herramientas', type: 'expense' },
  marketing: { label: 'Marketing', type: 'expense' },
  payroll: { label: 'Equipo y honorarios', type: 'expense' },
  taxes: { label: 'Impuestos y tasas', type: 'expense' },
  other: { label: 'Otros', type: 'both' },
};

export const typeLabels: Record<MovementType, string> = { income: 'Ingreso', expense: 'Gasto' };

export function acceptsCategory(category: Category, type: MovementType): boolean {
  const allowed = categories[category].type;
  return allowed === 'both' || allowed === type;
}
