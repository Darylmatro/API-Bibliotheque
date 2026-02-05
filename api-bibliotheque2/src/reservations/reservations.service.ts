import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Reservation } from '../entities/reservation.entity';
import { Book } from '../entities/book.entity';
import { User } from '../entities/user.entity';
import { CreateReservationDto } from './dto/create-reservation.dto';
import { ReservationStatus } from '../enums/reservation-status.enum';
import { ActivityLog } from '../entities/activity-log.entity';
import { ActivityType } from '../enums/activity-type.enum';
import { Borrowing } from '../entities/borrowing.entity';
import { BorrowingStatus } from '../enums/borrowing-status.enum';
import { BorrowingsService } from '../borrowings/borrowings.service';

@Injectable()
export class ReservationsService {
  constructor(
    @InjectRepository(Reservation)
    private reservationsRepository: Repository<Reservation>,
    @InjectRepository(Book)
    private booksRepository: Repository<Book>,
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    @InjectRepository(ActivityLog)
    private activityLogRepository: Repository<ActivityLog>,
    @InjectRepository(Borrowing)
    private borrowingsRepository: Repository<Borrowing>,
    private borrowingsService: BorrowingsService,
  ) {}

  async create(createReservationDto: CreateReservationDto, userId: string): Promise<Reservation> {
    // Vérifier que le livre existe
    const book = await this.booksRepository.findOne({
      where: { id: createReservationDto.bookId },
    });

    if (!book) {
      throw new NotFoundException(`Livre avec l'ID ${createReservationDto.bookId} introuvable`);
    }

    // Vérifier qu'il n'y a pas d'exemplaires disponibles
    if (book.availableCopies > 0) {
      throw new BadRequestException('Des exemplaires sont disponibles. Vous pouvez emprunter directement.');
    }

    // Vérifier qu'il n'y a pas déjà une réservation active pour cet utilisateur et ce livre
    const existingReservation = await this.reservationsRepository.findOne({
      where: {
        userId,
        bookId: createReservationDto.bookId,
        status: ReservationStatus.PENDING,
      },
    });

    if (existingReservation) {
      throw new BadRequestException('Vous avez déjà une réservation en attente pour ce livre');
    }

    // Vérifier que l'utilisateur n'a pas déjà un emprunt actif pour ce livre
    const activeBorrowing = await this.borrowingsRepository.findOne({
      where: {
        userId,
        bookId: createReservationDto.bookId,
        status: BorrowingStatus.ACTIVE,
      },
    });

    if (activeBorrowing) {
      throw new BadRequestException('Vous avez déjà un emprunt actif pour ce livre');
    }

    // Créer la réservation
    const reservation = this.reservationsRepository.create({
      userId,
      bookId: createReservationDto.bookId,
      status: ReservationStatus.PENDING,
    });

    const savedReservation = await this.reservationsRepository.save(reservation);

    // Enregistrer l'activité
    await this.logActivity(
      userId,
      ActivityType.RESERVATION_CREATED,
      `Réservation du livre "${book.title}" (ISBN: ${book.isbn})`,
    );

    const result = await this.reservationsRepository.findOne({
      where: { id: savedReservation.id },
      relations: ['book', 'user'],
    });

    if (!result) {
      throw new NotFoundException('Réservation introuvable après création');
    }

    return result;
  }

  async findAll(userId?: string, role?: string): Promise<Reservation[]> {
    const queryBuilder = this.reservationsRepository
      .createQueryBuilder('reservation')
      .leftJoinAndSelect('reservation.book', 'book')
      .leftJoinAndSelect('reservation.user', 'user')
      .orderBy('reservation.reservedAt', 'ASC');

    // Si c'est un STUDENT, ne montrer que ses réservations
    if (role === 'STUDENT' && userId) {
      queryBuilder.where('reservation.userId = :userId', { userId });
    }

    return queryBuilder.getMany();
  }

  async findOne(id: string, userId?: string, role?: string): Promise<Reservation> {
    const reservation = await this.reservationsRepository.findOne({
      where: { id },
      relations: ['book', 'user'],
    });

    if (!reservation) {
      throw new NotFoundException(`Réservation avec l'ID ${id} introuvable`);
    }

    // Un STUDENT ne peut voir que ses propres réservations
    if (role === 'STUDENT' && reservation.userId !== userId) {
      throw new BadRequestException('Vous ne pouvez consulter que vos propres réservations');
    }

    return reservation;
  }

  async findMyReservations(userId: string): Promise<Reservation[]> {
    return this.reservationsRepository.find({
      where: { userId },
      relations: ['book'],
      order: { reservedAt: 'ASC' },
    });
  }

  async cancel(id: string, userId: string, role: string): Promise<Reservation> {
    const reservation = await this.reservationsRepository.findOne({
      where: { id },
    });

    if (!reservation) {
      throw new NotFoundException(`Réservation avec l'ID ${id} introuvable`);
    }

    // Vérifier les permissions : un STUDENT ne peut annuler que ses propres réservations
    if (role === 'STUDENT' && reservation.userId !== userId) {
      throw new BadRequestException('Vous ne pouvez annuler que vos propres réservations');
    }

    if (reservation.status !== ReservationStatus.PENDING) {
      throw new BadRequestException('Seules les réservations en attente peuvent être annulées');
    }

    reservation.status = ReservationStatus.CANCELLED;
    const updatedReservation = await this.reservationsRepository.save(reservation);

    // Enregistrer l'activité
    const book = await this.booksRepository.findOne({ where: { id: reservation.bookId } });
    if (book) {
      await this.logActivity(
        userId,
        ActivityType.RESERVATION_CANCELLED,
        `Annulation de la réservation du livre "${book.title}" (ISBN: ${book.isbn})`,
      );
    }

    const result = await this.reservationsRepository.findOne({
      where: { id: updatedReservation.id },
      relations: ['book', 'user'],
    });

    if (!result) {
      throw new NotFoundException('Réservation introuvable après mise à jour');
    }

    return result;
  }

  async fulfill(id: string, userId: string, autoCreateBorrowing: boolean = true): Promise<Reservation> {
    const reservation = await this.reservationsRepository.findOne({
      where: { id },
      relations: ['book'],
    });

    if (!reservation) {
      throw new NotFoundException(`Réservation avec l'ID ${id} introuvable`);
    }

    if (reservation.status !== ReservationStatus.PENDING) {
      throw new BadRequestException('Seules les réservations en attente peuvent être satisfaites');
    }

    // Vérifier qu'il y a des exemplaires disponibles
    if (reservation.book.availableCopies <= 0) {
      throw new BadRequestException('Aucun exemplaire disponible pour satisfaire cette réservation');
    }

    reservation.status = ReservationStatus.FULFILLED;
    await this.reservationsRepository.save(reservation);

    // Créer automatiquement un emprunt pour l'utilisateur
    if (autoCreateBorrowing) {
      try {
        await this.borrowingsService.create(
          { bookId: reservation.bookId },
          reservation.userId,
        );
      } catch (error) {
        // Si la création de l'emprunt échoue, on garde la réservation comme satisfaite
        // mais on log l'erreur
        console.error('Erreur lors de la création automatique de l\'emprunt:', error);
      }
    }

    // Enregistrer l'activité
    await this.logActivity(
      userId,
      ActivityType.RESERVATION_FULFILLED,
      `Réservation satisfaite pour le livre "${reservation.book.title}" (ISBN: ${reservation.book.isbn})`,
    );

    const result = await this.reservationsRepository.findOne({
      where: { id: reservation.id },
      relations: ['book', 'user'],
    });

    if (!result) {
      throw new NotFoundException('Réservation introuvable après mise à jour');
    }

    return result;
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
