import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThan } from 'typeorm';
import { Borrowing } from '../entities/borrowing.entity';
import { Reservation } from '../entities/reservation.entity';
import { Book } from '../entities/book.entity';
import { User } from '../entities/user.entity';
import { BorrowingStatus } from '../enums/borrowing-status.enum';
import { ReservationStatus } from '../enums/reservation-status.enum';
import { UserRole } from '../enums/user-role.enum';

@Injectable()
export class StatisticsService {
  constructor(
    @InjectRepository(Borrowing)
    private borrowingsRepository: Repository<Borrowing>,
    @InjectRepository(Reservation)
    private reservationsRepository: Repository<Reservation>,
    @InjectRepository(Book)
    private booksRepository: Repository<Book>,
    @InjectRepository(User)
    private usersRepository: Repository<User>,
  ) {}

  // Statistiques pour STUDENT
  async getStudentStatistics(userId: string) {
    const activeBorrowings = await this.borrowingsRepository.count({
      where: {
        userId,
        status: BorrowingStatus.ACTIVE,
      },
    });

    const activeReservations = await this.reservationsRepository.count({
      where: {
        userId,
        status: ReservationStatus.PENDING,
      },
    });

    const overdueBorrowings = await this.borrowingsRepository.count({
      where: {
        userId,
        status: BorrowingStatus.OVERDUE,
      },
    });

    const totalBorrowings = await this.borrowingsRepository.count({
      where: { userId },
    });

    return {
      activeBorrowings,
      activeReservations,
      overdueBorrowings,
      totalBorrowings,
    };
  }

  // Statistiques pour LIBRARIAN et ADMIN
  async getLibrarianStatistics() {
    const totalActiveBorrowings = await this.borrowingsRepository.count({
      where: { status: BorrowingStatus.ACTIVE },
    });

    const totalOverdueBorrowings = await this.borrowingsRepository.count({
      where: { status: BorrowingStatus.OVERDUE },
    });

    const totalActiveReservations = await this.reservationsRepository.count({
      where: { status: ReservationStatus.PENDING },
    });

    const availableBooks = await this.booksRepository.count({
      where: { availableCopies: MoreThan(0) },
    });

    const unavailableBooks = await this.booksRepository
      .createQueryBuilder('book')
      .where('book.availableCopies = 0')
      .getCount();

    const totalBooks = await this.booksRepository.count();

    return {
      totalActiveBorrowings,
      totalOverdueBorrowings,
      totalActiveReservations,
      availableBooks,
      unavailableBooks,
      totalBooks,
    };
  }

  async getMostBorrowedBooks(limit: number = 10) {
    const mostBorrowed = await this.borrowingsRepository
      .createQueryBuilder('borrowing')
      .select('borrowing.bookId', 'bookId')
      .addSelect('COUNT(borrowing.id)', 'borrowCount')
      .leftJoin('borrowing.book', 'book')
      .addSelect('book.title', 'title')
      .addSelect('book.isbn', 'isbn')
      .addSelect('book.author', 'author')
      .groupBy('borrowing.bookId')
      .addGroupBy('book.title')
      .addGroupBy('book.isbn')
      .addGroupBy('book.author')
      .orderBy('borrowCount', 'DESC')
      .limit(limit)
      .getRawMany();

    return mostBorrowed.map((item) => ({
      bookId: item.bookId,
      title: item.title,
      isbn: item.isbn,
      author: item.author,
      borrowCount: parseInt(item.borrowCount, 10),
    }));
  }

  async getBookStatistics(bookId: string) {
    const borrowCount = await this.borrowingsRepository.count({
      where: { bookId },
    });

    const reservationCount = await this.reservationsRepository.count({
      where: { bookId },
    });

    const book = await this.booksRepository.findOne({
      where: { id: bookId },
    });

    return {
      book: book
        ? {
            id: book.id,
            title: book.title,
            isbn: book.isbn,
            author: book.author,
            totalCopies: book.totalCopies,
            availableCopies: book.availableCopies,
          }
        : null,
      borrowCount,
      reservationCount,
    };
  }

  // Statistiques pour ADMIN uniquement
  async getAdminStatistics() {
    const usersByRole = await this.usersRepository
      .createQueryBuilder('user')
      .select('user.role', 'role')
      .addSelect('COUNT(user.id)', 'count')
      .groupBy('user.role')
      .getRawMany();

    const whitelistedUsers = await this.usersRepository.count({
      where: { isWhitelisted: true },
    });

    const nonWhitelistedUsers = await this.usersRepository.count({
      where: { isWhitelisted: false },
    });

    const totalBorrowings = await this.borrowingsRepository.count();
    const returnedBorrowings = await this.borrowingsRepository.count({
      where: { status: BorrowingStatus.RETURNED },
    });
    const overdueBorrowings = await this.borrowingsRepository.count({
      where: { status: BorrowingStatus.OVERDUE },
    });

    const totalReservations = await this.reservationsRepository.count();
    const fulfilledReservations = await this.reservationsRepository.count({
      where: { status: ReservationStatus.FULFILLED },
    });
    const cancelledReservations = await this.reservationsRepository.count({
      where: { status: ReservationStatus.CANCELLED },
    });

    return {
      usersByRole: usersByRole.map((item) => ({
        role: item.role,
        count: parseInt(item.count, 10),
      })),
      whitelistedUsers,
      nonWhitelistedUsers,
      totalUsers: whitelistedUsers + nonWhitelistedUsers,
      borrowings: {
        total: totalBorrowings,
        returned: returnedBorrowings,
        overdue: overdueBorrowings,
        active: totalBorrowings - returnedBorrowings - overdueBorrowings,
      },
      reservations: {
        total: totalReservations,
        fulfilled: fulfilledReservations,
        cancelled: cancelledReservations,
        pending: totalReservations - fulfilledReservations - cancelledReservations,
      },
    };
  }

  async getMostActiveUsers(limit: number = 10) {
    const mostActive = await this.borrowingsRepository
      .createQueryBuilder('borrowing')
      .select('borrowing.userId', 'userId')
      .addSelect('COUNT(borrowing.id)', 'borrowCount')
      .leftJoin('borrowing.user', 'user')
      .addSelect('user.email', 'email')
      .addSelect('user.firstName', 'firstName')
      .addSelect('user.lastName', 'lastName')
      .groupBy('borrowing.userId')
      .addGroupBy('user.email')
      .addGroupBy('user.firstName')
      .addGroupBy('user.lastName')
      .orderBy('borrowCount', 'DESC')
      .limit(limit)
      .getRawMany();

    return mostActive.map((item) => ({
      userId: item.userId,
      email: item.email,
      firstName: item.firstName,
      lastName: item.lastName,
      borrowCount: parseInt(item.borrowCount, 10),
    }));
  }
}
