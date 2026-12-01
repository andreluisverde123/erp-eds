import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { ItemComparison } from '../types';
import { UnlinkedItemsDialog } from './unlinked-items-dialog';

const items = [
  {
    status: 'ONLY_IN_INVOICE',
    invoice: { id: 'nf-1', description: 'Linha para pedreiro', quantity: '10', unit: 'UN' },
  },
] as unknown as ItemComparison[];

describe('pergunta dos itens sem ligação', () => {
  it('mostra os itens e só concilia quem confirma', async () => {
    const onConfirm = vi.fn();
    render(<UnlinkedItemsDialog items={items} open onOpenChange={vi.fn()} onConfirm={onConfirm} />);
    expect(screen.getByText(/Linha para pedreiro/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Conciliar assim mesmo' }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it('voltar fecha sem conciliar', async () => {
    const onConfirm = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <UnlinkedItemsDialog items={items} open onOpenChange={onOpenChange} onConfirm={onConfirm} />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Voltar e ligar itens' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
