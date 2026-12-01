import { AlertTriangle, CheckCircle2, MinusCircle } from 'lucide-react';
import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  cn,
} from '@repo/ui';

import { formatAmount, formatQuantity } from '../format';
import type {
  ComparableItem,
  ItemComparison,
  ItemComparisonStatus,
  ItemLink,
  UnitEquivalence,
} from '../types';

const STATUS_LABEL: Record<ItemComparisonStatus, string> = {
  MATCH: 'Compatível',
  DIVERGENT: 'Divergência',
  ONLY_IN_INVOICE: 'Só na nota',
  ONLY_IN_ORDER: 'Só na ordem',
};

function StatusIcon({ status }: { status: ItemComparisonStatus }) {
  if (status === 'MATCH') return <CheckCircle2 className="size-4 shrink-0 text-success" />;
  if (status === 'DIVERGENT') return <AlertTriangle className="size-4 shrink-0 text-destructive" />;
  return <MinusCircle className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />;
}

/// Uma célula com os dois lados: em cima o que a nota diz, embaixo o que a
/// ordem pediu. O valor divergente fica destacado.
function SideBySide({
  invoice,
  order,
  render,
  diverges,
}: {
  invoice: ComparableItem | null;
  order: ComparableItem | null;
  render: (item: ComparableItem) => string;
  diverges: boolean;
}) {
  return (
    <div className="flex flex-col gap-0.5 text-xs tabular-nums">
      <span className={cn(diverges ? 'font-medium text-destructive' : 'text-foreground')}>
        {invoice ? render(invoice) : '—'}
      </span>
      <span className="text-muted-foreground">{order ? render(order) : '—'}</span>
    </div>
  );
}

/// Comparação linha a linha entre a nota e a ordem.
///
/// O casamento das linhas é feito no servidor por semelhança de descrição
/// (determinística, sem IA). Aqui só se mostra o resultado — inclusive o que
/// NÃO casou, que é a informação que mais importa: material cobrado sem
/// pedido, e pedido que não veio.
export function ItemComparisonTable({
  items,
  equivalences = [],
  onEquivalenceChange,
  onLinkChange,
}: {
  items: ItemComparison[];
  equivalences?: UnitEquivalence[];
  /// Ausente numa nota já conciliada: ali não há o que confirmar.
  onEquivalenceChange?: (pair: UnitEquivalence, confirmed: boolean) => void;
  /// Ausente numa nota já conciliada, como acima.
  onLinkChange?: (link: ItemLink, active: boolean) => void;
}) {
  if (items.length === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between">
        <span className="text-xs font-medium text-muted-foreground">Itens</span>
        <span className="text-[10px] text-muted-foreground">
          linha de cima: nota · linha de baixo: ordem
        </span>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Descrição</TableHead>
            <TableHead className="text-right">Qtd.</TableHead>
            <TableHead className="text-right">Unit.</TableHead>
            <TableHead className="text-right">Total</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((comparison, index) => {
            const principal = comparison.order ?? comparison.invoice!;
            const diverge = (campo: ItemComparison['differences'][number]) =>
              comparison.differences.includes(campo);

            return (
              <TableRow key={`${principal.description}-${index}`}>
                <TableCell>
                  <div className="flex items-start gap-2">
                    <StatusIcon status={comparison.status} />
                    <div className="flex flex-col gap-0.5">
                      <span className="text-sm text-foreground">{principal.description}</span>
                      <span className="text-[10px] text-muted-foreground">
                        {STATUS_LABEL[comparison.status]}
                        {comparison.invoice &&
                          comparison.order &&
                          comparison.invoice.description !== comparison.order.description && (
                            <> · nota: “{comparison.invoice.description}”</>
                          )}
                      </span>
                      <UnitResolution
                        comparison={comparison}
                        equivalences={equivalences}
                        onChange={onEquivalenceChange}
                      />
                      <LinkResolution
                        comparison={comparison}
                        items={items}
                        onChange={onLinkChange}
                      />
                    </div>
                  </div>
                </TableCell>
                <TableCell className="text-right">
                  <SideBySide
                    invoice={comparison.invoice}
                    order={comparison.order}
                    diverges={diverge('quantity') || diverge('unit')}
                    render={(item) => `${formatQuantity(item.quantity)} ${item.unit ?? ''}`.trim()}
                  />
                </TableCell>
                <TableCell className="text-right">
                  <SideBySide
                    invoice={comparison.invoice}
                    order={comparison.order}
                    diverges={diverge('unitPrice')}
                    render={(item) => formatAmount(item.unitPrice)}
                  />
                </TableCell>
                <TableCell className="text-right">
                  <SideBySide
                    invoice={comparison.invoice}
                    order={comparison.order}
                    diverges={diverge('totalPrice')}
                    render={(item) => formatAmount(item.totalPrice)}
                  />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

/// O que fazer com a unidade divergente: confirmar, quando é UN e PC, ou saber
/// por que está bloqueada. As demais divergências da linha não mudam com isto.
function UnitResolution({
  comparison,
  equivalences,
  onChange,
}: {
  comparison: ItemComparison;
  equivalences: UnitEquivalence[];
  onChange?: (pair: UnitEquivalence, confirmed: boolean) => void;
}) {
  const { invoice, order, unitEquivalence } = comparison;
  if (!onChange || !invoice || !order) return null;

  if (unitEquivalence) {
    return (
      <label className="flex items-start gap-2 text-xs text-foreground max-w-44 whitespace-normal">
        <input
          type="checkbox"
          className="size-4 shrink-0 accent-primary"
          checked={equivalences.some(
            (par) => par.invoiceItemId === invoice.id && par.orderItemId === order.id,
          )}
          onChange={(event) =>
            onChange({ invoiceItemId: invoice.id, orderItemId: order.id }, event.target.checked)
          }
        />
        Confirmo que 1 {invoice.unit} equivale a 1 {order.unit} neste item
      </label>
    );
  }

  if (!comparison.differences.includes('unit')) return null;
  return (
    <span className="text-xs text-destructive max-w-44 whitespace-normal">
      {invoice.unit} e {order.unit} exigem conversão de quantidade: não é possível conciliar.
    </span>
  );
}

/// Ligar à mão o que a descrição não ligou, ou desfazer uma ligação errada.
/// Ligadas, as linhas passam pela MESMA conferência de quantidade, unidade e
/// preço: a ligação só substitui o nome.
function LinkResolution({
  comparison,
  items,
  onChange,
}: {
  comparison: ItemComparison;
  items: ItemComparison[];
  onChange?: (link: ItemLink, active: boolean) => void;
}) {
  const { invoice, order, manualLink } = comparison;
  if (!onChange || !order) return null;

  if (invoice) {
    const pair = { invoiceItemId: invoice.id, orderItemId: order.id };
    return (
      <>
        {manualLink && <span className="text-xs text-foreground">Ligado à mão</span>}
        <Button
          type="button"
          variant="link"
          size="sm"
          className="h-auto w-fit p-0 text-xs"
          onClick={() =>
            manualLink
              ? onChange({ ...pair, same: true }, false)
              : onChange({ ...pair, same: false }, true)
          }
        >
          {manualLink ? 'Desfazer ligação' : 'Não é o mesmo item'}
        </Button>
      </>
    );
  }

  const soltas = items.filter((item) => item.status === 'ONLY_IN_INVOICE');
  if (soltas.length === 0) return null;
  return (
    <Select
      value=""
      onValueChange={(invoiceItemId) =>
        onChange({ invoiceItemId, orderItemId: order.id, same: true }, true)
      }
    >
      <SelectTrigger
        className="h-8 w-44 text-xs"
        aria-label={`Qual item da nota é ${order.description}`}
      >
        <SelectValue placeholder="É o mesmo item que…" />
      </SelectTrigger>
      <SelectContent>
        {soltas.map(({ invoice: linha }) => (
          <SelectItem key={linha!.id} value={linha!.id}>
            {linha!.description} · {formatQuantity(linha!.quantity)} {linha!.unit ?? ''}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
