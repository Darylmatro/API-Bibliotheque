import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Review } from '../entities/review.entity';
import { Book } from '../entities/book.entity';
import { User } from '../entities/user.entity';
import { CreateReviewDto } from './dto/create-review.dto';
import { UpdateReviewDto } from './dto/update-review.dto';
import { Borrowing } from '../entities/borrowing.entity';
import { BorrowingStatus } from '../enums/borrowing-status.enum';
import { ActivityLog } from '../entities/activity-log.entity';
import { ActivityType } from '../enums/activity-type.enum';

@Injectable()
export class ReviewsService {
  constructor(
    @InjectRepository(Review)
    private reviewsRepository: Repository<Review>,
    @InjectRepository(Book)
    private booksRepository: Repository<Book>,
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    @InjectRepository(Borrowing)
    private borrowingsRepository: Repository<Borrowing>,
    @InjectRepository(ActivityLog)
    private activityLogRepository: Repository<ActivityLog>,
  ) {}

  async create(bookId: string, createReviewDto: CreateReviewDto, userId: string): Promise<Review> {
    // Vérifier que le livre existe
    const book = await this.booksRepository.findOne({
      where: { id: bookId },
    });

    if (!book) {
      throw new NotFoundException(`Livre avec l'ID ${bookId} introuvable`);
    }

    // Vérifier qu'il n'y a pas déjà un avis pour cet utilisateur et ce livre
    const existingReview = await this.reviewsRepository.findOne({
      where: {
        userId,
        bookId,
      },
    });

    if (existingReview) {
      throw new BadRequestException('Vous avez déjà donné un avis pour ce livre');
    }

    // Vérifier que l'utilisateur a emprunté ce livre au moins une fois
    const hasBorrowed = await this.borrowingsRepository.findOne({
      where: {
        userId,
        bookId,
        status: BorrowingStatus.RETURNED,
      },
    });

    if (!hasBorrowed) {
      throw new ForbiddenException('Vous devez avoir emprunté ce livre pour pouvoir le noter');
    }

    // Créer l'avis
    const review = this.reviewsRepository.create({
      userId,
      bookId,
      ...createReviewDto,
    });

    const savedReview = await this.reviewsRepository.save(review);

    // Enregistrer l'activité
    await this.logActivity(
      userId,
      ActivityType.REVIEW_ADDED,
      `Ajout d'un avis pour le livre "${book.title}" (ISBN: ${book.isbn})`,
    );

    const result = await this.reviewsRepository.findOne({
      where: { id: savedReview.id },
      relations: ['book', 'user'],
    });

    if (!result) {
      throw new NotFoundException('Avis introuvable après création');
    }

    return result;
  }

  async findAll(bookId?: string): Promise<Review[]> {
    const queryBuilder = this.reviewsRepository
      .createQueryBuilder('review')
      .leftJoinAndSelect('review.book', 'book')
      .leftJoinAndSelect('review.user', 'user')
      .orderBy('review.createdAt', 'DESC');

    if (bookId) {
      queryBuilder.where('review.bookId = :bookId', { bookId });
    }

    return queryBuilder.getMany();
  }

  async findOne(id: string): Promise<Review> {
    const review = await this.reviewsRepository.findOne({
      where: { id },
      relations: ['book', 'user'],
    });

    if (!review) {
      throw new NotFoundException(`Avis avec l'ID ${id} introuvable`);
    }

    return review;
  }

  async findByBook(bookId: string): Promise<Review[]> {
    return this.reviewsRepository.find({
      where: { bookId },
      relations: ['user'],
      order: { createdAt: 'DESC' },
    });
  }

  async update(id: string, updateReviewDto: UpdateReviewDto, userId: string, role: string): Promise<Review> {
    const review = await this.reviewsRepository.findOne({
      where: { id },
    });

    if (!review) {
      throw new NotFoundException(`Avis avec l'ID ${id} introuvable`);
    }

    // Vérifier les permissions : un utilisateur ne peut modifier que son propre avis
    // Un LIBRARIAN ou ADMIN peut modifier n'importe quel avis
    if (role === 'STUDENT' && review.userId !== userId) {
      throw new ForbiddenException('Vous ne pouvez modifier que vos propres avis');
    }

    Object.assign(review, updateReviewDto);
    const updatedReview = await this.reviewsRepository.save(review);

    const result = await this.reviewsRepository.findOne({
      where: { id: updatedReview.id },
      relations: ['book', 'user'],
    });

    if (!result) {
      throw new NotFoundException('Avis introuvable après mise à jour');
    }

    return result;
  }

  async remove(id: string, userId: string, role: string): Promise<void> {
    const review = await this.reviewsRepository.findOne({
      where: { id },
      relations: ['book'],
    });

    if (!review) {
      throw new NotFoundException(`Avis avec l'ID ${id} introuvable`);
    }

    // Vérifier les permissions : un utilisateur ne peut supprimer que son propre avis
    // Un LIBRARIAN ou ADMIN peut supprimer n'importe quel avis
    if (role === 'STUDENT' && review.userId !== userId) {
      throw new ForbiddenException('Vous ne pouvez supprimer que vos propres avis');
    }

    await this.reviewsRepository.remove(review);

    // Enregistrer l'activité
    await this.logActivity(
      userId,
      ActivityType.REVIEW_DELETED,
      `Suppression d'un avis pour le livre "${review.book.title}" (ISBN: ${review.book.isbn})`,
    );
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
