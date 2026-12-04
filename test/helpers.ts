import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import Database from 'better-sqlite3';
import { randomUUID } from 'crypto';
import { rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import request from 'supertest';
import { buildSchemaSql } from '../scripts/schema-sql';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup';

export interface TestCtx { app: INestApplication; prisma: PrismaService; http: () => ReturnType<typeof request>; close: () => Promise<void> }

export async function makeApp(): Promise<TestCtx> {
  const file = join(tmpdir(), `gradshark-${randomUUID()}.db`);
  const db = new Database(file);
  db.exec(await buildSchemaSql());
  db.close();
  process.env.DATABASE_URL = `file:${file}`;
  process.env.DEV_FIXED_OTP = 'true';
  process.env.NODE_ENV = 'test';
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = mod.createNestApplication();
  setupApp(app);
  await app.init();
  return {
    app, prisma: app.get(PrismaService), http: () => request(app.getHttpServer()),
    close: async () => { await app.close(); rmSync(file, { force: true }); },
  };
}

export async function login(c: TestCtx, email: string): Promise<string> {
  await c.http().post('/api/auth/otp/request').send({ email }).expect(200);
  const r = await c.http().post('/api/auth/otp/verify').send({ email, code: '123456' }).expect(200);
  return r.body.token as string;
}
export const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

export const D = (iso: string) => new Date(iso);

/** A small but complete world used by the privacy, lifecycle and permission tests. */
export async function seedWorld(c: TestCtx) {
  const p = c.prisma;
  const mk = (name: string, email: string, role: string, extra: Record<string, unknown> = {}) =>
    p.user.create({ data: { name, email, role, status: 'active', ...extra } });
  const admin = await mk('Admin', 'admin@fci.kfs.edu.eg', 'admin');
  const doc1 = await mk('Dr. One', 'doc1@fci.kfs.edu.eg', 'doctor', { department: 'Computer Science' });
  const doc2 = await mk('Dr. Two', 'doc2@fci.kfs.edu.eg', 'doctor', { department: 'Information Systems' });
  const lead = await mk('Lena Leader', 'lena@fci.kfs.edu.eg', 'student', { department: 'Computer Science' });
  const mem = await mk('Mona Member', 'mona@fci.kfs.edu.eg', 'student', { department: 'Computer Science' });
  const out = await mk('Omar Outsider', 'omar@fci.kfs.edu.eg', 'student', { department: 'Information Systems' });
  const vco = await p.company.create({ data: { name: 'VerifiedCo', domain: 'v.com', workEmail: 'hr@v.com', registrationNumber: '1', website: 'https://v.com', status: 'verified', jobFairs: [], about: '' } });
  const uco = await p.company.create({ data: { name: 'NewCo', domain: 'n.com', workEmail: 'hr@n.com', registrationNumber: '2', website: 'https://n.com', status: 'unverified', jobFairs: [], about: '' } });
  const vcu = await mk('V Contact', 'hr@v.com', 'company', { companyId: vco.id });
  const ucu = await mk('N Contact', 'hr@n.com', 'company', { companyId: uco.id });

  let n = 0;
  async function project(name: string, status: string, privacy: string, supervisorId = doc1.id, leaderId = lead.id, memberId: string | null = mem.id) {
    n++;
    const proj = await p.project.create({
      data: {
        name, field: 'AI', readiness: 'prototype', status, privacy, department: 'Computer Science', problem: 'P', solution: 'S',
        results: [], technologies: ['NestJS'], supervisorId, academicYear: '2026/2027',
        evidence: [
          { id: 'e1', kind: 'github', label: 'Code', url: 'https://github.com/x/y', allowed: true },
          { id: 'e2', kind: 'report', label: 'Report', url: 'https://x.test/private.pdf', allowed: false },
        ],
        publishedAt: status === 'published' ? new Date() : null,
        review: status === 'published' ? { decision: 'approved', consentGiven: true } : undefined,
        team: {
          create: {
            name: `${name} Team`, joinCode: `CODE${n}XY`, joinCodeExpiresAt: new Date(Date.now() + 7 * 86_400_000),
            startDate: new Date(), endDate: new Date(Date.now() + 200 * 86_400_000),
            members: { create: [{ studentId: leaderId, state: 'active', isLeader: true }, ...(memberId ? [{ studentId: memberId, state: 'active', isLeader: false }] : [])] },
          },
        },
      },
      include: { team: true },
    });
    return proj;
  }
  return { admin, doc1, doc2, lead, mem, out, vco, uco, vcu, ucu, project };
}
