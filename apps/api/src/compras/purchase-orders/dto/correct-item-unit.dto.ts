import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CorrectItemUnitDto {
  /// A unidade que a pessoa viu na tela. Se outra correção chegou antes, a API
  /// recusa em vez de corrigir por cima do que ninguém conferiu.
  @IsString({ message: 'Unidade atual inválida.' })
  currentUnit!: string;

  @IsString({ message: 'Nova unidade inválida.' })
  unit!: string;

  @Transform(trim)
  @IsString({ message: 'Informe o motivo da correção.' })
  @MinLength(5, { message: 'Descreva o motivo da correção (mínimo de 5 caracteres).' })
  @MaxLength(500, { message: 'O motivo deve ter no máximo 500 caracteres.' })
  reason!: string;
}
