import {
  Controller,
  Get,
  UseGuards,
  Query,
  Param,
} from '@nestjs/common';
import { StatisticsService } from './statistics.service';
import { AuthGuard } from '../common/guards/auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { UserRole } from '../enums/user-role.enum';
import { User } from '../entities/user.entity';

@Controller('statistics')
@UseGuards(AuthGuard, RolesGuard)
export class StatisticsController {
  constructor(private readonly statisticsService: StatisticsService) {}

  // Statistiques pour STUDENT
  @Get('student')
  @Roles(UserRole.STUDENT, UserRole.LIBRARIAN, UserRole.ADMIN)
  getStudentStatistics(@CurrentUser() user: User) {
    return this.statisticsService.getStudentStatistics(user.id);
  }

  // Statistiques pour LIBRARIAN et ADMIN
  @Get('librarian')
  @Roles(UserRole.LIBRARIAN, UserRole.ADMIN)
  getLibrarianStatistics() {
    return this.statisticsService.getLibrarianStatistics();
  }

  @Get('librarian/most-borrowed')
  @Roles(UserRole.LIBRARIAN, UserRole.ADMIN)
  getMostBorrowedBooks(@Query('limit') limit?: string) {
    const limitNumber = limit ? parseInt(limit, 10) : 10;
    return this.statisticsService.getMostBorrowedBooks(limitNumber);
  }

  @Get('librarian/books/:bookId')
  @Roles(UserRole.LIBRARIAN, UserRole.ADMIN)
  getBookStatistics(@Param('bookId') bookId: string) {
    return this.statisticsService.getBookStatistics(bookId);
  }

  // Statistiques pour ADMIN uniquement
  @Get('admin')
  @Roles(UserRole.ADMIN)
  getAdminStatistics() {
    return this.statisticsService.getAdminStatistics();
  }

  @Get('admin/most-active-users')
  @Roles(UserRole.ADMIN)
  getMostActiveUsers(@Query('limit') limit?: string) {
    const limitNumber = limit ? parseInt(limit, 10) : 10;
    return this.statisticsService.getMostActiveUsers(limitNumber);
  }
}
