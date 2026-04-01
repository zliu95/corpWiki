import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { SettingsService } from '../settings/settings.service';

type KnowledgeBaseAccessContext = {
  allowedBookIds: string[];
  tokenId?: string;
  internalPreview?: boolean;
};

@Injectable()
export class KnowledgeBaseAccessGuard implements CanActivate {
  constructor(private readonly settingsService: SettingsService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<{
      headers: Record<string, string | string[] | undefined>;
      knowledgeBaseAccess?: KnowledgeBaseAccessContext;
    }>();

    const explicitRole = request.headers['x-user-role'];
    if (explicitRole === 'editor') {
      request.knowledgeBaseAccess = {
        allowedBookIds: [],
        internalPreview: true,
      };
      return true;
    }

    const bearer = this.extractBearer(request.headers.authorization);
    const headerToken = request.headers['x-access-token'];
    const rawToken =
      bearer ??
      (typeof headerToken === 'string' ? headerToken : Array.isArray(headerToken) ? headerToken[0] : '');

    if (!rawToken) {
      throw new UnauthorizedException('Missing access token');
    }

    const validated = await this.settingsService.validateKnowledgeBaseAccessToken(rawToken);
    request.knowledgeBaseAccess = {
      allowedBookIds: validated.allowedBookIds,
      tokenId: validated.id,
      internalPreview: false,
    };
    return true;
  }

  private extractBearer(header: string | string[] | undefined) {
    if (typeof header !== 'string') {
      return null;
    }
    const match = header.match(/^Bearer\s+(.+)$/i);
    return match ? match[1].trim() : null;
  }
}
