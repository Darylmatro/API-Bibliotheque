import { IsString, IsOptional, IsInt, Min } from 'class-validator';

export class UpdateBookDto {
  @IsOptional()
  @IsString()
  isbn?: string;

  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  author?: string;

  @IsOptional()
  @IsString()
  publisher?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  publicationYear?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  totalCopies?: number;
}
