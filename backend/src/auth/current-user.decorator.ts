import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { RequestUser } from '../common/types/request-user.type';

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): RequestUser => {
    const request = context.switchToHttp().getRequest<{ user?: RequestUser }>();

    return (
      request.user ?? {
        id: '00000000-0000-0000-0000-000000000001',
        role: 'editor',
        email: 'editor@example.com',
        displayName: 'Default Editor',
      }
    );
  },
);

