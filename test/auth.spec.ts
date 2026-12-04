import { bearer, login, makeApp, seedWorld, TestCtx } from './helpers';

describe('auth and OTP', () => {
  let c: TestCtx;
  beforeAll(async () => { c = await makeApp(); await seedWorld(c); });
  afterAll(() => c.close());

  const request = (email: string) => c.http().post('/api/auth/otp/request').send({ email });
  const verify = (email: string, code: string) => c.http().post('/api/auth/otp/verify').send({ email, code });

  it('request: unknown e-mail is 404 NOT_FOUND with the standard error shape', async () => {
    const r = await request('nobody@fci.kfs.edu.eg').expect(404);
    expect(r.body).toEqual({ code: 'NOT_FOUND', message: expect.any(String) });
    expect(JSON.stringify(r.body)).not.toMatch(/stack|prisma|sql/i);
  });

  it('request: suspended account is 403 FORBIDDEN', async () => {
    await c.prisma.user.create({ data: { name: 'S', email: 'sus@fci.kfs.edu.eg', role: 'student', status: 'suspended', department: 'Computer Science' } });
    const r = await request('sus@fci.kfs.edu.eg').expect(403);
    expect(r.body.code).toBe('FORBIDDEN');
  });

  it('request: returns sentTo and timing, and masks the address', async () => {
    const r = await request('lena@fci.kfs.edu.eg').expect(200);
    expect(r.body).toEqual({ sentTo: expect.stringContaining('@fci.kfs.edu.eg'), expiresInSeconds: 300, resendAfterSeconds: 30 });
    expect(r.body.sentTo).not.toContain('lena');
  });

  it('verify: right code returns SessionUser with the role of the ACCOUNT, and the token works', async () => {
    await request('lena@fci.kfs.edu.eg');
    const r = await c.http().post('/api/auth/otp/verify').send({ email: 'lena@fci.kfs.edu.eg', code: '123456', role: 'admin' }).expect(200);
    expect(r.body).toMatchObject({ name: 'Lena Leader', email: 'lena@fci.kfs.edu.eg', role: 'student' });
    const me = await c.http().get('/api/auth/me').set(bearer(r.body.token)).expect(200);
    expect(me.body).toEqual({ id: r.body.id, name: 'Lena Leader', email: 'lena@fci.kfs.edu.eg', role: 'student' });
  });

  it('verify: company SessionUser carries companyId and companyStatus', async () => {
    const t = await login(c, 'hr@n.com');
    const me = await c.http().get('/api/auth/me').set(bearer(t)).expect(200);
    expect(me.body).toMatchObject({ role: 'company', companyStatus: 'unverified', companyId: expect.any(String) });
  });

  it('verify: wrong code is 401 OTP_INVALID with attemptsLeft, then 5 wrong codes lock with 429 OTP_LOCKED', async () => {
    const email = 'mona@fci.kfs.edu.eg';
    await request(email).expect(200);
    for (const left of [4, 3, 2, 1]) {
      const r = await verify(email, '000000').expect(401);
      expect(r.body).toMatchObject({ code: 'OTP_INVALID', details: { attemptsLeft: left } });
    }
    const locked = await verify(email, '000000').expect(429);
    expect(locked.body.code).toBe('OTP_LOCKED');
    // even the right code is refused while locked, and a new request is refused too
    await verify(email, '123456').expect(429);
    await request(email).expect(429);
  });

  it('verify: the lock ends after 5 minutes', async () => {
    const email = 'mona@fci.kfs.edu.eg';
    await c.prisma.otpChallenge.update({ where: { email }, data: { lockedUntil: new Date(Date.now() - 1000) } });
    await request(email).expect(200);
    await verify(email, '123456').expect(200);
  });

  it('verify: an expired code is rejected', async () => {
    const email = 'omar@fci.kfs.edu.eg';
    await request(email).expect(200);
    await c.prisma.otpChallenge.update({ where: { email }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const r = await verify(email, '123456').expect(401);
    expect(r.body.code).toBe('OTP_INVALID');
  });

  it('verify: a code is single-use', async () => {
    const email = 'omar@fci.kfs.edu.eg';
    await request(email).expect(200);
    await verify(email, '123456').expect(200);
    await verify(email, '123456').expect(401);
  });

  it('verify: unknown e-mail looks like a wrong code (no account enumeration)', async () => {
    const r = await verify('ghost@fci.kfs.edu.eg', '123456').expect(401);
    expect(r.body.code).toBe('OTP_INVALID');
  });

  it('verify: an invited doctor becomes active on first login', async () => {
    await c.prisma.user.create({ data: { name: 'Dr New', email: 'new@fci.kfs.edu.eg', role: 'doctor', status: 'invited', department: 'Computer Science' } });
    await login(c, 'new@fci.kfs.edu.eg');
    expect((await c.prisma.user.findUnique({ where: { email: 'new@fci.kfs.edu.eg' } }))!.status).toBe('active');
  });

  it('fixed code works only when DEV_FIXED_OTP=true', async () => {
    process.env.DEV_FIXED_OTP = 'false';
    try {
      await request('doc2@fci.kfs.edu.eg').expect(200);
      const r = await verify('doc2@fci.kfs.edu.eg', '123456').expect(401);
      expect(r.body.code).toBe('OTP_INVALID');
    } finally { process.env.DEV_FIXED_OTP = 'true'; }
  });

  it('protected routes: no or bad token is 401 UNAUTHENTICATED', async () => {
    expect((await c.http().get('/api/auth/me').expect(401)).body.code).toBe('UNAUTHENTICATED');
    expect((await c.http().get('/api/auth/me').set(bearer('nope')).expect(401)).body.code).toBe('UNAUTHENTICATED');
  });

  it('expired session token is 401', async () => {
    const t = await login(c, 'doc1@fci.kfs.edu.eg');
    await c.prisma.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    await c.http().get('/api/auth/me').set(bearer(t)).expect(401);
  });

  it('suspended account with a live token is 403', async () => {
    const t = await login(c, 'lena@fci.kfs.edu.eg');
    await c.prisma.user.update({ where: { email: 'lena@fci.kfs.edu.eg' }, data: { status: 'suspended' } });
    expect((await c.http().get('/api/auth/me').set(bearer(t)).expect(403)).body.code).toBe('FORBIDDEN');
    await c.prisma.user.update({ where: { email: 'lena@fci.kfs.edu.eg' }, data: { status: 'active' } });
  });

  it('logout ends the session', async () => {
    const t = await login(c, 'doc2@fci.kfs.edu.eg');
    await c.http().post('/api/auth/logout').set(bearer(t)).expect(204);
    await c.http().get('/api/auth/me').set(bearer(t)).expect(401);
  });

  describe('register', () => {
    const reg = (b: object) => c.http().post('/api/auth/register').send(b);
    it('student must use the faculty domain (422 VALIDATION, details.field)', async () => {
      const r = await reg({ role: 'student', name: 'Sam', email: 'sam@gmail.com', department: 'Computer Science' }).expect(422);
      expect(r.body).toMatchObject({ code: 'VALIDATION', details: { field: 'email' } });
    });
    it('only student and company can register; doctor/admin are refused', async () => {
      for (const role of ['admin', 'doctor']) {
        const r = await reg({ role, name: 'Eve', email: `${role}x@fci.kfs.edu.eg` }).expect(422);
        expect(r.body).toMatchObject({ code: 'VALIDATION', details: { field: 'role' } });
      }
    });
    it('creates a student, then 409 CONFLICT on the same e-mail', async () => {
      const b = { role: 'student', name: 'Sam Student', email: 'SAM@fci.kfs.edu.eg', department: 'Computer Science' };
      expect((await reg(b).expect(201)).body).toEqual({ email: 'sam@fci.kfs.edu.eg' });
      expect((await reg(b).expect(409)).body.code).toBe('CONFLICT');
    });
    it('company starts unverified', async () => {
      await reg({ role: 'company', name: 'Cora', email: 'cora@acme.com', companyName: 'Acme', workEmail: 'cora@acme.com' }).expect(201);
      const t = await login(c, 'cora@acme.com');
      expect((await c.http().get('/api/auth/me').set(bearer(t))).body.companyStatus).toBe('unverified');
    });
  });
});
