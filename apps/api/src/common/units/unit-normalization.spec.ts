import { correctableUnits, isOneToOneEquivalent, normalizeUnit } from './measurement-units';

describe('normalizeUnit', () => {
  it.each([
    ['UN', ['un', 'Un.', 'UND', 'UNI', 'UNID', 'unidade', 'UNIDADES']],
    ['PC', ['pc', 'PÇ', 'pç.', 'PCS', 'PEÇA', 'peca', 'Peças']],
    ['M2', ['m2', 'M²', 'metro quadrado']],
    ['M3', ['m3', 'M³', 'Metro Cúbico']],
    ['M', ['MT', 'metros']],
    ['SC', ['saco', 'SACOS']],
    ['KG', ['kgs', 'quilo']],
  ])('%s', (code, variants) => {
    for (const variant of variants)
      expect([variant, normalizeUnit(variant)]).toEqual([variant, code]);
  });

  it('não confunde metro, metro quadrado e metro cúbico', () => {
    expect(new Set(['M', 'M²', 'M³'].map(normalizeUnit)).size).toBe(3);
  });

  it('abreviação ambígua ou desconhecida não vira unidade conhecida', () => {
    expect(normalizeUnit('LT')).toBe('LT');
    expect(normalizeUnit('SC50')).toBe('SC50');
    expect(normalizeUnit('CX 100')).toBe('CX 100');
  });
});

describe('equivalência 1:1', () => {
  it('só existe entre unidade e peça', () => {
    expect(isOneToOneEquivalent('UNIDADE', 'PEÇA')).toBe(true);
    expect(isOneToOneEquivalent('PÇ', 'UND')).toBe(true);
    expect(isOneToOneEquivalent('UN', 'UND')).toBe(false);
    for (const unit of ['CX', 'PCT', 'SC', 'PAR', 'CJ', 'MI', 'KG', 'XYZ']) {
      expect(isOneToOneEquivalent('UN', unit)).toBe(false);
      expect(isOneToOneEquivalent(unit, 'PC')).toBe(false);
    }
  });

  it('a correção só oferece a grafia canônica e a equivalente', () => {
    expect(correctableUnits('UN')).toEqual(['PC']);
    expect(correctableUnits('UNIDADE')).toEqual(['UN', 'PC']);
    expect(correctableUnits('M³')).toEqual(['M3']);
    expect(correctableUnits('CX')).toEqual([]);
    expect(correctableUnits('XYZ')).toEqual([]);
  });
});
