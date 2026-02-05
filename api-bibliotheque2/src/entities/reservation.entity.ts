import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  Index,
  Unique,
} from 'typeorm';
import { User } from './user.entity';
import { Book } from './book.entity';
import { ReservationStatus } from '../enums/reservation-status.enum';

@Entity('reservations')
@Unique(['userId', 'bookId'])
export class Reservation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => User, (user) => user.reservations, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  @Index()
  user: User;

  @Column({ name: 'user_id' })
  userId: string;

  @ManyToOne(() => Book, (book) => book.reservations, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'book_id' })
  @Index()
  book: Book;

  @Column({ name: 'book_id' })
  bookId: string;

  @CreateDateColumn({ name: 'reserved_at' })
  reservedAt: Date;

  @Column({
    type: 'text',
    default: ReservationStatus.PENDING,
  })
  status: ReservationStatus;
}
