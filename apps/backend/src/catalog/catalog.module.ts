import { Module } from '@nestjs/common';
import { PricesModule } from '../prices/prices.module.js';
import { CatalogController } from './catalog.controller.js';
import { CatalogService } from './catalog.service.js';

@Module({ imports: [PricesModule], controllers: [CatalogController], providers: [CatalogService] })
export class CatalogModule {}
