import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../entities/user.entity';
import { UserRole } from '../enums/user-role.enum';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import * as bcrypt from 'bcrypt';
import { ActivityType } from '../enums/activity-type.enum';
import { ActivityLog } from '../entities/activity-log.entity';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    @InjectRepository(ActivityLog)
    private activityLogRepository: Repository<ActivityLog>,
  ) {}

  async create(createUserDto: CreateUserDto, createdBy?: User): Promise<User> {
    // Vérifier si l'email existe déjà
    const existingUser = await this.usersRepository.findOne({
      where: { email: createUserDto.email },
    });

    if (existingUser) {
      throw new BadRequestException('Cet email est déjà utilisé');
    }

    // Hacher le mot de passe
    const hashedPassword = await bcrypt.hash(createUserDto.password, 10);

    // Créer l'utilisateur
    const user = this.usersRepository.create({
      ...createUserDto,
      password: hashedPassword,
      role: createUserDto.role || UserRole.STUDENT,
      // Les admins créés sont automatiquement whitelistés
      isWhitelisted:
        createUserDto.role === UserRole.ADMIN
          ? true
          : (createUserDto.isWhitelisted ?? false),
    });

    const savedUser = await this.usersRepository.save(user);

    // Enregistrer l'activité
    if (createdBy) {
      await this.logActivity(
        createdBy.id,
        ActivityType.USER_CREATED,
        `Création de l'utilisateur ${savedUser.email} avec le rôle ${savedUser.role}`,
      );
    }

    // Exclure le mot de passe de la réponse
    const { password, ...result } = savedUser;
    return result as User;
  }

  async findAll(): Promise<User[]> {
    const users = await this.usersRepository.find({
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
    return users;
  }

  async findOne(id: string): Promise<User> {
    const user = await this.usersRepository.findOne({
      where: { id },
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
      throw new NotFoundException(
        `L'utilisateur avec l'ID ${id} est introuvable`,
      );
    }

    return user;
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.usersRepository.findOne({
      where: { email },
    });
  }

  async update(
    id: string,
    updateUserDto: UpdateUserDto,
    updatedBy: User,
  ): Promise<User> {
    const user = await this.usersRepository.findOne({ where: { id } });

    if (!user) {
      throw new NotFoundException(`Utilisateur avec l'ID ${id} introuvable`);
    }

    // Un admin ne peut pas modifier son propre statut whitelist
    if (
      updateUserDto.isWhitelisted !== undefined &&
      updatedBy &&
      updatedBy.id === id
    ) {
      throw new ForbiddenException(
        'Vous ne pouvez pas modifier votre propre statut whitelist',
      );
    }

    // Un admin ne peut pas être retiré de la whitelist
    if (updateUserDto.isWhitelisted === false && user.role === UserRole.ADMIN) {
      throw new ForbiddenException(
        'Un administrateur ne peut pas être retiré de la whitelist',
      );
    }

    // Vérifier si l'email existe déjà (si modifié)
    if (updateUserDto.email && updateUserDto.email !== user.email) {
      const existingUser = await this.usersRepository.findOne({
        where: { email: updateUserDto.email },
      });

      if (existingUser) {
        throw new BadRequestException('Cet email est déjà utilisé');
      }
    }

    // Mettre à jour les champs
    Object.assign(user, updateUserDto);

    const updatedUser = await this.usersRepository.save(user);

    // Enregistrer l'activité
    if (updatedBy) {
      if (updateUserDto.role && updateUserDto.role !== user.role) {
        await this.logActivity(
          updatedBy.id,
          ActivityType.USER_ROLE_UPDATED,
          `Rôle de l'utilisateur ${updatedUser.email} modifié de ${user.role} à ${updateUserDto.role}`,
        );
      }

      if (
        updateUserDto.isWhitelisted !== undefined &&
        updateUserDto.isWhitelisted !== user.isWhitelisted
      ) {
        await this.logActivity(
          updatedBy.id,
          ActivityType.USER_WHITELIST_UPDATED,
          `Statut whitelist de l'utilisateur ${updatedUser.email} modifié à ${updateUserDto.isWhitelisted}`,
        );
      }
    }

    // Exclure le mot de passe de la réponse
    const { password, ...result } = updatedUser;
    return result as User;
  }

  async remove(id: string, deletedBy: User): Promise<void> {
    const user = await this.usersRepository.findOne({ where: { id } });

    if (!user) {
      throw new NotFoundException(`Utilisateur avec l'ID ${id} introuvable`);
    }

    // Un admin ne peut pas supprimer son propre compte
    if (deletedBy && deletedBy.id === id) {
      throw new ForbiddenException(
        'Vous ne pouvez pas supprimer votre propre compte',
      );
    }

    await this.usersRepository.remove(user);

    // Enregistrer l'activité
    if (deletedBy) {
      await this.logActivity(
        deletedBy.id,
        ActivityType.USER_DELETED,
        `Suppression de l'utilisateur ${user.email}`,
      );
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
