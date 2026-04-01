import { Controller, Get, UseGuards } from '@nestjs/common';
import { CurrentUser } from './current-user.decorator';
import { MockAuthGuard } from './mock-auth.guard';
import { RequestUser } from '../common/types/request-user.type';

@Controller('auth')
@UseGuards(MockAuthGuard)
export class AuthController {
  @Get('me')
  getCurrentUser(@CurrentUser() user: RequestUser): RequestUser {
    return user;
  }
}

