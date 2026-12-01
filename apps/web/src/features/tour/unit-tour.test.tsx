import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { UnitTour } from './unit-tour';

let user: { id: string; permissions: string[] } | null = null;
vi.mock('@/features/auth/context', () => ({ useAuth: () => ({ user }) }));

function Path() {
  return <output>{useLocation().pathname}</output>;
}
const open = (permissions: string[], id = 'u1') => {
  user = { id, permissions };
  return render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <UnitTour />
      <Path />
    </MemoryRouter>,
  );
};
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));

describe('tour da unidade de medida', () => {
  beforeEach(() => window.localStorage.clear());

  it('quem faz as duas coisas vê os três passos e termina na Conciliação', async () => {
    open(['conciliacao.manage', 'compras.manage']);
    expect(screen.getByText(/1 de 3/)).toBeTruthy();
    await click('Próximo');
    await click('Próximo');
    expect(screen.getByText(/Corrija sem emitir outra/)).toBeTruthy();
    await click('Ir para a Conciliação');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('/financeiro/conciliacao')).toBeTruthy();
  });

  it('o aprendiz não vê a correção da ordem de compra', () => {
    open(['conciliacao.view', 'conciliacao.manage', 'compras.view']);
    expect(screen.getByText(/1 de 2/)).toBeTruthy();
  });

  it('Compras vê só a correção e vai para as ordens', async () => {
    open(['compras.manage']);
    await click('Ir para Ordens de Compra');
    expect(screen.getByText('/compras/ordens-de-compra')).toBeTruthy();
  });

  it('quem só consulta não vê o tour', () => {
    open(['conciliacao.view', 'compras.view']);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it.each(['Pular', 'Fechar'])(
    '%s: não volta para ele, mas aparece para outro usuário',
    async (botao) => {
      const primeira = open(['compras.manage', 'conciliacao.manage']);
      await click(botao);
      primeira.unmount();

      const segunda = open(['compras.manage', 'conciliacao.manage']);
      expect(screen.queryByRole('dialog')).toBeNull();
      segunda.unmount();

      open(['compras.manage', 'conciliacao.manage'], 'u2');
      expect(screen.getByRole('dialog')).toBeTruthy();
    },
  );

  it('armazenamento bloqueado não quebra a tela', async () => {
    vi.spyOn(window.localStorage, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    open(['compras.manage']);
    await click('Pular');
    expect(screen.queryByRole('dialog')).toBeNull();
    vi.restoreAllMocks();
  });
});
