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

describe('ligação de itens à mão', () => {
  const par = { invoiceItemId: 'nf-1', orderItemId: 'oc-1' };
  const casado = comparison('UN', 'UN', { status: 'MATCH', differences: [] });
  const soltos = [
    { ...casado, status: 'ONLY_IN_ORDER', invoice: null },
    { ...casado, status: 'ONLY_IN_INVOICE', order: null },
  ] as ItemComparison[];

  it('item só na ordem oferece as linhas soltas da nota', async () => {
    const onLink = vi.fn();
    render(<ItemComparisonTable items={soltos} onLinkChange={onLink} />);
    // Pelo teclado: o jsdom não tem captura de ponteiro, que o Radix usa no clique.
    screen.getByRole('combobox', { name: /Qual item da nota/ }).focus();
    await userEvent.keyboard('{Enter}');
    (await screen.findByRole('option', { name: /Registro · 10/ })).focus();
    await userEvent.keyboard('{Enter}');
    expect(onLink).toHaveBeenCalledWith({ ...par, same: true }, true);
  });

  it('ligação do sistema pode ser desfeita; a manual volta ao que era', async () => {
    const onLink = vi.fn();
    const { rerender } = render(<ItemComparisonTable items={[casado]} onLinkChange={onLink} />);
    await userEvent.click(screen.getByRole('button', { name: 'Não é o mesmo item' }));
    expect(onLink).toHaveBeenLastCalledWith({ ...par, same: false }, true);

    rerender(
      <ItemComparisonTable items={[{ ...casado, manualLink: true }]} onLinkChange={onLink} />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Desfazer ligação' }));
    expect(onLink).toHaveBeenLastCalledWith({ ...par, same: true }, false);
  });

  it('nota já conciliada não oferece ligação', () => {
    render(<ItemComparisonTable items={[casado, ...soltos]} />);
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
