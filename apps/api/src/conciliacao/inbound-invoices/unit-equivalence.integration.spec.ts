import { randomUUID } from 'node:crypto';

import { Logger } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from '../../../generated/prisma/client';
import { createAuditExtension } from '../../common/prisma/audit-extension';
import { AuditLoggerService } from '../../common/services/audit-logger.service';
import { FulfillmentService } from '../../compras/fulfillment.service';
import { PurchaseOrdersService } from '../../compras/purchase-orders/purchase-orders.service';
import type { PrismaService } from '../../prisma/prisma.service';
import type { StorageService } from '../../storage/storage.module';
import { InboundInvoicesService } from './inbound-invoices.service';

/// Trava, rollback e isolamento só se provam num Postgres de verdade.
/// Roda com `TEST_DATABASE_URL` apontando para um banco LOCAL descartável já
/// migrado; sem a variável a suíte é pulada.
const url = process.env.TEST_DATABASE_URL;
const local = url && ['localhost', '127.0.0.1'].includes(new URL(url).hostname);

(local ? describe : describe.skip)('unidade de medida: OC x conciliação (Postgres)', () => {
  let db: PrismaClient;
  let invoices: InboundInvoicesService;
  let orders: PurchaseOrdersService;
  let audit: AuditLoggerService;
  const PAY = { paymentMethod: 'PIX' as const, paymentTerms: 'NET_30_60' as const };

  beforeAll(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
    const prisma = db.$extends(createAuditExtension(db)) as unknown as PrismaService;
    audit = new AuditLoggerService(prisma);
    invoices = new InboundInvoicesService(prisma, audit);
    orders = new PurchaseOrdersService(
      prisma,
      new FulfillmentService(prisma),
      audit,
      {} as StorageService,
    );
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => db?.$disconnect());

  type Line = [description: string, unit: string, quantity: number, price: number];
  const REGISTRO: Line = ['Registro de gaveta 3/4', 'UNIDADE', 10, 50];
  const CIMENTO: Line = ['Cimento CP-II saco 50kg', 'SC', 10, 30];

  async function scenario(orderLines: Line[]) {
    const key = randomUUID();
    const company = await db.company.create({ data: { slug: key, legalName: 'Teste' } });
    const companyId = company.id;
    const user = await db.user.create({
      data: { companyId, name: 'Comprador', email: `${key}@t.local`, passwordHash: 'x' },
    });
    const supplier = await db.supplier.create({
      data: { companyId, legalName: 'Fornecedor', document: '12345678000190' },
    });
    const site = await db.constructionSite.create({
      data: { companyId, code: 'OB-1', name: 'Obra' },
    });
    const request = await db.purchaseRequest.create({
      data: {
        companyId,
        constructionSiteId: site.id,
        requestedById: user.id,
        code: 'SOL-1',
        status: 'APPROVED',
        items: {
          create: orderLines.map(([description, unit, quantity]) => ({
            description,
            unit,
            quantity,
          })),
        },
      },
      include: { items: true },
    });
    const total = orderLines.reduce((sum, line) => sum + line[2] * line[3], 0);
    const order = await db.purchaseOrder.create({
      data: {
        companyId,
        purchaseRequestId: request.id,
        supplierId: supplier.id,
        constructionSiteId: site.id,
        code: 'OC-0001',
        status: 'ISSUED',
        totalAmount: total,
        issueDate: new Date('2026-11-01'),
        items: {
          create: orderLines.map(([description, unit, quantity, unitPrice]) => ({
            purchaseRequestItemId: request.items.find((i) => i.description === description)!.id,
            description,
            unit,
            quantity,
            unitPrice,
            totalPrice: quantity * unitPrice,
          })),
        },
      },
      include: { items: true },
    });
    const addInvoice = (number: string, lines: Line[]) =>
      db.inboundInvoice.create({
        data: {
          companyId,
          supplierName: 'Fornecedor',
          supplierDocument: '12345678000190',
          supplierId: supplier.id,
          number,
          series: '1',
          issueDate: new Date('2026-11-05'),
          totalAmount: lines.reduce((sum, line) => sum + line[2] * line[3], 0),
          hasFullDocument: true,
          xmlPath: `xml/${key}/${number}.xml`,
          items: {
            create: lines.map(([description, unit, quantity, unitPrice]) => ({
              description,
              unit,
              quantity,
              unitPrice,
              totalPrice: quantity * unitPrice,
            })),
          },
        },
        include: { items: true },
      });
    const item = order.items.find((i) => i.description === orderLines[0]![0])!;
    const correct = (unit = 'PC', extra: { company?: string; itemId?: string } = {}) =>
      orders.correctItemUnit(
        extra.company ?? companyId,
        user.id,
        undefined,
        order.id,
        extra.itemId ?? item.id,
        { currentUnit: item.unit, unit, reason: 'nota veio em peça' },
      );
    const reconcile = (
      invoice: { id: string; items: { id: string }[] },
      confirm = false,
      accept = false,
    ) =>
      invoices.reconcile(companyId, user.id, undefined, invoice.id, {
        ...PAY,
        purchaseOrderId: order.id,
        acceptDivergence: accept,
        unitEquivalences: confirm
          ? [{ invoiceItemId: invoice.items[0]!.id, orderItemId: item.id }]
          : undefined,
      });
    const unitNow = async () =>
      (await db.purchaseOrderItem.findUniqueOrThrow({ where: { id: item.id } })).unit;
    const payables = () => db.accountPayable.findMany({ where: { companyId } });
    const corrections = async () =>
      (await db.auditLog.findMany({ where: { companyId, entityId: order.id } })).filter((log) =>
        JSON.stringify(log.changes).includes('unidadeDeMedida'),
      );
    return {
      companyId,
      user,
      request,
      order,
      item,
      addInvoice,
      correct,
      reconcile,
      unitNow,
      payables,
      corrections,
    };
  }

  const PECA: Line = ['Registro de gaveta 3/4', 'PEÇA', 10, 50];

  it('UNIDADE x PEÇA: bloqueia, confirma, concilia e registra a equivalência', async () => {
    const s = await scenario([REGISTRO]);
    const nota = await s.addInvoice('1', [PECA]);
    const antes = JSON.stringify(nota.items);

    await expect(s.reconcile(nota, false, true)).rejects.toThrow(/confirme a equivalência/);
    expect(await s.payables()).toHaveLength(0);

    const par = { invoiceItemId: nota.items[0]!.id, orderItemId: s.item.id };
    const report = await invoices.compareWithOrder(s.companyId, nota.id, s.order.id, [par]);
    expect(report.items[0]).toMatchObject({ status: 'MATCH', unitEquivalence: 'CONFIRMED' });

    expect((await s.reconcile(nota, true)).status).toBe('RECONCILED');
    const log = await db.auditLog.findFirstOrThrow({ where: { entityId: nota.id } });
    expect(log.changes).toMatchObject({
      unitEquivalences: [{ ...par, invoiceUnit: 'PEÇA', orderUnit: 'UNIDADE', factor: 1 }],
    });
    // A nota e o XML continuam exatamente como o emitente mandou.
    const depois = await db.inboundInvoice.findUniqueOrThrow({
      where: { id: nota.id },
      include: { items: true },
    });
    expect(JSON.stringify(depois.items)).toBe(antes);
    expect(depois.xmlPath).toBe(nota.xmlPath);
    expect(await s.unitNow()).toBe('UNIDADE');
  });

  it('variação da mesma unidade concilia sem confirmação', async () => {
    const s = await scenario([REGISTRO]);
    const nota = await s.addInvoice('1', [['Registro de gaveta 3/4', 'UND', 10, 50]]);
    expect((await s.reconcile(nota)).status).toBe('RECONCILED');
  });

  it('caixa x peça: nem a confirmação nem o aceite de valor liberam', async () => {
    const s = await scenario([['Registro de gaveta 3/4', 'CX', 10, 50]]);
    const nota = await s.addInvoice('1', [PECA]);
    await expect(s.reconcile(nota, true, true)).rejects.toThrow(/exige conversão/);
    expect(await s.payables()).toHaveLength(0);
  });

  it('a equivalência não esconde divergência de valor nem de quantidade', async () => {
    const s = await scenario([REGISTRO]);
    const nota = await s.addInvoice('1', [['Registro de gaveta 3/4', 'PEÇA', 8, 50]]);
    const report = await invoices.compareWithOrder(s.companyId, nota.id, s.order.id, [
      { invoiceItemId: nota.items[0]!.id, orderItemId: s.item.id },
    ]);
    expect(report.items[0]!.differences).toEqual(['quantity', 'totalPrice']);
    await expect(s.reconcile(nota, true)).rejects.toThrow(/Confirme a divergência/);
  });

  it('a confirmação de um item não vale para outro', async () => {
    const outro: Line = ['Torneira de jardim metal', 'UN', 5, 20];
    const s = await scenario([REGISTRO, outro]);
    const nota = await s.addInvoice('1', [PECA, ['Torneira de jardim metal', 'PC', 5, 20]]);
    await expect(s.reconcile(nota, true)).rejects.toThrow(/Torneira/);
  });

  it('a correção muda só a unidade e destrava a conciliação', async () => {
    const s = await scenario([REGISTRO]);
    const nota = await s.addInvoice('1', [PECA]);
    const ler = () =>
      db.purchaseOrder.findUniqueOrThrow({ where: { id: s.order.id }, include: { items: true } });
    const antes = await ler();

    await s.correct();

    const depois = await ler();
    const semUnidade = (ordem: typeof antes) =>
      JSON.parse(
        JSON.stringify({
          ...ordem,
          items: ordem.items.map((i) => ({ ...i, unit: null, updatedAt: null })),
        }),
      );
    expect(semUnidade(depois)).toEqual(semUnidade(antes));
    expect(depois.items[0]!.unit).toBe('PC');

    const [log] = await s.corrections();
    expect(log).toMatchObject({ userId: s.user.id, action: 'UPDATE' });
    expect(log!.changes).toMatchObject({
      unidadeDeMedida: {
        from: 'Registro de gaveta 3/4: UNIDADE',
        to: 'Registro de gaveta 3/4: PC',
      },
      motivoDaCorrecao: { to: 'nota veio em peça' },
    });
    expect((await s.reconcile(nota)).status).toBe('RECONCILED');
  });

  it('recusa unidade que muda a base de quantidade', async () => {
    const s = await scenario([REGISTRO]);
    await expect(s.correct('CX')).rejects.toThrow(/base de quantidade/);
    expect(await s.unitNow()).toBe('UNIDADE');
  });

  it('recusa ordem cancelada, item de outra ordem e item já conciliado', async () => {
    const s = await scenario([REGISTRO]);
    const outra = await scenario([REGISTRO]);
    await expect(s.correct('PC', { itemId: outra.item.id })).rejects.toThrow(/não encontrado/);

    await s.reconcile(await s.addInvoice('1', [PECA]), true);
    await expect(s.correct()).rejects.toThrow(/conciliada/);
    expect((await orders.findOne(s.companyId, s.order.id)).items[0]!.correctableUnits).toEqual([]);

    await orders.cancel(outra.companyId, outra.order.id);
    await expect(outra.correct()).rejects.toThrow(/cancelada/);
  });

  it('isolamento: outra empresa não corrige nem concilia com a ordem', async () => {
    const a = await scenario([REGISTRO]);
    const b = await scenario([REGISTRO]);
    await expect(a.correct('PC', { company: b.companyId })).rejects.toThrow(/não encontrada/);
    const notaB = await b.addInvoice('1', [PECA]);
    await expect(
      invoices.reconcile(b.companyId, b.user.id, undefined, notaB.id, {
        ...PAY,
        purchaseOrderId: a.order.id,
      }),
    ).rejects.toThrow(/não existe/);
    expect(await a.unitNow()).toBe('UNIDADE');
  });

  it('rollback: sem auditoria não há correção', async () => {
    const s = await scenario([REGISTRO]);
    jest.spyOn(audit, 'log').mockRejectedValueOnce(new Error('auditoria fora'));
    await expect(s.correct()).rejects.toThrow('auditoria fora');
    expect(await s.unitNow()).toBe('UNIDADE');
  });

  it('rollback: sem auditoria não há conciliação nem conta a pagar', async () => {
    const s = await scenario([REGISTRO]);
    const nota = await s.addInvoice('1', [PECA]);
    jest.spyOn(audit, 'log').mockRejectedValueOnce(new Error('auditoria fora'));
    await expect(s.reconcile(nota, true)).rejects.toThrow('auditoria fora');
    expect(await s.payables()).toHaveLength(0);
    expect((await db.inboundInvoice.findUniqueOrThrow({ where: { id: nota.id } })).status).toBe(
      'PENDING',
    );
  });

  it('conciliação parcial preserva o saldo e só prende o item da nota', async () => {
    const s = await scenario([REGISTRO, CIMENTO]);
    await s.reconcile(await s.addInvoice('1', [PECA]), true, true);

    const [aberta] = await invoices.listOpenOrders(s.companyId);
    expect(aberta!.openAmount.toString()).toBe('300');
    await expect(s.correct()).rejects.toThrow(/conciliada/);

    const cimento = s.order.items.find((i) => i.description === CIMENTO[0])!;
    expect(cimento.unit).toBe('SC');
    const resto = await s.addInvoice('2', [CIMENTO]);
    expect((await s.reconcile(resto)).status).toBe('RECONCILED');
    const soma = (await s.payables()).reduce((t, p) => t + Number(p.amount), 0);
    expect(soma).toBe(800);
  });

  it('editar a ordem depois não desfaz a correção', async () => {
    const s = await scenario([REGISTRO]);
    await s.correct();
    const depois = await orders.update(s.companyId, s.order.id, {
      items: [{ purchaseRequestItemId: s.request.items[0]!.id, quantity: 10, unitPrice: 50 }],
    });
    expect(depois.items[0]!.unit).toBe('PC');
  });

  it('concorrência: correção e conciliação simultâneas terminam consistentes', async () => {
    const vencedores = new Set<string>();
    for (let i = 0; i < 12; i++) {
      const s = await scenario([REGISTRO]);
      const nota = await s.addInvoice('1', [PECA]);
      const acoes = [() => s.correct(), () => s.reconcile(nota, true)];
      if (i % 2) acoes.reverse();
      await Promise.allSettled(acoes.map((acao) => acao()));

      // A conciliação sempre fecha; a correção entra antes dela ou é recusada.
      const final = await db.inboundInvoice.findUniqueOrThrow({ where: { id: nota.id } });
      expect(final.status).toBe('RECONCILED');
      const corrigiu = (await s.unitNow()) === 'PC';
      vencedores.add(corrigiu ? 'correção' : 'conciliação');
      expect(await s.corrections()).toHaveLength(corrigiu ? 1 : 0);
      const log = await db.auditLog.findFirstOrThrow({ where: { entityId: nota.id } });
      const { unitEquivalences } = log.changes as { unitEquivalences: unknown[] };
      // Com a unidade já corrigida não houve equivalência a registrar.
      expect(unitEquivalences).toHaveLength(corrigiu ? 0 : 1);
      expect(await s.payables()).toHaveLength(2);
    }
    expect(vencedores.size).toBeGreaterThan(0);
  });

  it('trava: a correção espera a conciliação em curso e então é recusada', async () => {
    const s = await scenario([REGISTRO]);
    const nota = await s.addInvoice('1', [PECA]);
    const original = audit.log.bind(audit);
    let liberar!: () => void;
    const portao = new Promise<void>((resolve) => (liberar = resolve));
    let chegou!: () => void;
    const noPortao = new Promise<void>((resolve) => (chegou = resolve));
    jest.spyOn(audit, 'log').mockImplementationOnce(async (...args) => {
      chegou();
      await portao;
      return original(...args);
    });

    const conciliacao = s.reconcile(nota, true);
    await noPortao;
    let terminou = false;
    const correcao = s
      .correct()
      .then(() => null)
      .catch((erro: Error) => erro)
      .finally(() => (terminou = true));
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(terminou).toBe(false);

    liberar();
    await conciliacao;
    expect((await correcao)?.message).toMatch(/conciliada/);
    expect(await s.unitNow()).toBe('UNIDADE');
  });

  it('duplicidade: confirmar a mesma nota em paralelo gera um financeiro só', async () => {
    const s = await scenario([REGISTRO]);
    const nota = await s.addInvoice('1', [PECA]);
    const r = await Promise.allSettled([1, 2, 3, 4].map(() => s.reconcile(nota, true)));
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(await s.payables()).toHaveLength(2);
    expect(await db.invoice.count({ where: { companyId: s.companyId } })).toBe(1);
  });

  it('duplicidade: duas notas disputando o mesmo saldo, só uma leva', async () => {
    const s = await scenario([REGISTRO]);
    const [a, b] = [await s.addInvoice('1', [PECA]), await s.addInvoice('2', [PECA])];
    const r = await Promise.allSettled([s.reconcile(a, true), s.reconcile(b, true)]);
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(await s.payables()).toHaveLength(2);
  });

  describe('item ligado à mão', () => {
    const VERMELHA: Line = ['Linha vermelha 100m', 'UN', 10, 5];
    const PEDREIRO: Line = ['LINHA P/ PEDREIRO TRANCADA', 'UN', 10, 5];
    type Nota = { id: string; items: { id: string; description: string }[] };
    type Cenario = Awaited<ReturnType<typeof scenario>>;
    const link = (s: Cenario, nota: Nota, descricao: string, same = true) => ({
      invoiceItemId: nota.items.find((i) => i.description === descricao)!.id,
      orderItemId: s.item.id,
      same,
    });
    const conciliar = (
      s: Cenario,
      nota: Nota,
      itemLinks: { invoiceItemId: string; orderItemId: string; same: boolean }[],
      extra = {},
    ) =>
      invoices.reconcile(s.companyId, s.user.id, undefined, nota.id, {
        ...PAY,
        purchaseOrderId: s.order.id,
        acceptDivergence: true,
        itemLinks,
        ...extra,
      });

    it('liga, concilia, audita e não altera nota nem ordem', async () => {
      const s = await scenario([VERMELHA]);
      const nota = await s.addInvoice('1', [PEDREIRO]);
      const par = link(s, nota, PEDREIRO[0]);
      const sem = await invoices.compareWithOrder(s.companyId, nota.id, s.order.id);
      expect(sem.items.map((i) => i.status)).toEqual(['ONLY_IN_ORDER', 'ONLY_IN_INVOICE']);
      const com = await invoices.compareWithOrder(s.companyId, nota.id, s.order.id, [], [par]);
      expect(com.items).toMatchObject([{ status: 'MATCH', manualLink: true }]);

      expect((await conciliar(s, nota, [par])).status).toBe('RECONCILED');
      const log = await db.auditLog.findFirstOrThrow({ where: { entityId: nota.id } });
      expect(log).toMatchObject({
        userId: s.user.id,
        changes: { itemLinks: [{ ...par, orderDescription: VERMELHA[0] }] },
      });
      const linha = await db.inboundInvoiceItem.findFirstOrThrow({
        where: { id: par.invoiceItemId },
      });
      expect(linha.description).toBe(PEDREIRO[0]);
      const item = await db.purchaseOrderItem.findUniqueOrThrow({ where: { id: s.item.id } });
      expect(item.description).toBe(VERMELHA[0]);
    });

    it('a unidade do par ligado é conferida e bloqueia', async () => {
      const s = await scenario([['Linha vermelha 100m', 'PCT', 10, 5]]);
      const nota = await s.addInvoice('1', [PEDREIRO]);
      await expect(conciliar(s, nota, [link(s, nota, PEDREIRO[0])])).rejects.toThrow(
        /exige conversão/,
      );
      expect(await s.payables()).toHaveLength(0);
    });

    it('UN x PC no par ligado exige e aceita a confirmação', async () => {
      const s = await scenario([VERMELHA]);
      const nota = await s.addInvoice('1', [[PEDREIRO[0], 'PC', 10, 5]]);
      const par = link(s, nota, PEDREIRO[0]);
      await expect(conciliar(s, nota, [par])).rejects.toThrow(/confirme a equivalência/);
      const { same: _, ...unitEquivalence } = par;
      const ok = await conciliar(s, nota, [par], { unitEquivalences: [unitEquivalence] });
      expect(ok.status).toBe('RECONCILED');
    });

    it('troca a ligação errada; só desfazer não escapa do bloqueio', async () => {
      const errada: Line = ['Linha vermelha 100m reforçada', 'CX', 1, 5];
      const s = await scenario([VERMELHA]);
      const nota = await s.addInvoice('1', [errada, PEDREIRO]);
      await expect(conciliar(s, nota, [])).rejects.toThrow(/exige conversão/);

      const desfeito = link(s, nota, errada[0], false);
      await expect(conciliar(s, nota, [desfeito])).rejects.toThrow(/Indique qual é o item/);
      expect(await s.payables()).toHaveLength(0);

      await conciliar(s, nota, [desfeito, link(s, nota, PEDREIRO[0])]);
      expect(await s.payables()).toHaveLength(2);
    });

    it('recusa linha repetida, de outra nota e de outra empresa', async () => {
      const s = await scenario([VERMELHA]);
      const outra = await scenario([VERMELHA]);
      const nota = await s.addInvoice('1', [PEDREIRO, ['Prego 17x21', 'KG', 1, 5]]);
      const par = link(s, nota, PEDREIRO[0]);
      const alheia = await s.addInvoice('2', [PEDREIRO]);
      for (const links of [
        [par, link(s, nota, 'Prego 17x21')],
        [par, { ...par, same: false }],
      ]) {
        await expect(conciliar(s, nota, links)).rejects.toThrow(/só pode ser ligado/);
      }
      for (const links of [
        [link(s, alheia, PEDREIRO[0])],
        [{ ...par, orderItemId: outra.item.id }],
      ]) {
        await expect(conciliar(s, nota, links)).rejects.toThrow(/não corresponde/);
        await expect(
          invoices.compareWithOrder(s.companyId, nota.id, s.order.id, [], links),
        ).rejects.toThrow(/não corresponde/);
      }
      expect(await s.payables()).toHaveLength(0);
    });

    it('ligado à mão e conciliado, o item não aceita mais correção de unidade', async () => {
      const s = await scenario([VERMELHA, REGISTRO]);
      const nota = await s.addInvoice('1', [PEDREIRO]);
      await conciliar(s, nota, [link(s, nota, PEDREIRO[0])]);
      await expect(s.correct()).rejects.toThrow(/conciliada/);
      const { items } = await orders.findOne(s.companyId, s.order.id);
      const de = (descricao: string) => items.find((i) => i.description === descricao)!;
      expect(de(VERMELHA[0]).correctableUnits).toEqual([]);
      expect(de(REGISTRO[0]).correctableUnits).not.toEqual([]);
    });
  });
});
