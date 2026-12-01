import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
} from '@repo/ui';

import type { ItemComparison } from '../types';

interface UnlinkedItemsDialogProps {
  items: ItemComparison[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}

/// Pergunta, e não bloqueio: frete e item extra são legítimos, mas quem concilia
/// precisa saber que a unidade desses itens não foi conferida.
export function UnlinkedItemsDialog({
  items,
  open,
  onOpenChange,
  onConfirm,
}: UnlinkedItemsDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Conciliar com itens sem ligação?</AlertDialogTitle>
          <AlertDialogDescription>
            Estes itens da nota não foram ligados a nenhum item da ordem. A unidade, a quantidade e
            o preço deles não foram conferidos. Se algum é o mesmo produto com outro nome, volte e
            ligue os itens.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="max-h-48 list-disc overflow-y-auto pl-5 text-sm break-words">
          {items.map((item) => (
            <li key={item.invoice?.id}>
              {item.invoice?.description} ({item.invoice?.quantity} {item.invoice?.unit})
            </li>
          ))}
        </ul>
        <AlertDialogFooter>
          <AlertDialogCancel>Voltar e ligar itens</AlertDialogCancel>
          <Button onClick={onConfirm}>Conciliar assim mesmo</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
