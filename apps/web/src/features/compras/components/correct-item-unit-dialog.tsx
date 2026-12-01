import { useState } from 'react';
import {
  Alert,
  AlertTitle,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@repo/ui';

import { ApiError } from '@/lib/api-client';
import { MEASUREMENT_UNITS } from '@/lib/measurement-units';

import { useCorrectItemUnit } from '../hooks/use-purchase-order-mutations';
import type { PurchaseOrderItem } from '../types';

const MIN_REASON = 5;

/// Corrige a unidade de um item de ordem já emitida. Só oferece o que a API
/// aceita (`correctableUnits`): trocar por caixa ou saco mudaria a compra.
export function CorrectItemUnitDialog({
  orderId,
  item,
  onClose,
}: {
  orderId: string;
  item: PurchaseOrderItem | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={Boolean(item)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {item && <Body key={item.id} orderId={orderId} item={item} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function Body({
  orderId,
  item,
  onClose,
}: {
  orderId: string;
  item: PurchaseOrderItem;
  onClose: () => void;
}) {
  const mutation = useCorrectItemUnit(orderId);
  const [unit, setUnit] = useState(
    item.correctableUnits.length === 1 ? (item.correctableUnits[0] ?? '') : '',
  );
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const canSubmit = unit !== '' && reason.trim().length >= MIN_REASON && !mutation.isPending;

  async function submit() {
    setError(null);
    try {
      await mutation.mutateAsync({
        itemId: item.id,
        input: { currentUnit: item.unit, unit, reason: reason.trim() },
      });
      onClose();
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : 'Não foi possível corrigir a unidade. Tente novamente.',
      );
    }
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSubmit) void submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>Corrigir unidade de medida</DialogTitle>
        <DialogDescription>
          Número, quantidades e valores da ordem não mudam. A correção fica registrada na auditoria.
        </DialogDescription>
      </DialogHeader>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>{error}</AlertTitle>
        </Alert>
      )}

      <div className="flex flex-col gap-1">
        <span className="text-xs text-muted-foreground">Produto</span>
        <span className="text-sm text-foreground">{item.description}</span>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">Unidade atual</span>
          <span className="text-sm text-foreground">{item.unit}</span>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="correct-unit">Nova unidade</Label>
          <Select value={unit || undefined} onValueChange={setUnit}>
            <SelectTrigger id="correct-unit">
              <SelectValue placeholder="Selecione" />
            </SelectTrigger>
            <SelectContent>
              {MEASUREMENT_UNITS.filter((option) =>
                item.correctableUnits.includes(option.code),
              ).map((option) => (
                <SelectItem key={option.code} value={option.code}>
                  {option.code} — {option.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="correct-unit-reason">Motivo da correção</Label>
        <Textarea
          id="correct-unit-reason"
          rows={3}
          maxLength={500}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Ex.: a nota do fornecedor veio em peça"
        />
      </div>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" disabled={!canSubmit}>
          {mutation.isPending ? 'Salvando...' : 'Corrigir unidade'}
        </Button>
      </div>
    </form>
  );
}
