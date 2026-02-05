import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ReservationsService } from './reservations.service';
import { ReservationsController } from './reservations.controller';
import { Reservation } from '../entities/reservation.entity';
import { Book } from '../entities/book.entity';
import { User } from '../entities/user.entity';
import { ActivityLog } from '../entities/activity-log.entity';
import { Borrowing } from '../entities/borrowing.entity';
import { BorrowingsModule } from '../borrowings/borrowings.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Reservation, Book, User, ActivityLog, Borrowing]),
    BorrowingsModule,
  ],
  controllers: [ReservationsController],
  providers: [ReservationsService],
  exports: [ReservationsService],
})
export class ReservationsModule {}
