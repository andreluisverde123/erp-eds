import {
  descriptionSimilarity,
  DESCRIPTION_SIMILARITY_THRESHOLD,
} from '../../conciliacao/inbound-invoices/compatibility.util';

export interface UnitCorrectionContext {
  orderStatus: string;
  /// Notas recebidas vinculadas à ordem.
  inboundInvoices: {
    status: string;
    invoiceId: string | null;
    items: { description: string }[];
  }[];
  /// Notas do financeiro vinculadas à ordem (as da conciliação inclusive).
  invoices: { id: string; status: string }[];
}

/// Por que a unidade deste item NÃO pode ser corrigida, ou `null` se pode.
///
/// A conciliação vincula a nota à ORDEM, não ao item. Para não travar a ordem
/// inteira por causa de uma entrega parcial, o item é dado como conciliado
/// quando alguma linha da nota casa com ele pelo critério da própria
/// conciliação — e, na dúvida (nota sem linhas, ou lançada por fora), bloqueia.
export function unitCorrectionBlock(
  item: { description: string },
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
