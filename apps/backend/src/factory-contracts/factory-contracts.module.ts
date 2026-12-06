import { Module } from '@nestjs/common';
import { FactoryContractsController } from './factory-contracts.controller.js';
import { FactoryContractsService } from './factory-contracts.service.js';

@Module({
  controllers: [FactoryContractsController],
  providers: [FactoryContractsService],
})
export class FactoryContractsModule {}
