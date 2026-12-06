import { Module } from '@nestjs/common';
import { EmployeeController } from './employee.controller.js';
import { EmployeeShiftsService } from './employee-shifts.service.js';

@Module({
  controllers: [EmployeeController],
  providers: [EmployeeShiftsService],
})
export class EmployeeModule {}
