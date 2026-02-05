import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Book } from '../entities/book.entity';
import { CreateBookDto } from './dto/create-book.dto';
import { UpdateBookDto } from './dto/update-book.dto';
import { ActivityLog } from '../entities/activity-log.entity';
import { ActivityType } from '../enums/activity-type.enum';

@Injectable()
export class BooksService {
  constructor(
    @InjectRepository(Book)
    private booksRepository: Repository<Book>,
    @InjectRepository(ActivityLog)
    private activityLogRepository: Repository<ActivityLog>,
  ) {}

  async create(createBookDto: CreateBookDto, userId: string): Promise<Book> {
    // Vérifier si l'ISBN existe déjà
    const existingBook = await this.booksRepository.findOne({
      where: { isbn: createBookDto.isbn },
    });

    if (existingBook) {
      throw new BadRequestException('Un livre avec cet ISBN existe déjà');
    }

    const book = this.booksRepository.create({
      ...createBookDto,
      availableCopies: createBookDto.totalCopies, // Initialement, tous les exemplaires sont disponibles
    });

    const savedBook = await this.booksRepository.save(book);

    // Enregistrer l'activité
    await this.logActivity(
      userId,
      ActivityType.BOOK_CREATED,
      `Création du livre "${savedBook.title}" (ISBN: ${savedBook.isbn})`,
    );

    return savedBook;
  }

  async findAll(availableOnly?: boolean): Promise<Book[]> {
    const queryBuilder = this.booksRepository
      .createQueryBuilder('book')
      .orderBy('book.title', 'ASC');

    if (availableOnly === true) {
      queryBuilder.where('book.availableCopies > 0');
    }

    return queryBuilder.getMany();
  }

  async findOne(id: string): Promise<Book> {
    const book = await this.booksRepository.findOne({
      where: { id },
      relations: ['reviews'],
    });

    if (!book) {
      throw new NotFoundException(`Livre avec l'ID ${id} introuvable`);
    }

    return book;
  }

  async findByIsbn(isbn: string): Promise<Book | null> {
    return this.booksRepository.findOne({
      where: { isbn },
    });
  }

  async update(
    id: string,
    updateBookDto: UpdateBookDto,
    userId: string,
  ): Promise<Book> {
    const book = await this.booksRepository.findOne({ where: { id } });

    if (!book) {
      throw new NotFoundException(`Livre avec l'ID ${id} introuvable`);
    }

    // Si le nombre total d'exemplaires change, ajuster les copies disponibles
    if (updateBookDto.totalCopies !== undefined) {
      const difference = updateBookDto.totalCopies - book.totalCopies;
      book.availableCopies = Math.max(0, book.availableCopies + difference);
    }

    // Vérifier si l'ISBN existe déjà (si modifié)
    if (updateBookDto.isbn && updateBookDto.isbn !== book.isbn) {
      const existingBook = await this.booksRepository.findOne({
        where: { isbn: updateBookDto.isbn },
      });

      if (existingBook) {
        throw new BadRequestException('Un livre avec cet ISBN existe déjà');
      }
    }

    Object.assign(book, updateBookDto);
    const updatedBook = await this.booksRepository.save(book);

    // Enregistrer l'activité
    await this.logActivity(
      userId,
      ActivityType.BOOK_UPDATED,
      `Modification du livre "${updatedBook.title}" (ISBN: ${updatedBook.isbn})`,
    );

    return updatedBook;
  }

  async remove(id: string, userId: string): Promise<void> {
    const book = await this.booksRepository.findOne({ where: { id } });

    if (!book) {
      throw new NotFoundException(`Livre avec l'ID ${id} introuvable`);
    }

    // Vérifier s'il y a des emprunts actifs
    const activeBorrowings = await this.booksRepository
      .createQueryBuilder('book')
      .leftJoin('book.borrowings', 'borrowing')
      .where('book.id = :id', { id })
      .andWhere('borrowing.status = :status', { status: 'ACTIVE' })
      .getCount();

    if (activeBorrowings > 0) {
      throw new BadRequestException(
        'Impossible de supprimer un livre avec des emprunts actifs',
      );
    }

    await this.booksRepository.remove(book);

    // Enregistrer l'activité
    await this.logActivity(
      userId,
      ActivityType.BOOK_DELETED,
      `Suppression du livre "${book.title}" (ISBN: ${book.isbn})`,
    );
  }

  async decrementAvailableCopies(bookId: string): Promise<void> {
    const book = await this.booksRepository.findOne({ where: { id: bookId } });
    if (book && book.availableCopies > 0) {
      book.availableCopies -= 1;
      await this.booksRepository.save(book);
    }
  }

  async incrementAvailableCopies(bookId: string): Promise<void> {
    const book = await this.booksRepository.findOne({ where: { id: bookId } });
    if (book) {
      book.availableCopies += 1;
      // S'assurer qu'on ne dépasse pas le total
      if (book.availableCopies > book.totalCopies) {
        book.availableCopies = book.totalCopies;
      }
      await this.booksRepository.save(book);
    }
  }

  private async logActivity(
    userId: string,
    actionType: ActivityType,
    details: string,
  ): Promise<void> {
    const activityLog = this.activityLogRepository.create({
      userId,
      actionType,
      details,
    });
    await this.activityLogRepository.save(activityLog);
  }
}
