import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  Index,
  BeforeInsert,
  BeforeUpdate,
} from 'typeorm';
import { User } from './user.entity';
import { Book } from './book.entity';
import { BorrowingStatus } from '../enums/borrowing-status.enum';

@Entity('borrowings')
export class Borrowing {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => User, (user) => user.borrowings, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  @Index()
  user: User;

  @Column({ name: 'user_id' })
  userId: string;

  @ManyToOne(() => Book, (book) => book.borrowings, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'book_id' })
  @Index()
  book: Book;

  @Column({ name: 'book_id' })
  bookId: string;

  @CreateDateColumn({ name: 'borrowed_at' })
  borrowedAt: Date;

  @Column({ name: 'due_at', type: 'datetime' })
  dueAt: Date;

  @BeforeInsert()
  @BeforeUpdate()
  calculateDueDate() {
    if (this.borrowedAt && !this.dueAt) {
      const dueDate = new Date(this.borrowedAt);
      dueDate.setDate(dueDate.getDate() + 30); // 30 jours après l'emprunt
      this.dueAt = dueDate;
    }
  }

  @Column({ name: 'returned_at', type: 'datetime', nullable: true })
  returnedAt: Date | null;

  @Column({
    type: 'text',
    default: BorrowingStatus.ACTIVE,
  })
  status: BorrowingStatus;
}
