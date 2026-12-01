import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';

import { PaymentMethod, PaymentTerms } from '../../../../generated/prisma/client';

export class UnitEquivalenceDto {
  @IsUUID(undefined, { message: 'Item da nota inválido.' })
  invoiceItemId!: string;

  @IsUUID(undefined, { message: 'Item da ordem inválido.' })
  orderItemId!: string;
}

export class ItemLinkDto {
  @IsUUID(undefined, { message: 'Item da nota inválido.' })
  invoiceItemId!: string;

  @IsUUID(undefined, { message: 'Item da ordem inválido.' })
  orderItemId!: string;

  @IsBoolean()
  same!: boolean;
}

export class ReconcileInboundInvoiceDto {
  /// A ordem de compra escolhida. Vem sempre do cliente, mesmo quando é a
  /// sugestão principal: conciliar é um ato do financeiro, não do sistema —
  /// nada é vinculado sem alguém ter confirmado na tela.
  ///
  /// OPCIONAL: compra de balcão não tem ordem. O fornecedor emite a nota na
  /// loja e nunca existiu pedido no sistema. Nesse caso `costCenterId` passa
  /// a ser obrigatório — a despesa precisa pertencer a algum lugar.
  @IsOptional()
  @IsUUID(undefined, { message: 'Ordem de compra inválida.' })
  purchaseOrderId?: string;

  /// Centro de custo do lançamento. Ignorado quando há ordem de compra (ali o
  /// centro vem da própria ordem, que já foi aprovada com ele) e obrigatório
  /// quando não há.
  @IsOptional()
  @IsUUID(undefined, { message: 'Centro de custo inválido.' })
  costCenterId?: string;

  @IsEnum(PaymentMethod, { message: 'Forma de pagamento inválida.' })
  paymentMethod!: PaymentMethod;

  @IsEnum(PaymentTerms, { message: 'Condição de pagamento inválida.' })
  paymentTerms!: PaymentTerms;

  /// Data-base dos vencimentos. "30/60/90" conta a partir DELA, não da data de
  /// emissão. Quando omitida, cai na emissão da nota.
  @IsOptional()
  @IsISO8601({}, { message: 'Data de vencimento inválida.' })
  dueDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'Observações devem ter no máximo 1000 caracteres.' })
  notes?: string;

  /// Confirmação explícita de que o valor da nota difere do saldo em aberto da
  /// ordem. Sem isto, a API recusa a conciliação divergente — a tela mostra a
  /// diferença destacada e exige o aceite antes de reenviar.
  @IsOptional()
  @IsBoolean()
  acceptDivergence?: boolean;

  /// Itens em que a pessoa confirmou que unidade e peça são a mesma coisa. Só
  /// vale para UN e PC: em qualquer outro par a API ignora e segue bloqueando.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => UnitEquivalenceDto)
  unitEquivalences?: UnitEquivalenceDto[];

  /// Pares de linhas ligados (ou desligados) à mão, porque a descrição do
  /// emitente não permitiu ao sistema reconhecer o item. Vale só nesta nota.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => ItemLinkDto)
  itemLinks?: ItemLinkDto[];
}
