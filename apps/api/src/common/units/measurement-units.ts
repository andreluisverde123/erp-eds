/// UNIDADES DE MEDIDA CANÔNICAS — a lista que a API valida.
///
/// ## Por que a lista está aqui, e não num pacote compartilhado
///
/// A auditoria de orçamento encontrou três representações de unidade
/// (`MEASUREMENT_UNITS` no front, o enum `MaterialUnit` do Diário, e `String`
/// livre em cinco campos de documento) e a pergunta natural foi mover a lista
/// para `@repo/types`, que a API já declara como dependência.
///
/// **Não dá.** `@repo/types` aponta para `.ts` cru (`main: ./src/index.ts`) e
/// faz `export * from './company'` sem extensão; o `moduleResolution` da API é
/// `node16`, que exige extensão explícita. Um `import` de lá quebra o
/// `nest build` — verificado. Consertar isso mexe num pacote compartilhado e
/// no build do web, que é refatoração fora do escopo do ORC-01.
///
/// A saída é a mesma que o ERP já usa para a normalização de busca, que existe
/// em três implementações (TypeScript de gravação, de consulta e SQL de
/// migration): **duas cópias e um teste que falha se elas divergirem.**
/// `measurement-units.spec.ts` lê o arquivo do front e compara código a
/// código.
///
/// ## O que esta lista NÃO faz
///
/// Não migra `PurchaseRequestItem.unit`, `PurchaseOrderItem.unit`,
/// `ProductionEntry.unit`, `InboundInvoiceItem.unit` nem
/// `ContractorContract.unitLabel`. Aqueles campos são `String` livre com
/// histórico gravado, e normalizá-los em massa reinterpretaria documento
/// emitido. A canonicidade vale para o CATÁLOGO, que nasce agora e pode exigir
/// um valor válido desde o primeiro registro — mesmo argumento que o schema já
/// registra para o enum `MaterialUnit` do Diário.

export interface MeasurementUnit {
  /// O que vai para o banco. Sempre em caixa alta, sem acento.
  code: string;
  name: string;
}

export const MEASUREMENT_UNITS: MeasurementUnit[] = [
  { code: 'UN', name: 'Unidade' },
  { code: 'PC', name: 'Peça' },
  { code: 'CX', name: 'Caixa' },
  { code: 'PCT', name: 'Pacote' },
  { code: 'SC', name: 'Saco' },
  { code: 'MI', name: 'Milheiro' },
  { code: 'BR', name: 'Barra' },
  { code: 'RL', name: 'Rolo' },
  { code: 'CJ', name: 'Conjunto' },
  { code: 'PAR', name: 'Par' },
  { code: 'M', name: 'Metro linear' },
  { code: 'M2', name: 'Metro quadrado' },
  { code: 'M3', name: 'Metro cúbico' },
  { code: 'KG', name: 'Quilograma' },
  { code: 'G', name: 'Grama' },
  { code: 'TON', name: 'Tonelada' },
  { code: 'L', name: 'Litro' },
  { code: 'ML', name: 'Mililitro' },
  { code: 'GL', name: 'Galão' },
  { code: 'H', name: 'Hora' },
  { code: 'DIA', name: 'Diária' },
  { code: 'MES', name: 'Mês' },
  { code: 'VB', name: 'Verba' },
];

const CODIGOS = new Set(MEASUREMENT_UNITS.map((unidade) => unidade.code));

export const MEASUREMENT_UNIT_CODES: string[] = MEASUREMENT_UNITS.map((u) => u.code);

/// A unidade informada existe no catálogo canônico?
///
/// Comparação EXATA, sem normalizar caixa nem acento de propósito. "m²", "M²"
/// e "m2" não são apelidos de `M2` que valha a pena aceitar: aceitá-los faria
/// o banco guardar a variante digitada, e aí `M2` e `m2` voltariam a ser duas
/// unidades diferentes — que é exatamente o defeito que esta lista existe para
/// impedir. Quem digita escolhe de uma lista; quem chama a API manda o código.
export function isCanonicalUnit(unit: string): boolean {
  return CODIGOS.has(unit);
}

/// Como o emitente da NF-e (e o histórico de texto livre) escreve cada unidade.
/// Só abreviação INEQUÍVOCA: "LT" (litro ou lata) e "PT" (pacote ou pote) ficam
/// de fora, porque um apelido errado aqui aceitaria medida diferente em silêncio.
const UNIT_ALIASES: Record<string, string[]> = {
  UN: ['UND', 'UNI', 'UNID', 'UNIDADES'],
  PC: ['PCS', 'PECAS'],
  CX: ['CXA', 'CAIXAS'],
  PCT: ['PCTS', 'PACOTES'],
  SC: ['SCO', 'SACOS'],
  MI: ['MIL', 'MILH', 'MILHEIROS'],
  BR: ['BARRAS'],
  RL: ['ROLOS'],
  CJ: ['CONJ', 'CONJUNTOS'],
  PAR: ['PARES'],
  M: ['MT', 'MTS', 'METRO', 'METROS'],
  M2: ['MT2', 'METROS QUADRADOS'],
  M3: ['MT3', 'METROS CUBICOS'],
  KG: ['KGS', 'QUILO', 'QUILOS', 'KILO', 'QUILOGRAMAS'],
  TON: ['TN', 'TONELADAS'],
  L: ['LITROS'],
  GL: ['GALOES'],
  H: ['HR', 'HORAS'],
  DIA: ['DIAS', 'DIARIAS'],
};

/// NFKD, e não NFD: só a decomposição de compatibilidade transforma "³" em "3".
/// Com NFD o expoente era descartado e "M²", "M³" e "M" viravam a mesma unidade.
function unitKey(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

const CANONICAL_BY_KEY = new Map<string, string>(
  MEASUREMENT_UNITS.flatMap(({ code, name }) =>
    [code, name, ...(UNIT_ALIASES[code] ?? [])].map((alias): [string, string] => [
      unitKey(alias),
      code,
    ]),
  ),
);

/// Código canônico de uma unidade escrita de qualquer jeito. O que não é
/// conhecido volta normalizado, para ainda poder ser comparado consigo mesmo.
/// Serve só para COMPARAR — não reescreve o que a nota ou a ordem gravaram.
export function normalizeUnit(unit: string): string {
  const key = unitKey(unit);
  return CANONICAL_BY_KEY.get(key) ?? key;
}

/// Unidades que contam a mesma coisa 1:1, desde que alguém confirme. Nada que
/// dependa de fator (caixa, pacote, saco) pode entrar aqui.
const ONE_TO_ONE_UNITS = ['UN', 'PC'];

export function isOneToOneEquivalent(a: string, b: string): boolean {
  const [first, second] = [normalizeUnit(a), normalizeUnit(b)];
  return first !== second && ONE_TO_ONE_UNITS.includes(first) && ONE_TO_ONE_UNITS.includes(second);
}

/// Para quais códigos uma unidade pode ser corrigida sem mexer na base
/// quantitativa: a grafia canônica dela mesma, ou a equivalente 1:1.
export function correctableUnits(current: string): string[] {
  return MEASUREMENT_UNIT_CODES.filter(
    (code) =>
      code !== current && (normalizeUnit(current) === code || isOneToOneEquivalent(current, code)),
  );
}
