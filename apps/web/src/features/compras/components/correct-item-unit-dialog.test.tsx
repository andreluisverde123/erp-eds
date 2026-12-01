import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { correctPurchaseOrderItemUnit } from '../api';
import type { PurchaseOrderItem } from '../types';
import { PurchaseOrderItemsTable } from './purchase-order-items-table';

vi.mock('../api', async (original) => ({
  ...(await original<typeof import('../api')>()),
  correctPurchaseOrderItemUnit: vi.fn(),
}));

const ITEM = {
  id: 'item-1',
  description: 'Registro de gaveta',
  unit: 'UN',
  correctableUnits: ['PC'],
  quantity: '10',
  unitPrice: '50',
  totalPrice: '500',
  notes: null,
  purchaseRequestItem: {
    id: 'r',
    quantity: '10',
    unit: 'UN',
    purchaseRequest: { id: 's', code: 'SOL-1' },
  },
} as PurchaseOrderItem;

function renderTable(item: PurchaseOrderItem, canManage: boolean) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <PurchaseOrderItemsTable
          orderId="oc-1"
          items={[item]}
          totalAmount="500"
          canManage={canManage}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const acao = () => screen.queryByRole('button', { name: /Ações do item/ });

describe('Corrigir unidade de medida', () => {
  beforeEach(() => vi.mocked(correctPurchaseOrderItemUnit).mockReset());

  it('não aparece sem permissão nem em item inelegível', () => {
    renderTable(ITEM, false);
    expect(acao()).toBeNull();
    renderTable({ ...ITEM, correctableUnits: [] }, true);
    expect(acao()).toBeNull();
  });

  it('exige motivo e envia só a unidade', async () => {
    vi.mocked(correctPurchaseOrderItemUnit).mockResolvedValue({} as never);
    renderTable(ITEM, true);
    const user = userEvent.setup();
    await user.click(acao()!);
    await user.click(await screen.findByText('Corrigir unidade de medida'));

    const salvar = await screen.findByRole('button', { name: 'Corrigir unidade' });
    expect((salvar as HTMLButtonElement).disabled).toBe(true);
    await user.type(screen.getByLabelText('Motivo da correção'), 'nota veio em peça');
    await user.click(salvar);

    expect(correctPurchaseOrderItemUnit).toHaveBeenCalledWith('oc-1', 'item-1', {
      currentUnit: 'UN',
      unit: 'PC',
      reason: 'nota veio em peça',
    });
  });
});
