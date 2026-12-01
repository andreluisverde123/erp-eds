import { useState, type ReactNode } from 'react';
import { ArrowRight, MoreHorizontal, Ruler } from 'lucide-react';
import { useNavigate } from 'react-router';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@repo/ui';

import { useAuth } from '@/features/auth/context';

/// Trocar a versão faz o tour reaparecer para todo mundo.
const STORAGE_PREFIX = 'eds:tour:unidade-de-medida:v1';

/// Por USUÁRIO, e não só por navegador: no computador compartilhado do
/// escritório, um já ter visto não pode esconder o tour do outro.
const tourStorageKey = (userId: string) => `${STORAGE_PREFIX}:${userId}`;

// Navegador com armazenamento bloqueado não pode derrubar o sistema inteiro por
// causa de um tour: no pior caso ele aparece de novo.
function wasSeen(key: string): boolean {
  try {
    return window.localStorage.getItem(key) !== null;
  } catch {
    return false;
  }
}

function markSeen(key: string) {
  try {
    window.localStorage.setItem(key, new Date().toISOString());
  } catch {
    // Sem onde guardar.
  }
}

interface Step {
  title: string;
  description: string;
  example: ReactNode;
}

const CONFIRM_STEPS: Step[] = [
  {
    title: 'Unidade diferente agora bloqueia a conciliação',
    description:
      'Quando a nota e a ordem de compra trazem unidades diferentes, o item fica marcado e a conciliação só segue depois de resolvido. Variações da mesma unidade, como UN, UND e UNIDADE, passam direto.',
    example: <ComparisonExample />,
  },
  {
    title: 'Unidade e peça: confirme no próprio item',
    description:
      'Se 1 peça é 1 unidade naquele produto, marque a confirmação e a nota é conferida de novo na hora. Olhe a nota antes: alguns fornecedores usam PC para pacote. Caixa, saco e outras que exigem conversão continuam bloqueadas.',
    example: <ComparisonExample confirmed />,
  },
];

const CORRECT_STEP: Step = {
  title: 'Unidade errada na ordem? Corrija sem emitir outra',
  description:
    'Em Ordens de Compra, abra os itens da ordem e use os três pontos ao lado da unidade. Informe o motivo: número, quantidades e valores não mudam. Vale entre unidade e peça, em itens ainda não conciliados.',
  example: (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex items-center justify-between gap-3">
        <span className="text-foreground">Registro de gaveta</span>
        <span className="inline-flex items-center gap-2 text-muted-foreground">
          10 UN <MoreHorizontal className="size-4" />
        </span>
      </div>
      <div className="flex items-center gap-2 self-end rounded-md border border-border bg-background px-3 py-2 shadow-sm">
        <Ruler className="size-4 text-muted-foreground" />
        Corrigir unidade de medida
      </div>
    </div>
  ),
};

function ComparisonExample({ confirmed = false }: { confirmed?: boolean }) {
  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-foreground">Registro de gaveta</span>
          <span className={confirmed ? 'text-muted-foreground' : 'text-destructive'}>
            Nota: 10 PEÇA
          </span>
          <span className="text-muted-foreground">Ordem: 10 UNIDADE</span>
        </div>
        <Badge variant={confirmed ? 'success' : 'destructive'}>
          {confirmed ? 'Compatível' : 'Divergência'}
        </Badge>
      </div>
      {confirmed && (
        <span className="flex items-center gap-2 text-foreground">
          <input type="checkbox" className="size-4 accent-primary" checked readOnly tabIndex={-1} />
          Confirmo que 1 PEÇA equivale a 1 UNIDADE
        </span>
      )}
    </div>
  );
}

/// Tour de primeira vez da unidade de medida na conciliação e na OC. Só mostra
/// os passos do que a pessoa pode fazer; quem não pode nenhum não vê o tour.
export function UnitTour() {
  const { user } = useAuth();
  if (!user) return null;

  const reconciles = user.permissions.includes('conciliacao.manage');
  const corrects = user.permissions.includes('compras.manage');
  if (!reconciles && !corrects) return null;

  return (
    <Tour
      key={user.id}
      storageKey={tourStorageKey(user.id)}
      steps={[...(reconciles ? CONFIRM_STEPS : []), ...(corrects ? [CORRECT_STEP] : [])]}
      target={
        reconciles
          ? { path: '/financeiro/conciliacao', label: 'Ir para a Conciliação' }
          : { path: '/compras/ordens-de-compra', label: 'Ir para Ordens de Compra' }
      }
    />
  );
}

function Tour({
  storageKey,
  steps,
  target,
}: {
  storageKey: string;
  steps: Step[];
  target: { path: string; label: string };
}) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(() => !wasSeen(storageKey));
  const [index, setIndex] = useState(0);

  const step = steps[index]!;
  const isLast = index === steps.length - 1;

  function close() {
    markSeen(storageKey);
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      {/* Clicar fora não fecha: é fácil de fazer sem querer, e o tour não volta. */}
      <DialogContent onInteractOutside={(event) => event.preventDefault()}>
        <DialogHeader>
          <span className="text-xs text-muted-foreground">
            Novidade{steps.length > 1 && ` · ${index + 1} de ${steps.length}`}
          </span>
          <DialogTitle>{step.title}</DialogTitle>
          <DialogDescription>{step.description}</DialogDescription>
        </DialogHeader>

        <div aria-hidden className="rounded-md border border-border bg-muted/40 p-4">
          {step.example}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {index > 0 ? (
            <Button variant="outline" onClick={() => setIndex(index - 1)}>
              Voltar
            </Button>
          ) : (
            <Button variant="outline" onClick={close}>
              Pular
            </Button>
          )}
          {isLast ? (
            <Button
              onClick={() => {
                close();
                navigate(target.path);
              }}
            >
              {target.label}
              <ArrowRight />
            </Button>
          ) : (
            <Button onClick={() => setIndex(index + 1)}>Próximo</Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
