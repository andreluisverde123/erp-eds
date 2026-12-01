import { useMutation, useQueryClient } from '@tanstack/react-query';

import {
  cancelPurchaseOrder,
  correctPurchaseOrderItemUnit,
  createPurchaseOrder,
  deletePurchaseOrder,
} from '../api';
import type { CorrectItemUnitInput, PurchaseOrderInput } from '../types';

export function useCreatePurchaseOrder() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: PurchaseOrderInput) => createPurchaseOrder(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      // A solicitação de origem passa a ter uma ordem vinculada.
      queryClient.invalidateQueries({ queryKey: ['purchase-requests'] });
    },
  });
}

export function useCorrectItemUnit(orderId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ itemId, input }: { itemId: string; input: CorrectItemUnitInput }) =>
      correctPurchaseOrderItemUnit(orderId, itemId, input),
    // Também na recusa: ela costuma significar que a ordem mudou por baixo.
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      // A conferência da nota compara com a unidade da ordem.
      queryClient.invalidateQueries({ queryKey: ['inbound-invoices'] });
      queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
    },
  });
}

export function useCancelPurchaseOrder() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => cancelPurchaseOrder(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      // A solicitação de origem mostra a situação da compra: cancelar a ordem
      // muda o que ela exibe.
      queryClient.invalidateQueries({ queryKey: ['purchase-requests'] });
      // Cancelamento em cascata: a nota e as contas a pagar em aberto da ordem
      // também mudam de situação.
      queryClient.invalidateQueries({ queryKey: ['inbound-invoices'] });
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
      queryClient.invalidateQueries({ queryKey: ['account-payables'] });
    },
  });
}

export function useDeletePurchaseOrder() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => deletePurchaseOrder(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      // Excluir a ordem DEVOLVE o saldo dela à solicitação — os itens voltam a
      // ser compráveis. Sem esta invalidação a tela continuaria mostrando o
      // pendente antigo até alguém recarregar, e o botão de nova ordem seguiria
      // escondido numa solicitação que voltou a ter o que comprar.
      queryClient.invalidateQueries({ queryKey: ['purchase-requests'] });
    },
  });
}
