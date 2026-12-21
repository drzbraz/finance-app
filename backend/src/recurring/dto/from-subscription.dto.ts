import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsInt, IsNotEmpty, IsNumber, IsOptional, IsPositive, IsString, Max, Min } from 'class-validator';

/** A detected subscription turned into a fixed bill; the listed entries become that bill's payments. */
export class FromSubscriptionDto {
  /** The subscription's descriptionKey (informational). */
  @IsString() @IsNotEmpty() key!: string;
  @IsString() @IsNotEmpty() description!: string;
  @IsNumber() @IsPositive() expectedAmount!: number;
  @IsOptional() @IsInt() @Min(1) @Max(31) dueDay?: number;
  @IsArray() @ArrayNotEmpty() @ArrayMaxSize(10_000) @IsString({ each: true }) @IsNotEmpty({ each: true }) transactionIds!: string[];
}
