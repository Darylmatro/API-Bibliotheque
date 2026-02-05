import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  UseGuards,
  Patch,
  Query,
} from '@nestjs/common';
import { BorrowingsService } from './borrowings.service';
import { CreateBorrowingDto } from './dto/create-borrowing.dto';
import { AuthGuard } from '../common/guards/auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { UserRole } from '../enums/user-role.enum';
import { User } from '../entities/user.entity';
import { BorrowingStatus } from '../enums/borrowing-status.enum';

@Controller('borrowings')
@UseGuards(AuthGuard, RolesGuard)
export class BorrowingsController {
  constructor(private readonly borrowingsService: BorrowingsService) {}

  @Post()
  @Roles(UserRole.STUDENT, UserRole.LIBRARIAN, UserRole.ADMIN)
  create(@Body() createBorrowingDto: CreateBorrowingDto, @CurrentUser() user: User) {
    return this.borrowingsService.create(createBorrowingDto, user.id);
  }

  @Get()
  findAll(
    @CurrentUser() user: User,
    @Query('status') status?: BorrowingStatus,
    @Query('userId') userId?: string,
    @Query('bookId') bookId?: string,
  ) {
    // LIBRARIAN et ADMIN voient tous les emprunts, STUDENT seulement les siens
    if (user.role === UserRole.STUDENT) {
      return this.borrowingsService.findMyBorrowings(user.id);
    }

    const filters: {
      status?: BorrowingStatus;
      userId?: string;
      bookId?: string;
    } = {};

    if (status) {
      filters.status = status;
    }
    if (userId) {
      filters.userId = userId;
    }
    if (bookId) {
      filters.bookId = bookId;
    }

    return this.borrowingsService.findAll(
      user.id,
      user.role,
      Object.keys(filters).length > 0 ? filters : undefined,
    );
  }

  @Get('mine')
  @Roles(UserRole.STUDENT, UserRole.LIBRARIAN, UserRole.ADMIN)
  findMyBorrowings(@CurrentUser() user: User) {
    return this.borrowingsService.findMyBorrowings(user.id);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @CurrentUser() user: User) {
    return this.borrowingsService.findOne(id, user.id, user.role);
  }

  @Patch(':id/return')
  @Roles(UserRole.STUDENT, UserRole.LIBRARIAN, UserRole.ADMIN)
  returnBorrowing(@Param('id') id: string, @CurrentUser() user: User) {
    return this.borrowingsService.returnBorrowing(id, user.id, user.role);
  }

  @Get('overdue')
  @Roles(UserRole.LIBRARIAN, UserRole.ADMIN)
  findOverdue() {
    return this.borrowingsService.findOverdue();
  }
}
