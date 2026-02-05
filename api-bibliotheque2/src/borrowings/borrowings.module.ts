import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BorrowingsService } from './borrowings.service';
import { BorrowingsController } from './borrowings.controller';
import { Borrowing } from '../entities/borrowing.entity';
import { Book } from '../entities/book.entity';
import { User } from '../entities/user.entity';
import { ActivityLog } from '../entities/activity-log.entity';
import { Reservation } from '../entities/reservation.entity';
import { BooksModule } from '../books/books.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Borrowing, Book, User, ActivityLog, Reservation]),
    BooksModule,
  ],
  controllers: [BorrowingsController],
  providers: [BorrowingsService],
  exports: [BorrowingsService],
})
export class BorrowingsModule {}
