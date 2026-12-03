import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from './auth/decorators/public.decorator';
import { AppService } from './app.service';

@ApiTags('app')
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  /** Public health/liveness check. */
  @Public()
  @Get(['', 'health'])
  getHello(): string {
    return this.appService.getHello();
  }
}
