import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';

import { PERMISSIONS_KEY } from '../../auth/decorators/permissions.decorator';
import { CorrectItemUnitDto } from './dto/correct-item-unit.dto';
import { UpdatePurchaseOrderDto } from './dto/update-purchase-order.dto';
import { PurchaseOrdersController } from './purchase-orders.controller';
import { unitCorrectionBlock, type UnitCorrectionContext } from './unit-correction.util';

const REGISTRO = { description: 'Registro de gaveta 3/4' };
const nota = (status: string, ...items: string[]) => ({
  status,
  invoiceId: 'fatura-1',
  items: items.map((description) => ({ description })),
});
const bloqueio = (context: Partial<UnitCorrectionContext>) =>
  unitCorrectionBlock(REGISTRO, {
    orderStatus: 'ISSUED',
    inboundInvoices: [],
    invoices: [],
    ...context,
  });

describe('elegibilidade da correção de unidade', () => {
  it.each(['OPEN', 'ISSUED'])('ordem %s sem nota: permitida', (orderStatus) => {
    expect(bloqueio({ orderStatus })).toBeNull();
  });

  it.each(['CANCELLED', 'RECEIVED'])('ordem %s: bloqueada', (orderStatus) => {
    expect(bloqueio({ orderStatus })).not.toBeNull();
  });

  it.each(['RECONCILED', 'DIVERGENT'])('item em nota %s: bloqueado', (status) => {
    expect(bloqueio({ inboundInvoices: [nota(status, 'REGISTRO GAVETA 3/4')] })).toMatch(
      /conciliada/,
    );
  });

  it('conciliação parcial: item que não veio na nota continua elegível', () => {
    expect(
      bloqueio({
        inboundInvoices: [nota('RECONCILED', 'Cimento CP-II 50kg')],
        invoices: [{ id: 'fatura-1', status: 'VALIDATED' }],
      }),
    ).toBeNull();
  });

  it('nota sem linhas: na dúvida, bloqueia', () => {
    expect(bloqueio({ inboundInvoices: [nota('RECONCILED')] })).not.toBeNull();
  });

  it('nota cancelada não prende o item', () => {
    expect(
      bloqueio({
        inboundInvoices: [nota('CANCELLED', REGISTRO.description)],
        invoices: [{ id: 'fatura-1', status: 'CANCELLED' }],
      }),
    ).toBeNull();
  });

  it('nota lançada por fora da conciliação bloqueia', () => {
    expect(bloqueio({ invoices: [{ id: 'avulsa', status: 'RECEIVED' }] })).not.toBeNull();
  });
});

describe('contrato do endpoint', () => {
  it('exige `compras.manage`', () => {
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, PurchaseOrdersController.prototype.correctItemUnit),
    ).toEqual(['compras.manage']);
  });

  it('motivo em branco é recusado', async () => {
    const dto = plainToInstance(CorrectItemUnitDto, {
      currentUnit: 'UN',
      unit: 'PC',
      reason: '         ',
    });
    expect((await validate(dto)).map((erro) => erro.property)).toEqual(['reason']);
  });

  it('a edição genérica da ordem continua sem aceitar unidade', async () => {
    const dto = plainToInstance(UpdatePurchaseOrderDto, {
      items: [
        {
          purchaseRequestItemId: '11111111-1111-4111-8111-111111111111',
          quantity: 1,
          unitPrice: 1,
          unit: 'PC',
        },
      ],
    });
    expect(
      JSON.stringify(await validate(dto, { whitelist: true, forbidNonWhitelisted: true })),
    ).toContain('unit');
  });
});
