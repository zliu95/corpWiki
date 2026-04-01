import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthController } from './auth.controller';
import { MockAuthGuard } from './mock-auth.guard';

@Global()
@Module({
  controllers: [AuthController],
  providers: [
    {
      provide: APP_GUARD,
      useClass: MockAuthGuard,
    },
  ],
  exports: [],
})
export class AuthModule {}

