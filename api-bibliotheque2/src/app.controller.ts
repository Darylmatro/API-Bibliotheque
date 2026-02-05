import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service';
import { InjectConnection } from '@nestjs/typeorm';
import { Connection } from 'typeorm';

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    @InjectConnection()
    private readonly connection: Connection,
  ) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('health')
  async checkHealth() {
    const isConnected = this.connection.isConnected;
    const dbName = this.connection.options.database;
    
    return {
      status: 'ok',
      database: {
        connected: isConnected,
        name: dbName,
        type: this.connection.options.type,
      },
      timestamp: new Date().toISOString(),
    };
  }
}
