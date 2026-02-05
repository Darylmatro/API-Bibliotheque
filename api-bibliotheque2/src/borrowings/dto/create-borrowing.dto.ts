import { IsUUID } from 'class-validator';

export class CreateBorrowingDto {
  @IsUUID()
  bookId: string;
}
