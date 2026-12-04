import { bearer, login, makeApp, seedWorld, TestCtx } from './helpers';

type W = Awaited<ReturnType<typeof seedWorld>>;
const DAY = 86_400_000;

describe('events and QR', () => {
  let c: TestCtx; let w: W;
  const tok: Record<string, string> = {};
  let fair: { id: string }, defense: { id: string }, closedFair: { id: string };
  let pub: Awaited<ReturnType<W['project']>>, priv: Awaited<ReturnType<W['project']>>; // pub: lead+mem team, supervised by doc1
  let slotA: string, slotB: string, slotC: string;

  beforeAll(async () => {
    c = await makeApp(); w = await seedWorld(c);
    const co2 = await c.prisma.company.create({ data: { name: 'OtherCo', domain: 'o.com', workEmail: 'hr@o.com', registrationNumber: '9', website: 'https://o.com', status: 'verified', jobFairs: [], about: '' } });
    await c.prisma.user.create({ data: { name: 'O Contact', email: 'hr@o.com', role: 'company', companyId: co2.id } });
    const logins: Record<string, string> = { lead: 'lena@fci.kfs.edu.eg', mem: 'mona@fci.kfs.edu.eg', outsider: 'omar@fci.kfs.edu.eg', doc1: 'doc1@fci.kfs.edu.eg', doc2: 'doc2@fci.kfs.edu.eg', admin: 'admin@fci.kfs.edu.eg', vco: 'hr@v.com', uco: 'hr@n.com', co2: 'hr@o.com' };
    for (const [k, e] of Object.entries(logins)) tok[k] = await login(c, e);

    pub = await w.project('fair-public', 'published', 'public');
    priv = await w.project('fair-secret', 'in_progress', 'private');
    const mkEvent = (type: string, title: string, open: boolean, active: boolean, days: number) => c.prisma.appEvent.create({ data: { type, title, date: new Date(Date.now() + days * DAY), location: 'Hall', openToCompanies: open, active } });
    fair = await mkEvent('job_fair', 'Spring Fair', true, true, 30);
    defense = await mkEvent('defense', 'Defense Session A', true, true, 5);
    closedFair = await mkEvent('job_fair', 'Internal Fair', false, true, 10);
    slotA = (await c.prisma.jobFairSlot.create({ data: { eventId: fair.id, time: '10:00' } })).id;
    slotB = (await c.prisma.jobFairSlot.create({ data: { eventId: fair.id, time: '11:00' } })).id;
    slotC = (await c.prisma.jobFairSlot.create({ data: { eventId: closedFair.id, time: '10:00' } })).id;
    await c.prisma.eventProject.create({ data: { eventId: fair.id, projectId: pub.id, qrToken: 'qr-pub' } });
    await c.prisma.eventProject.create({ data: { eventId: defense.id, projectId: priv.id, qrToken: 'qr-priv' } });
    await c.prisma.eventProject.create({ data: { eventId: closedFair.id, projectId: pub.id, qrToken: 'qr-closed' } });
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
  const tokensIn = (body: any) => (body as any[]).flatMap((e) => e.projects.map((p: any) => p.qrToken));

  // ------------------------------------------------------------ permissions
  describe('permissions (403)', () => {
    it('visitors get 401 on events and QR', async () => {
      for (const p of ['/events', `/events/${fair.id}`, '/qr/qr-pub']) expect((await call(null, 'get', p)).status).toBe(401);
    });
    it('only admins create or change events and add projects', async () => {
      const body = { type: 'job_fair', title: 'New fair', date: new Date(Date.now() + DAY).toISOString(), location: 'Hall', openToCompanies: true };
      for (const who of ['lead', 'doc1', 'vco']) {
        await forbidden(who, 'post', '/events', body);
        await forbidden(who, 'patch', `/events/${fair.id}`, { title: 'Hacked title' });
        await forbidden(who, 'post', `/events/${fair.id}/projects`, { projectId: pub.id });
      }
    });
    it('only the supervising doctor of that project marks attendance (not admin, other doctors, students, companies)', async () => {
      for (const who of ['doc2', 'admin', 'lead', 'vco']) await forbidden(who, 'put', `/events/${fair.id}/projects/${pub.id}/attendance`, { attended: true });
      expect((await c.prisma.eventProject.findUnique({ where: { eventId_projectId: { eventId: fair.id, projectId: pub.id } } }))!.attended).toBe(false);
      const ok = await call('doc1', 'put', `/events/${fair.id}/projects/${pub.id}/attendance`, { attended: true }).expect(200);
      expect(ok.body.projects.find((p: any) => p.projectId === pub.id).attended).toBe(true);
      await call('doc1', 'put', `/events/${fair.id}/projects/${pub.id}/attendance`, { attended: false }).expect(200);
      expect((await call('doc1', 'put', `/events/${fair.id}/projects/nope/attendance`, { attended: true })).status).toBe(404);
    });
    it('slot reservation: verified companies only; students, doctors and admins cannot; unverified companies are refused', async () => {
      for (const who of ['uco', 'lead', 'doc1', 'admin']) await forbidden(who, 'post', `/events/${fair.id}/slots/${slotA}/reservation`);
      expect((await c.prisma.jobFairSlot.findUnique({ where: { id: slotA } }))!.companyId).toBeNull();
    });
    it('QR preview is for companies only', async () => {
      for (const who of ['lead', 'doc1', 'admin']) await forbidden(who, 'get', '/qr/qr-pub');
    });
  });

  // ------------------------------------------------------------ privacy
  describe('privacy', () => {
    it('companies only see events open to companies; a closed event looks missing', async () => {
      const ids = (await call('vco', 'get', '/events').expect(200)).body.map((e: any) => e.id);
      expect(ids).toEqual(expect.arrayContaining([fair.id, defense.id]));
      expect(ids).not.toContain(closedFair.id);
      expect((await call('vco', 'get', `/events/${closedFair.id}`)).status).toBe(404);
      expect((await call('admin', 'get', `/events/${closedFair.id}`)).status).toBe(200);
      expect((await call('lead', 'get', `/events/${closedFair.id}`)).status).toBe(200);
      expect((await call('vco', 'post', `/events/${closedFair.id}/slots/${slotC}/reservation`)).status).toBe(404);
      expect((await call('vco', 'get', '/qr/qr-closed')).status).toBe(404);
    });
    it('QR tokens: admin sees all; the team and supervising doctor see only their project’s token; everyone else gets an empty string', async () => {
      const tokensFor = async (who: string) => tokensIn((await call(who, 'get', '/events')).body);
      expect(await tokensFor('admin')).toEqual(expect.arrayContaining(['qr-pub', 'qr-priv', 'qr-closed']));
      // a student on exactly one team (as in real data) gets that project's token and no other
      const sam = await c.prisma.user.create({ data: { name: 'Sam Solo', email: 'sam@fci.kfs.edu.eg', role: 'student', department: 'Computer Science' } });
      const samProj = await w.project('sam-proj', 'published', 'public', w.doc1.id, sam.id, null);
      await c.prisma.eventProject.create({ data: { eventId: fair.id, projectId: samProj.id, qrToken: 'qr-sam' } });
      tok.sam = await login(c, sam.email);
      const own = await tokensFor('sam');
      expect(own.filter(Boolean)).toEqual(['qr-sam']);
      expect((await tokensFor('mem'))).toContain('qr-pub'); // Mona is a member of the 'fair-public' team
      expect(await tokensFor('doc1')).toEqual(expect.arrayContaining(['qr-pub', 'qr-priv']));
      for (const who of ['outsider', 'doc2', 'vco', 'uco', 'co2']) expect((await tokensFor(who)).filter(Boolean)).toEqual([]);
      const one = (await call('vco', 'get', `/events/${fair.id}`)).body;
      expect(one.projects.find((x: any) => x.projectId === pub.id)).toEqual({ projectId: pub.id, qrToken: '', attended: false });
    });
    it('QR preview shows limited fields only: no e-mail, no ids of students, no evidence, no review', async () => {
      const r = await call('vco', 'get', '/qr/qr-pub').expect(200);
      expect(Object.keys(r.body).sort()).toEqual(['doctorName', 'eventTitle', 'problem', 'projectId', 'sessionActive', 'teamName', 'title', 'token']);
      expect(r.body).toEqual({ token: 'qr-pub', eventTitle: 'Spring Fair', sessionActive: true, projectId: pub.id, title: 'fair-public', problem: 'P', teamName: 'fair-public Team', doctorName: 'Dr. One' });
      const txt = JSON.stringify(r.body);
      for (const e of ['lena@', 'mona@', 'omar@', 'doc1@', '@fci.kfs.edu.eg']) expect(txt).not.toContain(e);
      expect((await call('vco', 'get', '/qr/unknown-token')).status).toBe(404);
    });
    it('a defense session open to companies previews its (private) projects, limited fields only; an inactive session says so', async () => {
      const r = await call('co2', 'get', '/qr/qr-priv').expect(200);
      expect(r.body).toMatchObject({ title: 'fair-secret', sessionActive: true, doctorName: 'Dr. One' });
      await c.prisma.appEvent.update({ where: { id: defense.id }, data: { active: false } });
      expect((await call('co2', 'get', '/qr/qr-priv').expect(200)).body.sessionActive).toBe(false);
      await c.prisma.appEvent.update({ where: { id: defense.id }, data: { active: true } });
    });
    it('no student or doctor e-mail in any events response, for any role', async () => {
      for (const who of ['admin', 'lead', 'outsider', 'doc1', 'vco', 'uco']) {
        const t = JSON.stringify([(await call(who, 'get', '/events')).body, (await call(who, 'get', `/events/${fair.id}`)).body]);
        expect(t).not.toMatch(/@fci\.kfs\.edu\.eg/);
      }
    });
    it('a project withdrawn or made private after joining a job fair disappears for companies (listing and QR) but stays for admins', async () => {
      const p = await w.project('fair-retract', 'published', 'public');
      await c.prisma.eventProject.create({ data: { eventId: fair.id, projectId: p.id, qrToken: 'qr-retract' } });
      expect((await call('vco', 'get', '/qr/qr-retract')).status).toBe(200);
      expect((await call('vco', 'get', `/events/${fair.id}`)).body.projects.map((x: any) => x.projectId)).toContain(p.id);
      await call('lead', 'patch', `/projects/${p.id}/privacy`, { privacy: 'private' }).expect(200);
      expect((await call('vco', 'get', '/qr/qr-retract')).status).toBe(404);
      expect((await call('vco', 'get', `/events/${fair.id}`)).body.projects.map((x: any) => x.projectId)).not.toContain(p.id);
      expect((await call('admin', 'get', `/events/${fair.id}`)).body.projects.map((x: any) => x.projectId)).toContain(p.id);
      await c.prisma.project.update({ where: { id: p.id }, data: { privacy: 'public', status: 'withdrawn' } });
      expect((await call('vco', 'get', '/qr/qr-retract')).status).toBe(404);
    });
  });

  // ------------------------------------------------------------ state rules
  describe('creating events and adding projects', () => {
    it('create: slots from slotTimes (duplicates removed), active, sorted; validation names the field', async () => {
      const body = { type: 'job_fair', title: 'Autumn Fair', date: new Date(Date.now() + 40 * DAY).toISOString(), location: 'Main hall', openToCompanies: true, slotTimes: ['11:00', '10:00', '10:00'] };
      const r = await call('admin', 'post', '/events', body).expect(201);
      expect(r.body).toMatchObject({ type: 'job_fair', title: 'Autumn Fair', active: true, openToCompanies: true, projects: [] });
      expect(r.body.slots.map((s: any) => [s.time, s.companyId])).toEqual([['10:00', null], ['11:00', null]]);
      for (const bad of [{ type: 'party' }, { date: 'tomorrow' }, { title: 'ab' }, { slotTimes: ['25:00'] }]) {
        expect((await call('admin', 'post', '/events', { ...body, ...bad }).expect(422)).body.details.field).toBe(Object.keys(bad)[0]);
      }
    });
    it('patch: changes only the given fields; unknown event 404', async () => {
      const e = await c.prisma.appEvent.create({ data: { type: 'defense', title: 'To patch', date: new Date(Date.now() + DAY), location: 'A', openToCompanies: false, active: true } });
      const r = await call('admin', 'patch', `/events/${e.id}`, { openToCompanies: true, active: false }).expect(200);
      expect(r.body).toMatchObject({ title: 'To patch', location: 'A', openToCompanies: true, active: false });
      expect((await call('admin', 'patch', '/events/nope', { title: 'xxx' })).status).toBe(404);
    });
    it('add project: generates a unique QR token; duplicate → 409 CONFLICT; unknown ids 404', async () => {
      const p = await w.project('add-me', 'published', 'public');
      const r = await call('admin', 'post', `/events/${fair.id}/projects`, { projectId: p.id }).expect(201);
      const added = r.body.projects.find((x: any) => x.projectId === p.id);
      expect(added.qrToken.length).toBeGreaterThanOrEqual(16);
      expect(added.attended).toBe(false);
      expect((await call('admin', 'post', `/events/${fair.id}/projects`, { projectId: p.id }).expect(409)).body.code).toBe('CONFLICT');
      expect((await call('admin', 'post', `/events/${fair.id}/projects`, { projectId: 'nope' })).status).toBe(404);
      expect((await call('admin', 'post', '/events/nope/projects', { projectId: p.id })).status).toBe(404);
      const other = await w.project('add-me-too', 'published', 'public');
      const t2 = (await call('admin', 'post', `/events/${fair.id}/projects`, { projectId: other.id })).body.projects.find((x: any) => x.projectId === other.id).qrToken;
      expect(t2).not.toBe(added.qrToken);
    });
    it('job fairs accept only published, non-private projects; withdrawn projects go nowhere; defense sessions accept submitted ones', async () => {
      for (const [status, privacy] of [['in_progress', 'public'], ['pending_approval', 'public'], ['published', 'private'], ['withdrawn', 'public']]) {
        const p = await w.project(`jf-${status}-${privacy}`, status, privacy);
        expect((await call('admin', 'post', `/events/${fair.id}/projects`, { projectId: p.id }).expect(409)).body.code).toBe('INVALID_STATE');
      }
      const sub = await w.project('def-submitted', 'submitted', 'private');
      expect((await call('admin', 'post', `/events/${defense.id}/projects`, { projectId: sub.id })).status).toBe(201);
      const wd = await w.project('def-withdrawn', 'withdrawn', 'private');
      expect((await call('admin', 'post', `/events/${defense.id}/projects`, { projectId: wd.id })).status).toBe(409);
    });
  });

  describe('job fair slots', () => {
    it('reserve → taken by the company; a second try (same or other company) → 409 CONFLICT', async () => {
      const r = await call('vco', 'post', `/events/${fair.id}/slots/${slotA}/reservation`).expect(201);
      expect(r.body.slots.find((s: any) => s.id === slotA).companyId).toBe(w.vco.id);
      expect((await call('co2', 'post', `/events/${fair.id}/slots/${slotA}/reservation`).expect(409)).body.code).toBe('CONFLICT');
      expect((await call('vco', 'post', `/events/${fair.id}/slots/${slotA}/reservation`)).status).toBe(409);
      expect((await call('vco', 'post', `/events/${fair.id}/slots/nope/reservation`)).status).toBe(404);
    });
    it('two companies reserving the same slot at the same time: exactly one wins', async () => {
      const results = await Promise.all([call('vco', 'post', `/events/${fair.id}/slots/${slotB}/reservation`), call('co2', 'post', `/events/${fair.id}/slots/${slotB}/reservation`)]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      const winner = results.find((r) => r.status === 201)!;
      expect(winner.body.slots.find((s: any) => s.id === slotB).companyId).toEqual(expect.any(String));
    });
    it('release: only the owner (or an admin); an unreserved slot is 409 INVALID_STATE', async () => {
      const owner = (await c.prisma.jobFairSlot.findUnique({ where: { id: slotB } }))!.companyId;
      const [ownerTok, otherTok] = owner === w.vco.id ? ['vco', 'co2'] : ['co2', 'vco'];
      await forbidden(otherTok, 'delete', `/events/${fair.id}/slots/${slotB}/reservation`);
      await forbidden('lead', 'delete', `/events/${fair.id}/slots/${slotB}/reservation`);
      const r = await call(ownerTok, 'delete', `/events/${fair.id}/slots/${slotB}/reservation`).expect(200);
      expect(r.body.slots.find((s: any) => s.id === slotB).companyId).toBeNull();
      expect((await call(ownerTok, 'delete', `/events/${fair.id}/slots/${slotB}/reservation`).expect(409)).body.code).toBe('INVALID_STATE');
      await call('co2', 'post', `/events/${fair.id}/slots/${slotB}/reservation`).expect(201);
      expect((await call('admin', 'delete', `/events/${fair.id}/slots/${slotB}/reservation`).expect(200)).body.slots.find((s: any) => s.id === slotB).companyId).toBeNull();
    });
    it('an event that already took place cannot be reserved', async () => {
      const past = await c.prisma.appEvent.create({ data: { type: 'job_fair', title: 'Old fair', date: new Date(Date.now() - 3 * DAY), location: 'H', openToCompanies: true, active: false } });
      const s = await c.prisma.jobFairSlot.create({ data: { eventId: past.id, time: '09:00' } });
      expect((await call('vco', 'post', `/events/${past.id}/slots/${s.id}/reservation`).expect(409)).body.code).toBe('INVALID_STATE');
    });
  });
});
