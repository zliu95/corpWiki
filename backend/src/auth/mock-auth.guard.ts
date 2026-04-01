import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { RequestUser } from '../common/types/request-user.type';

@Injectable()
export class MockAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{
      headers: Record<string, string | string[] | undefined>;
      user?: RequestUser;
    }>();

    const headerUserId = request.headers['x-user-id'];
    const headerRole = request.headers['x-user-role'];
    const headerEmail = request.headers['x-user-email'];
    const headerDisplayName = request.headers['x-user-name'];

    request.user = {
      id:
        typeof headerUserId === 'string'
          ? headerUserId
          : '00000000-0000-0000-0000-000000000001',
      role:
        headerRole === 'viewer' || headerRole === 'editor'
          ? headerRole
          : 'editor',
      email: typeof headerEmail === 'string' ? headerEmail : 'editor@example.com',
      displayName:
        typeof headerDisplayName === 'string'
          ? headerDisplayName
          : 'Default Editor',
    };

    return true;
  }
}

