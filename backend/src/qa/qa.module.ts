import { Module } from '@nestjs/common';
import { SearchModule } from '../search/search.module';
import { QaController } from './qa.controller';
import { QaService } from './qa.service';

@Module({
  imports: [SearchModule],
  controllers: [QaController],
  providers: [QaService],
  exports: [QaService],
})
export class QaModule {}
