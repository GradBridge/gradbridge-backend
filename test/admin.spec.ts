import { bearer, login, makeApp, seedWorld, TestCtx } from './helpers';

type W = Awaited<ReturnType<typeof seedWorld>>;
const FUTURE = new Date('2031-01-01T00:00:00.000Z');

describe('admin endpoints', () => {
  let c: TestCtx; let w: W;
  const tok: Record<string, string> = {};
  beforeAll(async () => {
    c = await makeApp(); w = await seedWorld(c);
    for (const [k, e] of Object.entries({ admin: 'admin@fci.kfs.edu.eg', lead: 'lena@fci.kfs.edu.eg', doc1: 'doc1@fci.kfs.edu.eg', vco: 'hr@v.com', uco: 'hr@n.com' })) tok[k] = await login(c, e);
  });
  afterAll(() => c.close());

  const call = (who: string | null, method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, body?: object) => {
    let r = c.http()[method](`/api${path}`); if (who) r = r.set(bearer(tok[who])); return body ? r.send(body) : r;
  };
  const forbidden = async (who: string, method: any, path: string, body?: object) => {
    const r = await call(who, method, path, body);
    if (r.status !== 403) throw new Error(`${who} ${method.toUpperCase()} ${path} → ${r.status} ${JSON.stringify(r.body)}, expected 403`);
    expect(r.body.code).toBe('FORBIDDEN');
  };
  const challenge = (status: string) => c.prisma.challenge.create({ data: { companyId: w.vco.id, title: `Ch ${status}`, description: 'A challenge description', deadline: FUTURE, status } });

  // ------------------------------------------------------------ permissions
  describe('permissions (403)', () => {
    let ch: { id: string }, proj: Awaited<ReturnType<W['project']>>;
    beforeAll(async () => { ch = await challenge('pending_review'); proj = await w.project('adm-perm', 'defended', 'public'); });
    const adminOnly = () => [
      ['get', '/admin/users'], ['get', '/admin/companies'], ['get', '/admin/projects'], ['get', '/admin/audit'],
      ['patch', `/admin/users/${w.out.id}/status`, { status: 'suspended' }], ['post', '/admin/doctors', { name: 'Dr X', email: 'x@fci.kfs.edu.eg', department: 'Computer Science' }],
      ['post', `/admin/companies/${w.uco.id}/decision`, { verify: true }], ['post', `/admin/projects/${proj.id}/withdraw`], ['post', `/challenges/${ch.id}/review`, { approve: true }],
    ] as Array<[string, string, object?]>;
    it.each(['lead', 'doc1', 'vco', 'uco'])('%s cannot use admin endpoints', async (who) => {
      for (const [m, p, b] of adminOnly()) await forbidden(who, m, p, b);
    });
    it('visitors get 401', async () => { for (const [m, p, b] of adminOnly()) expect((await call(null, m as any, p, b)).status).toBe(401); });
    it('stats: admin and doctor only', async () => {
      expect((await call('admin', 'get', '/stats')).status).toBe(200);
      expect((await call('doc1', 'get', '/stats')).status).toBe(200);
      await forbidden('lead', 'get', '/stats'); await forbidden('vco', 'get', '/stats');
      expect((await call(null, 'get', '/stats')).status).toBe(401);
    });
    it('a company cannot review its own challenge; nothing changed', async () => {
      await forbidden('vco', 'post', `/challenges/${ch.id}/review`, { approve: true });
      expect((await c.prisma.challenge.findUnique({ where: { id: ch.id } }))!.status).toBe('pending_review');
      expect((await c.prisma.project.findUnique({ where: { id: proj.id } }))!.status).toBe('defended');
    });
  });

  // ------------------------------------------------------------ users
  describe('users', () => {
    it('list with filters; company users carry companyName, staff carry department', async () => {
      const all = (await call('admin', 'get', '/admin/users').expect(200)).body;
      expect(all.length).toBe(await c.prisma.user.count());
      expect(all.find((u: any) => u.email === 'hr@v.com')).toMatchObject({ role: 'company', companyName: 'VerifiedCo' });
      expect(all.find((u: any) => u.email === 'doc1@fci.kfs.edu.eg')).toMatchObject({ role: 'doctor', department: 'Computer Science', createdAt: expect.any(String) });
      expect((await call('admin', 'get', '/admin/users?role=doctor').expect(200)).body.every((u: any) => u.role === 'doctor')).toBe(true);
      expect((await call('admin', 'get', '/admin/users?q=LENA').expect(200)).body.map((u: any) => u.email)).toEqual(['lena@fci.kfs.edu.eg']);
      expect((await call('admin', 'get', '/admin/users?status=suspended').expect(200)).body).toEqual([]);
    });

    it('PRIVACY: suspending ends the user’s session at once and blocks new sign-ins; reactivating restores access', async () => {
      const t = await login(c, 'omar@fci.kfs.edu.eg');
      expect((await c.http().get('/api/auth/me').set(bearer(t))).status).toBe(200);
      const r = await call('admin', 'patch', `/admin/users/${w.out.id}/status`, { status: 'suspended' }).expect(200);
      expect(r.body).toMatchObject({ id: w.out.id, status: 'suspended', role: 'student' });
      expect((await c.http().get('/api/auth/me').set(bearer(t))).status).toBeGreaterThanOrEqual(401);
      const otp = await c.http().post('/api/auth/otp/request').send({ email: 'omar@fci.kfs.edu.eg' }).expect(403);
      expect(otp.body.code).toBe('FORBIDDEN');
      await call('admin', 'patch', `/admin/users/${w.out.id}/status`, { status: 'active' }).expect(200);
      expect((await c.http().get('/api/auth/me').set(bearer(await login(c, 'omar@fci.kfs.edu.eg')))).status).toBe(200);
    });
    it('cannot suspend yourself (409 INVALID_STATE); only active or suspended are accepted; unknown user 404', async () => {
      const me = (await call('admin', 'get', '/auth/me')).body.id;
      expect((await call('admin', 'patch', `/admin/users/${me}/status`, { status: 'suspended' }).expect(409)).body.code).toBe('INVALID_STATE');
      expect((await call('admin', 'patch', `/admin/users/${w.out.id}/status`, { status: 'invited' }).expect(422)).body.details.field).toBe('status');
      expect((await call('admin', 'patch', '/admin/users/nope/status', { status: 'active' })).status).toBe(404);
      expect((await call('admin', 'get', '/auth/me')).status).toBe(200);
    });
    it('invite doctor: college e-mail only, no duplicates; the invited doctor becomes active at first sign-in', async () => {
      const ok = await call('admin', 'post', '/admin/doctors', { name: 'Dr. New', email: 'New.Doctor@fci.kfs.edu.eg', department: 'Artificial Intelligence' }).expect(201);
      expect(ok.body).toMatchObject({ role: 'doctor', status: 'invited', email: 'new.doctor@fci.kfs.edu.eg', department: 'Artificial Intelligence' });
      expect((await call('admin', 'post', '/admin/doctors', { name: 'Dr. New', email: 'new.doctor@fci.kfs.edu.eg', department: 'Computer Science' }).expect(409)).body).toMatchObject({ code: 'CONFLICT', details: { field: 'email' } });
      for (const bad of [{ email: 'doc@gmail.com' }, { email: 'nope' }, { department: 'Law' }, { name: '' }]) {
        expect((await call('admin', 'post', '/admin/doctors', { name: 'Dr. X', email: 'x1@fci.kfs.edu.eg', department: 'Computer Science', ...bad }).expect(422)).body.details.field).toBe(Object.keys(bad)[0]);
      }
      expect((await call('lead', 'get', '/supervisors')).body.map((d: any) => d.name)).not.toContain('Dr. New'); // not active yet
      await login(c, 'new.doctor@fci.kfs.edu.eg');
      expect((await call('lead', 'get', '/supervisors')).body.map((d: any) => d.name)).toContain('Dr. New');
    });
  });

  // ------------------------------------------------------------ companies
  describe('company verification', () => {
    it('list with status filter and contactName', async () => {
      const all = (await call('admin', 'get', '/admin/companies').expect(200)).body;
      expect(all.find((x: any) => x.id === w.vco.id)).toMatchObject({ name: 'VerifiedCo', status: 'verified', contactName: 'V Contact' });
      expect((await call('admin', 'get', '/admin/companies?status=unverified').expect(200)).body.map((x: any) => x.id)).toEqual([w.uco.id]);
      expect((await call('admin', 'get', '/admin/companies?status=maybe')).status).toBe(422);
    });
    it('rejecting needs a reason; verify → verified with verifiedAt and the company can then show interest; reject revokes it; same status → 409', async () => {
      const pub = await w.project('co-target', 'published', 'public');
      await forbidden('uco', 'post', '/contact-requests', { projectId: pub.id, message: 'hello' });
      expect((await call('admin', 'post', `/admin/companies/${w.uco.id}/decision`, { verify: false }).expect(422)).body).toMatchObject({ code: 'VALIDATION', details: { field: 'reason' } });
      const ok = await call('admin', 'post', `/admin/companies/${w.uco.id}/decision`, { verify: true }).expect(200);
      expect(ok.body).toMatchObject({ status: 'verified', verifiedAt: expect.any(String), contactName: 'N Contact' });
      expect((await call('uco', 'post', '/contact-requests', { projectId: pub.id, message: 'hello' })).status).toBe(201); // status is read fresh, same token
      expect((await call('admin', 'post', `/admin/companies/${w.uco.id}/decision`, { verify: true }).expect(409)).body.code).toBe('INVALID_STATE');
      const rej = await call('admin', 'post', `/admin/companies/${w.uco.id}/decision`, { verify: false, reason: 'Registration number does not match.' }).expect(200);
      expect(rej.body.status).toBe('rejected'); expect(rej.body.verifiedAt).toBeUndefined();
      const pub2 = await w.project('co-target-2', 'published', 'public');
      await forbidden('uco', 'post', '/contact-requests', { projectId: pub2.id, message: 'blocked now' });
      expect((await call('uco', 'get', '/notifications')).body.map((n: any) => n.title)).toEqual(expect.arrayContaining(['Your company is verified', 'Your company was not verified']));
      expect((await call('admin', 'post', '/admin/companies/nope/decision', { verify: true })).status).toBe(404);
    });
  });

  // ------------------------------------------------------------ challenge review
  describe('challenge review: pending_review → published | rejected only', () => {
    it.each(['published', 'rejected', 'closed'])('from %s → 409 INVALID_STATE', async (from) => {
      const ch = await challenge(from);
      expect((await call('admin', 'post', `/challenges/${ch.id}/review`, { approve: true }).expect(409)).body.code).toBe('INVALID_STATE');
    });
    it('rejection needs a reason; approve publishes it to visitors; reject keeps it hidden and stores the reason', async () => {
      const a = await challenge('pending_review'); const r = await challenge('pending_review');
      expect((await call(null, 'get', `/challenges/${a.id}`)).status).toBe(404);
      expect((await call('admin', 'post', `/challenges/${r.id}/review`, { approve: false }).expect(422)).body.details.field).toBe('reason');
      const ok = await call('admin', 'post', `/challenges/${a.id}/review`, { approve: true }).expect(200);
      expect(ok.body).toMatchObject({ status: 'published', companyName: 'VerifiedCo', proposalCount: 0 });
      expect((await call(null, 'get', `/challenges/${a.id}`)).status).toBe(200);
      expect((await call('admin', 'post', `/challenges/${r.id}/review`, { approve: false, reason: 'Too vague for students.' }).expect(200)).body.status).toBe('rejected');
      expect((await call(null, 'get', `/challenges/${r.id}`)).status).toBe(404);
      expect((await c.prisma.challenge.findUnique({ where: { id: r.id } }))!.reason).toBe('Too vague for students.');
      expect((await call('vco', 'get', '/notifications')).body.map((n: any) => n.title)).toEqual(expect.arrayContaining(['Your challenge is published', 'Your challenge was not approved']));
      expect((await call('admin', 'post', '/challenges/nope/review', { approve: true })).status).toBe(404);
    });
  });

  // ------------------------------------------------------------ projects, audit, stats
  describe('projects, audit and stats', () => {
    it('all projects row shape; admin withdraw only from defended onward', async () => {
      const rows = (await call('admin', 'get', '/admin/projects').expect(200)).body;
      expect(rows[0]).toEqual({ id: expect.any(String), name: expect.any(String), teamName: expect.any(String), supervisorName: expect.any(String), department: expect.any(String), status: expect.any(String), privacy: expect.any(String), field: expect.any(String) });
      for (const s of ['in_progress', 'submitted', 'withdrawn']) {
        const p = await w.project(`aw-no-${s}`, s, 'public');
        expect((await call('admin', 'post', `/admin/projects/${p.id}/withdraw`).expect(409)).body.code).toBe('INVALID_STATE');
      }
      for (const s of ['defended', 'pending_approval', 'published', 'rejected']) {
        const p = await w.project(`aw-${s}`, s, 'public');
        expect((await call('admin', 'post', `/admin/projects/${p.id}/withdraw`).expect(200)).body.status).toBe('withdrawn');
      }
      expect((await call('admin', 'post', '/admin/projects/nope/withdraw')).status).toBe(404);
    });
    it('audit log lists the admin’s actions, newest first, with the actor name', async () => {
      const log = (await call('admin', 'get', '/admin/audit').expect(200)).body;
      const actions = log.map((a: any) => a.action);
      expect(actions).toEqual(expect.arrayContaining(['user.suspended', 'user.activated', 'doctor.invited', 'company.verified', 'company.rejected', 'challenge.published', 'challenge.rejected', 'project.withdrawn']));
      expect(log[0]).toMatchObject({ actorName: 'Admin', actorId: expect.any(String), target: expect.any(String), at: expect.any(String) });
      for (let i = 1; i < log.length; i++) expect(log[i - 1].at >= log[i].at).toBe(true);
      expect((await call('doc1', 'get', '/admin/audit')).status).toBe(403);
    });
    it('stats: same shape for admin and doctor; all statuses and departments present; counts match the data; no personal data', async () => {
      const a = (await call('admin', 'get', '/stats').expect(200)).body;
      const d = (await call('doc1', 'get', '/stats').expect(200)).body;
      expect(d).toEqual(a);
      expect(Object.keys(a.projectsByStatus).sort()).toEqual(['defended', 'in_progress', 'pending_approval', 'published', 'rejected', 'submitted', 'withdrawn']);
      expect(a.projectsByDepartment.map((x: any) => x.department).sort()).toEqual(['Artificial Intelligence', 'Computer Science', 'Information Systems', 'Information Technology']);
      const total = await c.prisma.project.count();
      expect(Object.values(a.projectsByStatus).reduce((x: any, y: any) => x + y, 0)).toBe(total);
      expect(a.projectsByDepartment.reduce((x: number, y: any) => x + y.count, 0)).toBe(total);
      expect(a.counts).toEqual({ users: await c.prisma.user.count(), pendingCompanies: await c.prisma.company.count({ where: { status: 'unverified' } }),
        pendingContactRequests: await c.prisma.contactRequest.count({ where: { status: 'student_accepted' } }), pendingChallenges: await c.prisma.challenge.count({ where: { status: 'pending_review' } }),
        pendingProjects: await c.prisma.project.count({ where: { status: 'pending_approval' } }) });
      expect(a.topTechnologies[0]).toEqual({ name: 'NestJS', count: total });
      expect(JSON.stringify(a)).not.toContain('@');
    });
    it('stats eventResults: attended projects and interest requests per event', async () => {
      const p = await w.project('stat-fair', 'published', 'public');
      const ev = await c.prisma.appEvent.create({ data: { type: 'job_fair', title: 'Stats Fair', date: FUTURE, location: 'H', openToCompanies: true, active: true } });
      await c.prisma.eventProject.create({ data: { eventId: ev.id, projectId: p.id, qrToken: 'qr-stats', attended: true } });
      await c.prisma.contactRequest.create({ data: { companyId: w.vco.id, projectId: p.id, message: 'm', status: 'pending' } });
      const row = (await call('admin', 'get', '/stats')).body.eventResults.find((e: any) => e.event === 'Stats Fair');
      expect(row).toEqual({ event: 'Stats Fair', attended: 1, interested: 1 });
    });
  });
});
