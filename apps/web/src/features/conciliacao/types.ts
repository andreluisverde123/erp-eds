export type InboundInvoiceStatus = 'PENDING' | 'RECONCILED' | 'DIVERGENT' | 'CANCELLED';
export type InboundInvoiceSource = 'MANUAL' | 'XML_IMPORT' | 'SEFAZ';
export type PaymentMethod = 'PIX' | 'CREDIT_CARD' | 'CASH' | 'BANK_SLIP';
export type PaymentTerms = 'CASH' | 'NET_30' | 'NET_30_60' | 'NET_30_60_90';

export interface PaginatedResult<T> {
  data: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

interface SupplierRef {
  id: string;
  legalName: string;
  tradeName: string | null;
  document: string;
}

export interface InboundInvoiceItem {
  id: string;
  /// Posição do item na nota — a ordem em que o financeiro confere.
  itemNumber: number | null;
  /// Código no catálogo do EMITENTE, não no nosso.
  code: string | null;
  description: string;
  unit: string | null;
  quantity: string;
  unitPrice: string;
  totalPrice: string;
  ncm: string | null;
  cfop: string | null;
  cst: string | null;
}

/// Nota fiscal recebida. Campos Decimal do Prisma (`totalAmount`, valores dos
/// itens) chegam como string no JSON — nunca number. Parsear com Number()
/// antes de calcular.
///
/// `supplierName`/`supplierDocument` são o que veio NO DOCUMENTO; `supplier` é
/// o cadastro que casou com aquele CNPJ, e é `null` quando o emitente não está
/// cadastrado — caso em que a conciliação não consegue sugerir ordem nenhuma.
export interface InboundInvoice {
  id: string;
  supplierName: string;
  supplierDocument: string;
  supplierId: string | null;
  number: string;
  series: string | null;
  accessKey: string | null;
  issueDate: string;
  totalAmount: string;
  /// Dados que só o documento COMPLETO traz. Nulos enquanto a SEFAZ só
  /// entregou o resumo (ver `hasFullDocument`).
  supplierTradeName: string | null;
  supplierIe: string | null;
  supplierAddress: string | null;
  supplierCity: string | null;
  supplierState: string | null;
  supplierZipCode: string | null;
  productsAmount: string | null;
  freightAmount: string | null;
  discountAmount: string | null;
  icmsAmount: string | null;
  ipiAmount: string | null;
  pisAmount: string | null;
  cofinsAmount: string | null;
  additionalInfo: string | null;
  protocolNumber: string | null;
  /// `false` significa que só o RESUMO chegou: a nota não tem itens ainda, e
  /// a tela precisa dizer isso em vez de mostrar lista vazia como se a nota
  /// não tivesse produtos.
  hasFullDocument: boolean;
  cancelledAt: string | null;
  status: InboundInvoiceStatus;
  source: InboundInvoiceSource;
  xmlPath: string | null;
  pdfPath: string | null;
  purchaseOrderId: string | null;
  invoiceId: string | null;
  reconciledAt: string | null;
  paymentMethod: PaymentMethod | null;
  paymentTerms: PaymentTerms | null;
  notes: string | null;
  createdAt: string;
  supplier: SupplierRef | null;
  purchaseOrder: { id: string; code: string; totalAmount: string } | null;
}

/// Ordem de compra como vem no DETALHE de uma nota já conciliada — completa,
/// não só id/código. É ela que preenche o lado direito da comparação quando
/// não há mais sugestões a buscar.
export interface LinkedPurchaseOrder {
  id: string;
  code: string;
  totalAmount: string;
  issueDate: string;
  supplier: { id: string; legalName: string; tradeName: string | null };
  costCenter: { id: string; code: string; name: string } | null;
  constructionSite: { id: string; code: string; name: string } | null;
  /// Itens da ORDEM, com a origem de cada linha — é o que completa a cadeia
  /// nota → ordem → item → item da solicitação → obra.
  items: {
    description: string;
    quantity: string;
    unit: string;
    unitPrice: string;
    totalPrice: string;
    purchaseRequestItem: {
      id: string;
      quantity: string;
      unit: string;
      purchaseRequest: { id: string; code: string };
    };
  }[];
  purchaseRequest: {
    id: string;
    code: string;
  };
}

export interface InboundInvoiceDetail extends Omit<InboundInvoice, 'purchaseOrder'> {
  purchaseOrder: LinkedPurchaseOrder | null;
  items: InboundInvoiceItem[];
  reconciledBy: { id: string; name: string } | null;
  invoice: { id: string; number: string; status: string } | null;
}

/// Ordem de compra candidata. `score` (0 a 1) combina proximidade de valor e
/// de data; `isPrimary` só vem marcado quando a melhor candidata é claramente
/// melhor que a segunda — em empate técnico nenhuma é sugerida.
/// Resultado de cada verificação. `UNKNOWN` NÃO é falha: é ausência de
/// informação (a nota só trouxe o resumo, a ordem não tem itens, a NF-e não
/// carrega obra). Tratar como divergência seria acusar o que não se sabe.
export type CheckResult = 'MATCH' | 'DIVERGENT' | 'UNKNOWN';

export interface CompatibilityCheck {
  key: 'supplier' | 'amount' | 'items' | 'site' | 'date';
  label: string;
  result: CheckResult;
  detail: string;
}

export type ItemComparisonStatus = 'MATCH' | 'DIVERGENT' | 'ONLY_IN_INVOICE' | 'ONLY_IN_ORDER';

export interface ComparableItem {
  id: string;
  description: string;
  unit: string | null;
  quantity: string;
  unitPrice: string;
  totalPrice: string;
}

export interface ItemComparison {
  status: ItemComparisonStatus;
  invoice: ComparableItem | null;
  order: ComparableItem | null;
  differences: ('quantity' | 'unit' | 'unitPrice' | 'totalPrice')[];
  similarity: number;
  /// `CONFIRMABLE`: as unidades diferem mas contam 1:1 (UN e PC), falta alguém
  /// confirmar. `CONFIRMED`: confirmada, não diverge mais.
  unitEquivalence: 'CONFIRMABLE' | 'CONFIRMED' | null;
  /// Ligado à mão, e não pela descrição.
  manualLink: boolean;
}

export interface UnitEquivalence {
  invoiceItemId: string;
  orderItemId: string;
}

/// `same` liga as duas linhas; sem ele, impede que o sistema as ligue.
export interface ItemLink {
  invoiceItemId: string;
  orderItemId: string;
  same: boolean;
}

/// A conferência lado a lado, calculada no servidor com regras determinísticas
/// — nenhuma inferência, nenhum modelo. Ver `compatibility.util.ts` na API.
export interface CompatibilityReport {
  checks: CompatibilityCheck[];
  items: ItemComparison[];
  matchedItems: number;
  divergentItems: number;
  hasDivergence: boolean;
  itemsComparable: boolean;
  /// Pares desfeitos, de unidade diferente, sem o item certo indicado: bloqueiam.
  undoneUnitConflicts: { invoice: ComparableItem; order: ComparableItem }[];
}

export interface PurchaseOrderSuggestion {
  id: string;
  code: string;
  issueDate: string;
  totalAmount: string;
  reconciledAmount: string;
  openAmount: string;
  supplier: { id: string; legalName: string; tradeName: string | null };
  costCenter: { id: string; code: string; name: string } | null;
  constructionSite: { id: string; code: string; name: string } | null;
  /// Itens da ORDEM — o que foi comprado, com preço negociado.
  items: {
    description: string;
    quantity: string;
    unit: string;
    unitPrice: string;
    totalPrice: string;
  }[];
  /// Ausente numa nota JÁ conciliada: ali não há comparação a fazer, o
  /// vínculo está fechado. Só as candidatas de uma nota pendente trazem.
  compatibility?: CompatibilityReport;
  score: number;
  amountDifference: string;
  daysApart: number;
  withinTolerance: boolean;
  isPrimary: boolean;
}

export interface InboundInvoiceQuery {
  page?: number;
  limit?: number;
  search?: string;
  supplierId?: string;
  status?: InboundInvoiceStatus;
  dateFrom?: string;
  dateTo?: string;
  amountMin?: number;
  amountMax?: number;
}

export interface InboundInvoiceItemInput {
  description: string;
  unit?: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

export interface InboundInvoiceInput {
  supplierName: string;
  supplierDocument: string;
  number: string;
  series?: string;
  accessKey?: string;
  issueDate: string;
  totalAmount: number;
  items?: InboundInvoiceItemInput[];
}

/// Ordem de compra em aberto, para escolha MANUAL — sem filtro de fornecedor.
/// Diferente de `PurchaseOrderSuggestion`, que é o que o sistema recomenda.
export interface OpenPurchaseOrder {
  id: string;
  code: string;
  issueDate: string;
  totalAmount: string;
  reconciledAmount: string;
  openAmount: string;
  supplier: { id: string; legalName: string; tradeName: string | null };
  costCenter: { id: string; code: string; name: string } | null;
  constructionSite: { id: string; code: string; name: string } | null;
}

export interface CostCenterOption {
  id: string;
  code: string;
  name: string;
  constructionSite: { id: string; code: string; name: string } | null;
}

export interface ReconcileInput {
  /// Ausente na compra de balcão, que não tem ordem.
  purchaseOrderId?: string;
  /// Obrigatório quando não há ordem de compra: é ele que diz a que a despesa
  /// pertence.
  costCenterId?: string;
  paymentMethod: PaymentMethod;
  paymentTerms: PaymentTerms;
  dueDate?: string;
  notes?: string;
  /// Só é enviado depois que o usuário confirmou a divergência na tela. A API
  /// recusa a conciliação divergente sem este aceite.
  acceptDivergence?: boolean;
  unitEquivalences?: UnitEquivalence[];
  itemLinks?: ItemLink[];
}
