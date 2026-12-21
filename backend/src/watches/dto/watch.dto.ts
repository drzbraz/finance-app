import type { Watch } from '@finance/shared';
import { Type } from 'class-transformer';
import { IsBoolean, IsDefined, IsIn, IsNotEmpty, IsNumber, IsPositive, IsString, Min, ValidateNested } from 'class-validator';

type WatchTarget = Watch['target'];

export class WatchTargetDto implements WatchTarget {
  @IsIn(['category', 'tag', 'text']) kind!: Watch['target']['kind'];
  @IsString() @IsNotEmpty() value!: string;
}

/** The base also catches an unknown `kind`: its own check fails. */
export class WatchConditionDto {
  @IsIn(['over', 'aboveUsual', 'anyCharge']) kind!: Watch['condition']['kind'];
}

export class OverConditionDto extends WatchConditionDto {
  @IsNumber({ allowNaN: false, allowInfinity: false }) @IsPositive() amount!: number;
}

export class AboveUsualConditionDto extends WatchConditionDto {
  @IsNumber({ allowNaN: false, allowInfinity: false }) @Min(1) ratio!: number;
}

const conditionType = {
  discriminator: {
    property: 'kind',
    subTypes: [
      { value: OverConditionDto, name: 'over' },
      { value: AboveUsualConditionDto, name: 'aboveUsual' },
      { value: WatchConditionDto, name: 'anyCharge' },
    ],
  },
  keepDiscriminatorProperty: true,
};

/** The body of `PUT /watches/:id`: the id comes from the URL and `createdAt` from the server. */
export class WatchDto implements Omit<Watch, 'id' | 'createdAt'> {
  @IsString() @IsNotEmpty() name!: string;
  @IsDefined() @ValidateNested() @Type(() => WatchTargetDto) target!: WatchTargetDto;
  @IsIn(['week', 'month', 'year']) period!: Watch['period'];
  @IsDefined() @ValidateNested() @Type(() => WatchConditionDto, conditionType) condition!: Watch['condition'];
  @IsBoolean() active!: boolean;
}

/** A watch inside a backup file. */
export class BackupWatchDto extends WatchDto implements Watch {
  @IsString() @IsNotEmpty() id!: string;
  @IsString() createdAt!: string;
}
