import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../entities/user.entity';
import { UserRole } from '../enums/user-role.enum';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import * as bcrypt from 'bcrypt';
import { ActivityType } from '../enums/activity-type.enum';
import { ActivityLog } from '../entities/activity-log.entity';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    @InjectRepository(ActivityLog)
    private activityLogRepository: Repository<ActivityLog>,
  ) {}

  async register(registerDto: RegisterDto): Promise<Omit<User, 'password'>> {
    // Vérifier si l'email existe déjà
    const existingUser = await this.usersRepository.findOne({
      where: { email: registerDto.email },
    });

    if (existingUser) {
      throw new BadRequestException('Cet email est déjà utilisé');
    }

    // Hacher le mot de passe avec bcrypt
    const hashedPassword = await bcrypt.hash(registerDto.password, 10);

    // Créer l'utilisateur avec rôle STUDENT par défaut
    const user = this.usersRepository.create({
      ...registerDto,
      password: hashedPassword,
      role: UserRole.STUDENT,
      isWhitelisted: false,
    });

    const savedUser = await this.usersRepository.save(user);

    // Enregistrer l'activité
    await this.logActivity(
      savedUser.id,
      ActivityType.USER_CREATED,
      `Inscription de l'utilisateur ${savedUser.email}`,
    );

    // Exclure le mot de passe de la réponse
    const { password, ...result } = savedUser;
    return result;
  }

  async login(
    loginDto: LoginDto,
    session: any,
  ): Promise<Omit<User, 'password'>> {
    // Trouver l'utilisateur par email
    const user = await this.usersRepository.findOne({
      where: { email: loginDto.email },
    });

    if (!user) {
      throw new UnauthorizedException('Email ou mot de passe incorrect');
    }

    // Vérifier le mot de passe
    const isPasswordValid = await bcrypt.compare(
      loginDto.password,
      user.password,
    );

    if (!isPasswordValid) {
      throw new UnauthorizedException('Email ou mot de passe incorrect');
    }

    // Vérifier si l'utilisateur est whitelisté
    if (!user.isWhitelisted) {
      throw new UnauthorizedException(
        "Votre compte n'est pas autorisé à se connecter. Veuillez contacter un administrateur.",
      );
    }

    // Stocker l'utilisateur dans la session
    session.user = {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
      isWhitelisted: user.isWhitelisted,
    };

    // Enregistrer l'activité
    await this.logActivity(
      user.id,
      ActivityType.USER_LOGIN,
      `Connexion de l'utilisateur ${user.email}`,
    );

    // Exclure le mot de passe de la réponse
    const { password, ...result } = user;
    return result;
  }

  async logout(session: any): Promise<{ message: string }> {
    if (session.user) {
      const userId = session.user.id;
      const userEmail = session.user.email;

      // Enregistrer l'activité avant de détruire la session
      await this.logActivity(
        userId,
        ActivityType.USER_LOGOUT,
        `Déconnexion de l'utilisateur ${userEmail}`,
      );

      session.destroy((err: any) => {
        if (err) {
          console.error('Erreur lors de la destruction de la session:', err);
        }
      });

      return { message: 'Déconnexion réussie' };
    }
    return { message: 'Aucune session active' };
  }

  async getProfile(session: any): Promise<Omit<User, 'password'>> {
    if (!session.user) {
      throw new UnauthorizedException('Non authentifié');
    }

    const user = await this.usersRepository.findOne({
      where: { id: session.user.id },
      select: [
        'id',
        'email',
        'firstName',
        'lastName',
        'role',
        'isWhitelisted',
        'createdAt',
        'updatedAt',
      ],
    });

    if (!user) {
      throw new UnauthorizedException('Utilisateur introuvable');
    }

    return user;
  }

  async createFirstAdmin(
    registerDto: RegisterDto,
  ): Promise<Omit<User, 'password'>> {
    // Vérifier s'il existe déjà un admin
    const existingAdmin = await this.usersRepository.findOne({
      where: { role: UserRole.ADMIN },
    });

    if (existingAdmin) {
      throw new BadRequestException(
        'Un administrateur existe déjà. Utilisez la route /users pour créer des admins supplémentaires.',
      );
    }

    // Vérifier si l'email existe déjà
    const existingUser = await this.usersRepository.findOne({
      where: { email: registerDto.email },
    });

    if (existingUser) {
      throw new BadRequestException('Cet email est déjà utilisé');
    }

    // Hacher le mot de passe avec bcrypt
    const hashedPassword = await bcrypt.hash(registerDto.password, 10);

    // Créer l'admin (automatiquement whitelisté)
    const admin = this.usersRepository.create({
      ...registerDto,
      password: hashedPassword,
      role: UserRole.ADMIN,
      isWhitelisted: true,
    });

    const savedAdmin = await this.usersRepository.save(admin);

    // Enregistrer l'activité
    await this.logActivity(
      savedAdmin.id,
      ActivityType.USER_CREATED,
      `Création du premier administrateur ${savedAdmin.email}`,
    );

    // Exclure le mot de passe de la réponse
    const { password, ...result } = savedAdmin;
    return result;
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
