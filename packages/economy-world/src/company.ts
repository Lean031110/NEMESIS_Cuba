/**
 * Ciclo de vida de una empresa. Las transiciones son explícitas: una empresa
 * no puede pasar de liquidada a activa sin crear otra, ni saltarse la
 * suspensión para ocultar una quiebra.
 */

export type CompanyStatus = 'active' | 'suspended' | 'closing' | 'liquidated' | 'bankrupt';

const TRANSITIONS: Readonly<Record<CompanyStatus, readonly CompanyStatus[]>> = {
  active: ['suspended', 'closing', 'bankrupt'],
  suspended: ['active', 'closing', 'bankrupt'],
  closing: ['liquidated', 'active'],
  bankrupt: ['liquidated', 'active'],
  liquidated: [],
};

export function canTransitionCompany(from: CompanyStatus, to: CompanyStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function assertCompanyTransition(from: CompanyStatus, to: CompanyStatus): void {
  if (!canTransitionCompany(from, to)) {
    throw new Error(`transición de empresa no permitida: ${from} -> ${to}`);
  }
}
