import type { Prisma } from '../../../generated/prisma/client';
import {
  descriptionSimilarity,
  DESCRIPTION_SIMILARITY_THRESHOLD,
} from '../../conciliacao/inbound-invoices/compatibility.util';

export interface UnitCorrectionContext {
  orderStatus: string;
  /// Notas recebidas vinculadas à ordem.
  inboundInvoices: {
    id: string;
    status: string;
    invoiceId: string | null;
    items: { description: string }[];
  }[];
  /// Notas do financeiro vinculadas à ordem (as da conciliação inclusive).
  invoices: { id: string; status: string }[];
  /// Itens ligados à mão a uma nota conciliada (ver `manuallyLinkedItems`).
  linkedItems: LinkedItem[];
}

export interface LinkedItem {
  inboundInvoiceId: string;
  orderItemId: string;
  orderDescription: string;
}

/// Extrai da auditoria das conciliações os itens ligados à mão. É o único lugar
/// onde a ligação existe: a nota se vincula à ordem, não ao item, e por nome um
/// item ligado à mão pareceria nunca ter recebido nota.
export function manuallyLinkedItems(
  logs: { entityId: string; changes: Prisma.JsonValue }[],
): LinkedItem[] {
  return logs.flatMap(({ entityId, changes }) => {
    const links = (changes as { itemLinks?: unknown } | null)?.itemLinks;
    if (!Array.isArray(links)) return [];
    return (links as (LinkedItem & { same: boolean })[])
      .filter((link) => link.same)
      .map(({ orderItemId, orderDescription }) => ({
        inboundInvoiceId: entityId,
        orderItemId,
        orderDescription,
      }));
  });
}

/// Por que a unidade deste item NÃO pode ser corrigida, ou `null` se pode.
///
/// A conciliação vincula a nota à ORDEM, não ao item. Para não travar a ordem
/// inteira por causa de uma entrega parcial, o item é dado como conciliado
/// quando alguma linha da nota casa com ele pelo critério da própria
/// conciliação — e, na dúvida (nota sem linhas, ou lançada por fora), bloqueia.
export function unitCorrectionBlock(
  item: { id: string; description: string },
  context: UnitCorrectionContext,
): string | null {
  if (context.orderStatus === 'CANCELLED') {
    return 'A ordem de compra está cancelada.';
  }
  if (context.orderStatus === 'RECEIVED') {
    return 'A ordem de compra já foi recebida.';
  }

  const ativas = context.inboundInvoices.filter((nota) => nota.status !== 'CANCELLED');
  const conciliado = ativas.some(
    (nota) =>
      nota.items.length === 0 ||
      // Pela descrição também: editar a ordem pode recriar a linha com outro id.
      context.linkedItems.some(
        (link) =>
          link.inboundInvoiceId === nota.id &&
          (link.orderItemId === item.id || link.orderDescription === item.description),
      ) ||
      nota.items.some(
        (linha) =>
          descriptionSimilarity(item.description, linha.description) >=
          DESCRIPTION_SIMILARITY_THRESHOLD,
      ),
  );
  if (conciliado) {
    return 'Este item já tem nota fiscal conciliada.';
  }

  const daConciliacao = new Set(ativas.map((nota) => nota.invoiceId));
  const avulsa = context.invoices.some(
    (nota) => nota.status !== 'CANCELLED' && !daConciliacao.has(nota.id),
  );
  return avulsa ? 'A ordem já tem nota fiscal lançada no Financeiro.' : null;
}
