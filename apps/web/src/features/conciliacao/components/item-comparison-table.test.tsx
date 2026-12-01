import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { ItemComparison } from '../types';
import { ItemComparisonTable } from './item-comparison-table';

function comparison(invoiceUnit: string, orderUnit: string, extra: Partial<ItemComparison> = {}) {
  const line = { description: 'Registro', quantity: '10', unitPrice: '50', totalPrice: '500' };
  return {
    status: 'DIVERGENT',
    invoice: { ...line, id: 'nf-1', unit: invoiceUnit },
    order: { ...line, id: 'oc-1', unit: orderUnit },
    differences: ['unit'],
    similarity: 1,
    unitEquivalence: null,
    ...extra,
  } as ItemComparison;
}

describe('resolução da unidade na conciliação', () => {
  it('UN x PC oferece a confirmação daquele item', async () => {
    const onChange = vi.fn();
    render(
      <ItemComparisonTable
        items={[comparison('PEÇA', 'UNIDADE', { unitEquivalence: 'CONFIRMABLE' })]}
        onEquivalenceChange={onChange}
      />,
    );
    await userEvent.click(screen.getByRole('checkbox', { name: /1 PEÇA equivale a 1 UNIDADE/ }));
    expect(onChange).toHaveBeenCalledWith({ invoiceItemId: 'nf-1', orderItemId: 'oc-1' }, true);
  });

  it('unidade incompatível explica o bloqueio e não oferece confirmação', () => {
    render(<ItemComparisonTable items={[comparison('PC', 'CX')]} onEquivalenceChange={vi.fn()} />);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getByText(/exigem conversão/)).toBeTruthy();
  });

  it('nota já conciliada não tem o que confirmar', () => {
    render(
      <ItemComparisonTable items={[comparison('PC', 'UN', { unitEquivalence: 'CONFIRMABLE' })]} />,
    );
    expect(screen.queryByRole('checkbox')).toBeNull();
  });
});
