import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Borrowing } from '../entities/borrowing.entity';
import { Book } from '../entities/book.entity';
import { User } from '../entities/user.entity';
import { CreateBorrowingDto } from './dto/create-borrowing.dto';
import { BorrowingStatus } from '../enums/borrowing-status.enum';
import { BooksService } from '../books/books.service';
import { ActivityLog } from '../entities/activity-log.entity';
import { ActivityType } from '../enums/activity-type.enum';
import { Reservation } from '../entities/reservation.entity';
import { ReservationStatus } from '../enums/reservation-status.enum';

@Injectable()
export class BorrowingsService {
  constructor(
    @InjectRepository(Borrowing)
    private borrowingsRepository: Repository<Borrowing>,
    @InjectRepository(Book)
    private booksRepository: Repository<Book>,
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    @InjectRepository(ActivityLog)
    private activityLogRepository: Repository<ActivityLog>,
    @InjectRepository(Reservation)
    private reservationsRepository: Repository<Reservation>,
    private booksService: BooksService,
  ) {}

  async create(createBorrowingDto: CreateBorrowingDto, userId: string): Promise<Borrowing> {
    // Vérifier que le livre existe
    const book = await this.booksRepository.findOne({
      where: { id: createBorrowingDto.bookId },
    });

    if (!book) {
      throw new NotFoundException(`Livre avec l'ID ${createBorrowingDto.bookId} introuvable`);
    }

    // Vérifier qu'il y a des exemplaires disponibles
    if (book.availableCopies <= 0) {
      throw new BadRequestException('Aucun exemplaire disponible pour ce livre');
    }

    // Vérifier que l'utilisateur n'a pas déjà un emprunt actif pour ce livre
    const existingBorrowing = await this.borrowingsRepository.findOne({
      where: {
        userId,
        bookId: createBorrowingDto.bookId,
        status: BorrowingStatus.ACTIVE,
      },
    });

    if (existingBorrowing) {
      throw new BadRequestException('Vous avez déjà un emprunt actif pour ce livre');
    }

    // Créer l'emprunt
    const borrowing = this.borrowingsRepository.create({
      userId,
      bookId: createBorrowingDto.bookId,
      status: BorrowingStatus.ACTIVE,
      borrowedAt: new Date(),
    });

    // Calculer la date d'échéance (30 jours)
    const dueDate = new Date(borrowing.borrowedAt);
    dueDate.setDate(dueDate.getDate() + 30);
    borrowing.dueAt = dueDate;

    const savedBorrowing = await this.borrowingsRepository.save(borrowing);

    // Décrémenter les copies disponibles
    await this.booksService.decrementAvailableCopies(createBorrowingDto.bookId);

    // Enregistrer l'activité
    await this.logActivity(
      userId,
      ActivityType.BORROWING_CREATED,
      `Emprunt du livre "${book.title}" (ISBN: ${book.isbn})`,
    );

    const result = await this.borrowingsRepository.findOne({
      where: { id: savedBorrowing.id },
      relations: ['book', 'user'],
    });

    if (!result) {
      throw new NotFoundException('Emprunt introuvable après création');
    }

    return result;
  }

  async findAll(
    userId?: string,
    role?: string,
    filters?: {
      status?: BorrowingStatus;
      userId?: string;
      bookId?: string;
    },
  ): Promise<Borrowing[]> {
    const queryBuilder = this.borrowingsRepository
      .createQueryBuilder('borrowing')
      .leftJoinAndSelect('borrowing.book', 'book')
      .leftJoinAndSelect('borrowing.user', 'user')
      .orderBy('borrowing.borrowedAt', 'DESC');

    // Si c'est un STUDENT, ne montrer que ses emprunts
    if (role === 'STUDENT' && userId) {
      queryBuilder.where('borrowing.userId = :userId', { userId });
    }

    // Appliquer les filtres optionnels
    if (filters) {
      if (filters.status) {
        queryBuilder.andWhere('borrowing.status = :status', {
          status: filters.status,
        });
      }

      if (filters.userId) {
        queryBuilder.andWhere('borrowing.userId = :filterUserId', {
          filterUserId: filters.userId,
        });
      }

      if (filters.bookId) {
        queryBuilder.andWhere('borrowing.bookId = :bookId', {
          bookId: filters.bookId,
        });
      }
    }

    return queryBuilder.getMany();
  }

  async findOne(id: string, userId?: string, role?: string): Promise<Borrowing> {
    const borrowing = await this.borrowingsRepository.findOne({
      where: { id },
      relations: ['book', 'user'],
    });

    if (!borrowing) {
      throw new NotFoundException(`Emprunt avec l'ID ${id} introuvable`);
    }

    // Un STUDENT ne peut voir que ses propres emprunts
    if (role === 'STUDENT' && borrowing.userId !== userId) {
      throw new BadRequestException('Vous ne pouvez consulter que vos propres emprunts');
    }

    return borrowing;
  }

  async findMyBorrowings(userId: string): Promise<Borrowing[]> {
    return this.borrowingsRepository.find({
      where: { userId },
      relations: ['book'],
      order: { borrowedAt: 'DESC' },
    });
  }

  async returnBorrowing(id: string, userId: string, role: string): Promise<Borrowing> {
    const borrowing = await this.borrowingsRepository.findOne({
      where: { id },
      relations: ['book'],
    });

    if (!borrowing) {
      throw new NotFoundException(`Emprunt avec l'ID ${id} introuvable`);
    }

    // Vérifier les permissions : un STUDENT ne peut retourner que ses propres emprunts
    if (role === 'STUDENT' && borrowing.userId !== userId) {
      throw new BadRequestException('Vous ne pouvez retourner que vos propres emprunts');
    }

    if (borrowing.status === BorrowingStatus.RETURNED) {
      throw new BadRequestException('Ce livre a déjà été retourné');
    }

    // Marquer comme retourné
    borrowing.status = BorrowingStatus.RETURNED;
    borrowing.returnedAt = new Date();

    const updatedBorrowing = await this.borrowingsRepository.save(borrowing);

    // Incrémenter les copies disponibles
    await this.booksService.incrementAvailableCopies(borrowing.bookId);

    // Vérifier s'il y a des réservations en attente pour ce livre
    const pendingReservations = await this.reservationsRepository.find({
      where: {
        bookId: borrowing.bookId,
        status: ReservationStatus.PENDING,
      },
      order: { reservedAt: 'ASC' },
      take: 1,
    });

    // Si une réservation existe, créer automatiquement un emprunt pour le premier utilisateur
    if (pendingReservations.length > 0) {
      const reservation = pendingReservations[0];
      try {
        // Créer l'emprunt automatiquement
        await this.create(
          { bookId: borrowing.bookId },
          reservation.userId,
        );
        // Marquer la réservation comme satisfaite
        reservation.status = ReservationStatus.FULFILLED;
        await this.reservationsRepository.save(reservation);
      } catch (error) {
        // Si la création de l'emprunt échoue, on garde la réservation en attente
        console.error('Erreur lors de la création automatique de l\'emprunt pour la réservation:', error);
      }
    }

    // Enregistrer l'activité
    await this.logActivity(
      userId,
      ActivityType.BORROWING_RETURNED,
      `Retour du livre "${borrowing.book.title}" (ISBN: ${borrowing.book.isbn})`,
    );

    const result = await this.borrowingsRepository.findOne({
      where: { id: updatedBorrowing.id },
      relations: ['book', 'user'],
    });

    if (!result) {
      throw new NotFoundException('Emprunt introuvable après mise à jour');
    }

    return result;
  }

  async updateOverdueStatuses(): Promise<void> {
    const now = new Date();
    const activeBorrowings = await this.borrowingsRepository.find({
      where: { status: BorrowingStatus.ACTIVE },
    });

    for (const borrowing of activeBorrowings) {
      if (borrowing.dueAt < now && !borrowing.returnedAt) {
        borrowing.status = BorrowingStatus.OVERDUE;
        await this.borrowingsRepository.save(borrowing);
      }
    }
  }

  async findOverdue(): Promise<Borrowing[]> {
    // Mettre à jour les statuts avant de récupérer
    await this.updateOverdueStatuses();

    const now = new Date();
    return this.borrowingsRepository.find({
      where: { status: BorrowingStatus.OVERDUE },
      relations: ['book', 'user'],
      order: { dueAt: 'ASC', borrowedAt: 'ASC' },
    });
  }

  private async logActivity(userId: string, actionType: ActivityType, details: string): Promise<void> {
    const activityLog = this.activityLogRepository.create({
      userId,
      actionType,
      details,
    });
    await this.activityLogRepository.save(activityLog);
  }
}
