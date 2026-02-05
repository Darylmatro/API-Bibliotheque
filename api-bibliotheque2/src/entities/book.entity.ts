import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  OneToMany,
  Index,
} from 'typeorm';
import { Borrowing } from './borrowing.entity';
import { Reservation } from './reservation.entity';
import { Review } from './review.entity';

@Entity('books')
export class Book {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  @Index()
  isbn: string;

  @Column()
  title: string;

  @Column()
  author: string;

  @Column({ nullable: true })
  publisher: string;

  @Column({ nullable: true })
  publicationYear: number;

  @Column({ default: 0 })
  totalCopies: number;

  @Column({ default: 0 })
  availableCopies: number;

  // Relations
  @OneToMany(() => Borrowing, (borrowing) => borrowing.book)
  borrowings: Borrowing[];

  @OneToMany(() => Reservation, (reservation) => reservation.book)
  reservations: Reservation[];

  @OneToMany(() => Review, (review) => review.book)
  reviews: Review[];
}
