import { Module } from '@nestjs/common';
import { InvoiceIssuer } from './invoice-issuer.js';
import { InvoicesController } from './invoices.controller.js';
import { InvoicesService } from './invoices.service.js';

@Module({
  controllers: [InvoicesController],
  providers: [InvoicesService, InvoiceIssuer],
  exports: [InvoiceIssuer],
})
export class InvoicesModule {}
