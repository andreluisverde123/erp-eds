import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ConciliacaoDetailPage } from './conciliacao-detail-page';

const mocks = vi.hoisted(() => ({ reconcile: vi.fn(), items: [] as unknown[] }));

vi.mock('@/features/conciliacao/components/invoice-panel', () => ({ InvoicePanel: () => null }));
vi.mock('@/features/conciliacao/components/purchase-order-panel', () => ({
  PurchaseOrderPanel: () => null,
}));
vi.mock('@/features/conciliacao/components/reconcile-form', () => ({ ReconcileForm: () => null }));
vi.mock('@/features/conciliacao/reconcile-form-schema', async () => {
  const { z } = await import('zod');
  return {
    RECONCILE_FORM_DEFAULTS: { purchaseOrderId: 'oc' },
    reconcileFormSchema: z.object({ purchaseOrderId: z.string() }),
  };
});
vi.mock('@/features/conciliacao/hooks/use-inbound-invoice-mutations', () => ({
  useReconcileInboundInvoice: () => ({ mutateAsync: mocks.reconcile, isPending: false }),
}));
vi.mock('@/features/conciliacao/hooks/use-inbound-invoices', () => ({
  useInboundInvoice: () => ({
    data: { id: 'nf', number: '1', supplierName: 'F', totalAmount: '50', status: 'PENDING' },
  }),
  usePurchaseOrderSuggestions: () => ({
    data: [{ id: 'oc', openAmount: '50', isPrimary: true, compatibility: { items: mocks.items } }],
  }),
  useOpenPurchaseOrders: () => ({ data: [] }),
  useCostCenters: () => ({ data: [] }),
  useManualOrderComparison: () => ({ isFetching: false, isError: false }),
}));

const line = { id: 'nf-1', description: 'Linha para pedreiro', quantity: '10', unit: 'UN' };

async function submit() {
  render(
    <MemoryRouter initialEntries={['/n/nf']}>
      <Routes>
        <Route path="/n/:id" element={<ConciliacaoDetailPage />} />
        <Route path="*" element={null} />
      </Routes>
    </MemoryRouter>,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Confirmar conciliação' }));
}

describe('conciliar com item da nota sem ligação', () => {
  beforeEach(() => {
    mocks.reconcile.mockReset().mockResolvedValue({});
    mocks.items = [{ status: 'ONLY_IN_INVOICE', invoice: line, order: null, differences: [] }];
  });

  it('pergunta antes e só envia depois do sim', async () => {
    await submit();
    await screen.findByText('Conciliar com itens sem ligação?');
    expect(mocks.reconcile).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Conciliar assim mesmo' }));
    await waitFor(() => expect(mocks.reconcile).toHaveBeenCalledOnce());
  });

  it('voltar não concilia e a pergunta se repete no próximo envio', async () => {
    await submit();
    await userEvent.click(await screen.findByRole('button', { name: 'Voltar e ligar itens' }));
    expect(mocks.reconcile).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar conciliação' }));
    await screen.findByText('Conciliar com itens sem ligação?');
  });

  it('com tudo ligado, ou só falta de entrega da ordem, não pergunta', async () => {
    mocks.items = [
      { status: 'MATCH', invoice: line, order: line, differences: [] },
      { status: 'ONLY_IN_ORDER', invoice: null, order: line, differences: [] },
    ];
    await submit();
    await waitFor(() => expect(mocks.reconcile).toHaveBeenCalledOnce());
  });
});
