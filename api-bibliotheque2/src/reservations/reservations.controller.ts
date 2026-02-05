import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  UseGuards,
  Patch,
} from '@nestjs/common';
import { ReservationsService } from './reservations.service';
import { CreateReservationDto } from './dto/create-reservation.dto';
import { AuthGuard } from '../common/guards/auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { UserRole } from '../enums/user-role.enum';
import { User } from '../entities/user.entity';

@Controller('reservations')
@UseGuards(AuthGuard, RolesGuard)
export class ReservationsController {
  constructor(private readonly reservationsService: ReservationsService) {}

  @Post()
  @Roles(UserRole.STUDENT, UserRole.LIBRARIAN, UserRole.ADMIN)
  create(@Body() createReservationDto: CreateReservationDto, @CurrentUser() user: User) {
    return this.reservationsService.create(createReservationDto, user.id);
  }

  @Get()
  findAll(@CurrentUser() user: User) {
    // LIBRARIAN et ADMIN voient toutes les réservations, STUDENT seulement les siennes
    if (user.role === UserRole.STUDENT) {
      return this.reservationsService.findMyReservations(user.id);
    }
    return this.reservationsService.findAll(user.id, user.role);
  }

  @Get('mine')
  @Roles(UserRole.STUDENT, UserRole.LIBRARIAN, UserRole.ADMIN)
  findMyReservations(@CurrentUser() user: User) {
    return this.reservationsService.findMyReservations(user.id);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @CurrentUser() user: User) {
    return this.reservationsService.findOne(id, user.id, user.role);
  }

  @Patch(':id/cancel')
  @Roles(UserRole.STUDENT, UserRole.LIBRARIAN, UserRole.ADMIN)
  cancel(@Param('id') id: string, @CurrentUser() user: User) {
    return this.reservationsService.cancel(id, user.id, user.role);
  }

  @Patch(':id/fulfill')
  @Roles(UserRole.LIBRARIAN, UserRole.ADMIN)
  fulfill(@Param('id') id: string, @CurrentUser() user: User) {
    return this.reservationsService.fulfill(id, user.id);
  }
}
