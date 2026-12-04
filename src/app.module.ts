import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { CommonModule } from './common/common.module';
import { ProjectsModule } from './projects/projects.module';
import { AdminModule } from './admin/admin.module';
import { EventsModule } from './events/events.module';
import { CompanyModule } from './company/company.module';
import { DoctorModule } from './doctor/doctor.module';
import { ChallengesModule } from './challenges/challenges.module';
import { NotificationsModule } from './notifications/notifications.module';
import { UsersModule } from './users/users.module';
import { CommunicationModule } from './communication/communication.module';
import { ReportsModule } from './reports/reports.module';
import { TasksModule } from './tasks/tasks.module';
import { TeamsModule } from './teams/teams.module';

@Module({ imports: [CommonModule, AuthModule, ProjectsModule, TeamsModule, TasksModule, ReportsModule, CommunicationModule, NotificationsModule, UsersModule, ChallengesModule, DoctorModule, CompanyModule, EventsModule, AdminModule] })
export class AppModule {}
