import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AllExceptionsFilter } from './common/all-exceptions.filter';
import { makeValidationPipe } from './validation';

export function setupApp(app: INestApplication, withDocs = false) {
  app.setGlobalPrefix('api');
  app.useGlobalPipes(makeValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableCors();
  if (withDocs) {
    const doc = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('GradShark API').setVersion('0.1.0').addBearerAuth().build());
    SwaggerModule.setup('api/docs', app, doc);
  }
}
