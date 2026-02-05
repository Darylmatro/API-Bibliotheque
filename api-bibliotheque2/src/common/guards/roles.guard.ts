import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '../../enums/user-role.enum';
import { ROLES_KEY } from '../decorators/roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.session?.user;

    if (!user) {
      return false;
    }

    const userRole = user.role;

    // ADMIN a tous les droits
    if (userRole === UserRole.ADMIN) {
      return true;
    }

    // LIBRARIAN a les droits de STUDENT + ses propres droits
    if (userRole === UserRole.LIBRARIAN) {
      return requiredRoles.includes(UserRole.LIBRARIAN) || requiredRoles.includes(UserRole.STUDENT);
    }

    // STUDENT a seulement ses propres droits
    if (userRole === UserRole.STUDENT) {
      return requiredRoles.includes(UserRole.STUDENT);
    }

    return false;
  }
}
