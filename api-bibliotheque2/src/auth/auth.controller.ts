import { Controller, Post, Body, Get, UseGuards, Session, Delete } from '@nestjs/common';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { AuthGuard } from '../common/guards/auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { User } from '../entities/user.entity';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  async register(@Body() registerDto: RegisterDto) {
    return this.authService.register(registerDto);
  }

  @Post('login')
  async login(@Body() loginDto: LoginDto, @Session() session: any) {
    return this.authService.login(loginDto, session);
  }

  @Post('logout')
  @UseGuards(AuthGuard)
  async logout(@Session() session: any) {
    return this.authService.logout(session);
  }

  @Get('profile')
  @UseGuards(AuthGuard)
  async getProfile(@Session() session: any) {
    return this.authService.getProfile(session);
  }

  @Post('create-first-admin')
  async createFirstAdmin(@Body() registerDto: RegisterDto) {
    return this.authService.createFirstAdmin(registerDto);
  }
}
