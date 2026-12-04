import { bearer, login, makeApp, seedWorld, TestCtx } from './helpers';

type W = Awaited<ReturnType<typeof seedWorld>>;
const wizard = { problem: 'p', solution: 's', results: [], technologies: ['x'], field: 'AI', readiness: 'idea', evidence: [], privacy: 'public', consent: true };

describe('doctor endpoints', () => {
  let c: TestCtx; let w: W;
  const tok: Record<string, string> = {};
  beforeAll(async () => {
    c = await makeApp(); w = await seedWorld(c);
    const logins: Record<string, string> = { leader: 'lena@fci.kfs.edu.eg', member: 'mona@fci.kfs.edu.eg', outsider: 'omar@fci.kfs.edu.eg', doc1: 'doc1@fci.kfs.edu.eg', doc2: 'doc2@fci.kfs.edu.eg', co: 'hr@v.com', admin: 'admin@fci.kfs.edu.eg' };
    for (const [k, e] of Object.entries(logins)) tok[k] = await login(c, e);
  });
  afterAll(() => c.close());

  const call = (who: string | null, method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, body?: object) => {
    let r = c.http()[method](`/api${path}`); if (who) r = r.set(bearer(tok[who])); return body ? r.send(body) : r;
  };
  const forbidden = async (who: string, method: any, path: string, body?: object) => {
    const r = await call(who, method, path, body);
    if (r.status !== 403) throw new Error(`${who} ${method.toUpperCase()} ${path} → ${r.status}, expected 403`);
    expect(r.body.code).toBe('FORBIDDEN');
  };
  const supervision = (projectId: string, teamId: string, doctorId = w.doc1.id, status = 'pending') =>
    c.prisma.supervisionRequest.create({ data: { projectId, teamId, doctorId, status } });
  const setStatus = (id: string, status: string, extra: object = {}) => c.prisma.project.update({ where: { id }, data: { status, ...extra } });

  // ---------------------------------------------------------------- permissions
  describe('permissions (403)', () => {
    let proj: Awaited<ReturnType<W['project']>>; let req: { id: string }; let report: { id: string };
    beforeAll(async () => {
      proj = await w.project('perm-doc', 'pending_approval', 'public');
      await c.prisma.project.update({ where: { id: proj.id }, data: { review: { decision: 'pending', consentGiven: true, consentAt: new Date().toISOString() } } });
      req = await supervision(proj.id, proj.team!.id);
      report = await c.prisma.weeklyReport.create({ data: { teamId: proj.team!.id, authorId: w.lead.id, weekOf: new Date(), completed: ['a'], next: 'b', blockers: '' } });
    });
    const doctorOnly = () => [
      ['get', '/doctor/supervision-requests'], ['get', '/doctor/weekly-reports'], ['get', '/doctor/teams'], ['get', '/reviews'],
      ['post', `/supervision-requests/${req.id}/decision`, { accept: true }], ['put', `/teams/${proj.team!.id}/meeting`, { day: 1, time: '10:00', location: 'L', repeatWeekly: true, reminder: 'scheduled' }],
      ['post', `/projects/${proj.id}/review`, { decision: 'approved' }], ['post', `/projects/${proj.id}/defense`, { result: 'passed', notes: 'n' }], ['post', `/weekly-reports/${report.id}/read`],
    ] as Array<[string, string, object?]>;
    it.each(['leader', 'member', 'co'])('%s cannot use doctor endpoints', async (who) => {
      for (const [m, p, b] of doctorOnly()) await forbidden(who, m, p, b);
    });
    it('another doctor cannot act on a team they do not supervise', async () => {
      await forbidden('doc2', 'post', `/supervision-requests/${req.id}/decision`, { accept: true });
      await forbidden('doc2', 'put', `/teams/${proj.team!.id}/meeting`, { day: 1, time: '10:00', location: 'L', repeatWeekly: true, reminder: 'scheduled' });
      await forbidden('doc2', 'post', `/projects/${proj.id}/review`, { decision: 'approved' });
      await forbidden('doc2', 'post', `/projects/${proj.id}/defense`, { result: 'passed', notes: 'n' });
      await forbidden('doc2', 'post', `/weekly-reports/${report.id}/read`);
      await forbidden('doc2', 'get', `/teams/${proj.team!.id}/summary`);
      await forbidden('doc2', 'get', `/meetings?teamId=${proj.team!.id}`);
    });
    it('admin may not decide supervision, set meetings or review (supervisor only)', async () => {
      await forbidden('admin', 'post', `/supervision-requests/${req.id}/decision`, { accept: true });
      await forbidden('admin', 'put', `/teams/${proj.team!.id}/meeting`, { day: 1, time: '10:00', location: 'L', repeatWeekly: true, reminder: 'scheduled' });
      await forbidden('admin', 'post', `/projects/${proj.id}/review`, { decision: 'approved' });
    });
    it('student endpoints: companies and doctors cannot list another team’s meetings; outsiders refused', async () => {
      await forbidden('outsider', 'get', `/meetings?teamId=${proj.team!.id}`);
      await forbidden('outsider', 'get', `/teams/${proj.team!.id}/summary`);
      await forbidden('co', 'get', '/meetings');
      await forbidden('co', 'get', '/defense-results');
    });
    it('only the leader can ask for a new supervisor', async () => {
      await forbidden('member', 'post', `/projects/${proj.id}/supervision-requests`, { doctorId: w.doc2.id });
      await forbidden('outsider', 'post', `/projects/${proj.id}/supervision-requests`, { doctorId: w.doc2.id });
      await forbidden('doc1', 'post', `/projects/${proj.id}/supervision-requests`, { doctorId: w.doc2.id });
    });
    it('visitors get 401', async () => {
      for (const [m, p, b] of doctorOnly()) expect((await call(null, m as any, p, b)).status).toBe(401);
    });
    it('markRead and the doctor list work for the supervisor; unread count drops', async () => {
      const before = (await call('doc1', 'get', `/teams/${proj.team!.id}/summary`).expect(200)).body.unreadReports;
      expect(before).toBe(1);
      await call('doc1', 'post', `/weekly-reports/${report.id}/read`).expect(204);
      expect((await call('doc1', 'get', `/teams/${proj.team!.id}/summary`)).body.unreadReports).toBe(0);
      const list = (await call('doc1', 'get', '/doctor/weekly-reports').expect(200)).body;
      expect(list[0]).toMatchObject({ teamName: 'perm-doc Team', projectName: 'perm-doc', readByDoctor: true });
      expect((await call('doc2', 'get', '/doctor/weekly-reports')).body).toEqual([]);
    });
  });

  // ---------------------------------------------------------------- lifecycle
  describe('supervision request lifecycle', () => {
    it('pending → accepted / declined once; declining needs a reason; the doctor sees only own requests', async () => {
      const p = await w.project('sup-1', 'in_progress', 'private');
      const r = await supervision(p.id, p.team!.id);
      expect((await call('doc1', 'get', '/doctor/supervision-requests')).body.map((x: any) => x.id)).toContain(r.id);
      expect((await call('doc2', 'get', '/doctor/supervision-requests')).body.map((x: any) => x.id)).not.toContain(r.id);
      const noReason = await call('doc1', 'post', `/supervision-requests/${r.id}/decision`, { accept: false }).expect(422);
      expect(noReason.body).toMatchObject({ code: 'VALIDATION', details: { field: 'reason' } });
      const ok = await call('doc1', 'post', `/supervision-requests/${r.id}/decision`, { accept: true }).expect(200);
      expect(ok.body).toEqual({ id: r.id, projectId: p.id, teamId: p.team!.id, doctorId: w.doc1.id, status: 'accepted', createdAt: expect.any(String) });
      expect((await call('doc1', 'post', `/supervision-requests/${r.id}/decision`, { accept: true })).status).toBe(409);
    });

    it('PRIVACY: a doctor who declines loses access at once; the next accepted doctor gains it', async () => {
      const p = await w.project('sup-2', 'in_progress', 'public');
      const r = await supervision(p.id, p.team!.id);
      // before answering, the named doctor can see the project (rule 3)
      expect((await call('doc1', 'get', `/projects/${p.id}`)).status).toBe(200);
      await call('doc1', 'post', `/supervision-requests/${r.id}/decision`, { accept: false, reason: 'Too many teams' }).expect(200);
      expect((await call('doc1', 'get', `/projects/${p.id}`)).status).toBe(403);
      expect((await call('doc1', 'get', `/projects/${p.id}/record`)).status).toBe(403);
      await forbidden('doc1', 'get', `/teams/${p.team!.id}`);
      await forbidden('doc1', 'get', `/teams/${p.team!.id}/chat`);
      expect((await call('doc1', 'get', '/doctor/teams')).body.map((t: any) => t.teamId)).not.toContain(p.team!.id);
      // the team asks doc2, who accepts and becomes the supervisor
      const lead = p.team!.id;
      const again = await call('leader', 'post', `/projects/${p.id}/supervision-requests`, { doctorId: w.doc2.id }).expect(201);
      expect(again.body).toMatchObject({ status: 'pending', doctorId: w.doc2.id, teamId: lead });
      expect((await call('leader', 'post', `/projects/${p.id}/supervision-requests`, { doctorId: w.doc2.id })).body.code).toBe('ALREADY_REQUESTED');
      await call('doc2', 'post', `/supervision-requests/${again.body.id}/decision`, { accept: true }).expect(200);
      expect((await call('doc2', 'get', `/teams/${lead}`)).status).toBe(200);
      expect((await call('doc1', 'get', `/projects/${p.id}`)).status).toBe(403);
      expect((await call('leader', 'get', `/teams/${lead}`)).body.supervisorId).toBe(w.doc2.id);
    });

    it('a project that already has an accepted supervisor cannot ask for another (INVALID_STATE)', async () => {
      const p = await w.project('sup-3', 'in_progress', 'private');
      await supervision(p.id, p.team!.id, w.doc1.id, 'accepted');
      const r = await call('leader', 'post', `/projects/${p.id}/supervision-requests`, { doctorId: w.doc2.id }).expect(409);
      expect(r.body.code).toBe('INVALID_STATE');
      expect((await call('leader', 'post', `/projects/${p.id}/supervision-requests`, { doctorId: 'nobody' })).status).toBe(422);
    });
  });

  describe('defense: submitted → defended only', () => {
    it.each(['in_progress', 'defended', 'pending_approval', 'published', 'rejected', 'withdrawn'])('from %s → 409 INVALID_STATE', async (from) => {
      const p = await w.project(`def-from-${from}`, from, 'private');
      const r = await call('doc1', 'post', `/projects/${p.id}/defense`, { result: 'passed', notes: 'ok' }).expect(409);
      expect(r.body.code).toBe('INVALID_STATE');
      expect(r.body.message).toMatch(/final submission/);
    });
    it('notes are required (422, details.field)', async () => {
      const p = await w.project('def-notes', 'submitted', 'private');
      for (const notes of ['', '   ']) expect((await call('doc1', 'post', `/projects/${p.id}/defense`, { result: 'passed', notes }).expect(422)).body.details.field).toBe('notes');
      expect((await call('doc1', 'post', `/projects/${p.id}/defense`, { result: 'meh', notes: 'x' })).status).toBe(422);
      expect((await c.prisma.project.findUnique({ where: { id: p.id } }))!.status).toBe('submitted');
    });
    it('submitted → defended; even a failed result moves to defended; a second record is 409; admin may record', async () => {
      const p = await w.project('def-ok', 'submitted', 'private');
      const r = await call('doc1', 'post', `/projects/${p.id}/defense`, { result: 'failed', notes: 'Needs more testing', date: '2026-11-20T09:00:00.000Z' }).expect(201);
      expect(r.body).toEqual({ id: expect.any(String), projectId: p.id, date: '2026-11-20T09:00:00.000Z', result: 'failed', notes: 'Needs more testing', recordedById: w.doc1.id });
      const rec = (await call('leader', 'get', `/projects/${p.id}/record`)).body;
      expect(rec).toMatchObject({ status: 'defended', defendedAt: '2026-11-20T09:00:00.000Z' });
      expect((await call('doc1', 'post', `/projects/${p.id}/defense`, { result: 'passed', notes: 'again' })).status).toBe(409);
      const p2 = await w.project('def-admin', 'submitted', 'private');
      expect((await call('admin', 'post', `/projects/${p2.id}/defense`, { result: 'passed', notes: 'by admin' })).status).toBe(201);
    });
    it('defense-results lists the doctor’s, the admin’s (all) and the student’s own', async () => {
      const mine = (await call('doc1', 'get', '/defense-results').expect(200)).body;
      expect(mine.length).toBeGreaterThanOrEqual(2);
      expect(mine[0]).toMatchObject({ projectName: expect.any(String), teamName: expect.any(String) });
      expect((await call('doc2', 'get', '/defense-results')).body).toEqual([]);
      expect((await call('outsider', 'get', '/defense-results')).body).toEqual([]);
      // a student with exactly one team (as in real data) sees that team's result
      const solo = await c.prisma.user.create({ data: { name: 'Sara Solo', email: 'sara@fci.kfs.edu.eg', role: 'student', department: 'Computer Science' } });
      const sp = await w.project('def-solo', 'defended', 'private', w.doc1.id, solo.id, null);
      await c.prisma.defenseResult.create({ data: { projectId: sp.id, date: new Date(), result: 'passed', notes: 'ok', recordedById: w.doc1.id } });
      tok.solo = await login(c, solo.email);
      const own = (await call('solo', 'get', '/defense-results').expect(200)).body;
      expect(own).toHaveLength(1);
      expect(own[0]).toMatchObject({ projectName: 'def-solo', teamName: 'def-solo Team', result: 'passed' });
    });
  });

  describe('review: pending_approval → published | rejected only', () => {
    const pending = async (name: string, privacy = 'public') => {
      const p = await w.project(name, 'pending_approval', privacy);
      await c.prisma.project.update({ where: { id: p.id }, data: { review: { decision: 'pending', consentGiven: true, consentAt: '2026-11-10T10:00:00.000Z' } } });
      return p;
    };
    it.each(['in_progress', 'submitted', 'defended', 'published', 'rejected', 'withdrawn'])('from %s → 409 INVALID_STATE', async (from) => {
      const p = await w.project(`rev-from-${from}`, from, 'public');
      expect((await call('doc1', 'post', `/projects/${p.id}/review`, { decision: 'approved' }).expect(409)).body.code).toBe('INVALID_STATE');
    });
    it('rejection needs a reason of at least 10 characters', async () => {
      const p = await pending('rev-short');
      for (const reason of [undefined, '', 'too short']) {
        const r = await call('doc1', 'post', `/projects/${p.id}/review`, { decision: 'rejected', ...(reason !== undefined ? { reason } : {}) }).expect(422);
        expect(r.body).toMatchObject({ code: 'VALIDATION', details: { field: 'reason' } });
      }
      expect((await call('doc1', 'post', `/projects/${p.id}/review`, { decision: 'maybe' })).status).toBe(422);
      expect((await c.prisma.project.findUnique({ where: { id: p.id } }))!.status).toBe('pending_approval');
    });
    it('approve → published with publishedAt and the review record; then visible to a visitor (public)', async () => {
      const p = await pending('rev-approve');
      expect((await call(null, 'get', `/projects/${p.id}`)).status).toBe(403); // still hidden while pending
      const r = await call('doc1', 'post', `/projects/${p.id}/review`, { decision: 'approved' }).expect(200);
      expect(r.body).toMatchObject({ status: 'published', publishedAt: expect.any(String), review: { decision: 'approved', consentGiven: true, decidedById: w.doc1.id, decidedAt: expect.any(String) } });
      const pub = await call(null, 'get', `/projects/${p.id}`).expect(200);
      expect(pub.body.verifiedBySupervisor).toBe(true);
      expect((await call('doc1', 'post', `/projects/${p.id}/review`, { decision: 'rejected', reason: 'changed my mind now' })).status).toBe(409);
    });
    it('PRIVACY: approving a "private" project publishes it but keeps it hidden from visitors, companies and other students', async () => {
      const p = await pending('rev-private', 'private');
      await call('doc1', 'post', `/projects/${p.id}/review`, { decision: 'approved' }).expect(200);
      for (const who of [null, 'co', 'outsider', 'doc2']) expect((await call(who, 'get', `/projects/${p.id}`)).status).toBe(403);
      expect((await call('leader', 'get', `/projects/${p.id}`)).status).toBe(200);
      expect((await call(null, 'get', '/projects?pageSize=50')).body.items.map((i: any) => i.id)).not.toContain(p.id);
    });
    it('reject → rejected with the reason; stays hidden from visitors; the leader may resubmit', async () => {
      const p = await pending('rev-reject');
      const r = await call('doc1', 'post', `/projects/${p.id}/review`, { decision: 'rejected', reason: 'Please add test evidence.' }).expect(200);
      expect(r.body).toMatchObject({ status: 'rejected', review: { decision: 'rejected', reason: 'Please add test evidence.' } });
      expect(r.body.publishedAt).toBeUndefined();
      expect((await call(null, 'get', `/projects/${p.id}`)).status).toBe(403);
      expect((await call('leader', 'post', `/projects/${p.id}/publish-request`, wizard).expect(201)).body.status).toBe('pending_approval');
    });
    it('reviews list: pending first, with submittedAt and reason; only the doctor’s own', async () => {
      const rj = await w.project('rev-listed-rejected', 'rejected', 'public');
      await c.prisma.project.update({ where: { id: rj.id }, data: { review: { decision: 'rejected', reason: 'Add more evidence please', consentGiven: true, consentAt: '2026-11-01T10:00:00.000Z' } } });
      const mine = (await call('doc1', 'get', '/reviews').expect(200)).body;
      expect(mine[0].reviewDecision).toBe('pending');
      expect(mine.find((x: any) => x.reviewDecision === 'rejected')).toMatchObject({ status: 'rejected', reason: expect.any(String) });
      expect(mine[0]).toMatchObject({ projectId: expect.any(String), teamName: expect.any(String), field: 'AI', department: 'Computer Science', submittedAt: expect.any(String) });
      expect((await call('doc2', 'get', '/reviews')).body).toEqual([]);
    });
  });

  describe('full journey through the real endpoints', () => {
    it('in_progress → submitted → defended → pending_approval → published, visible to a visitor', async () => {
      const p = await w.project('journey-real', 'in_progress', 'private');
      await call('leader', 'post', `/teams/${p.team!.id}/tasks`, { phase: 'Design', title: 'T', dueDate: '2030-01-01' }).expect(201);
      expect((await call('leader', 'post', `/projects/${p.id}/final-submission`, { confirmOpenTasks: true }).expect(201)).body.status).toBe('submitted');
      await call('doc1', 'post', `/projects/${p.id}/defense`, { result: 'passed_with_notes', notes: 'Good, fix typos' }).expect(201);
      expect((await call('leader', 'post', `/projects/${p.id}/publish-request`, wizard).expect(201)).body.status).toBe('pending_approval');
      expect((await call('doc1', 'post', `/projects/${p.id}/review`, { decision: 'approved' }).expect(200)).body.status).toBe('published');
      expect((await call(null, 'get', `/projects/${p.id}`).expect(200)).body).toMatchObject({ status: 'published', privacy: 'public' });
      // and the team can now withdraw it (allowed from defended onward)
      expect((await call('leader', 'post', `/projects/${p.id}/withdraw`).expect(201)).body.status).toBe('withdrawn');
    });
  });

  describe('meetings and progress summary', () => {
    it('supervisor saves (upserts) the meeting; the team and doctor see it; validation names the field', async () => {
      const p = await w.project('meet', 'in_progress', 'private');
      const body = { day: 2, time: '11:00', location: 'Lab 3', repeatWeekly: true, reminder: 'scheduled' };
      const a = await call('doc1', 'put', `/teams/${p.team!.id}/meeting`, body).expect(200);
      expect(a.body).toMatchObject({ teamId: p.team!.id, doctorId: w.doc1.id, ...body });
      const b = await call('doc1', 'put', `/teams/${p.team!.id}/meeting`, { ...body, time: '13:30' }).expect(200);
      expect(b.body.id).toBe(a.body.id);
      expect((await call('leader', 'get', `/meetings?teamId=${p.team!.id}`)).body[0]).toMatchObject({ time: '13:30', teamName: 'meet Team', projectName: 'meet' });
      for (const bad of [{ day: 7 }, { time: '25:00' }, { location: '' }, { reminder: 'soon' }]) {
        const r = await call('doc1', 'put', `/teams/${p.team!.id}/meeting`, { ...body, ...bad }).expect(422);
        expect(r.body.details.field).toBe(Object.keys(bad)[0]);
      }
    });
    it('summary: progress, overdue, health and current phase come from the tasks', async () => {
      const p = await w.project('summ', 'in_progress', 'private');
      const t = p.team!.id;
      const mk = (title: string, phase: string, due: Date, status: string) => c.prisma.task.create({ data: { teamId: t, phase, title, startDate: new Date(Date.now() - 20 * 86_400_000), dueDate: due, status } });
      await mk('a', 'SRS', new Date(Date.now() - 5 * 86_400_000), 'done');
      await mk('b', 'Design', new Date(Date.now() - 3 * 86_400_000), 'in_progress'); // overdue
      await mk('c', 'Testing', new Date(Date.now() + 9 * 86_400_000), 'todo');
      await mk('d', 'Testing', new Date(Date.now() + 10 * 86_400_000), 'todo');
      const s = (await call('doc1', 'get', `/teams/${t}/summary`).expect(200)).body;
      expect(s).toMatchObject({ teamId: t, projectStatus: 'in_progress', memberCount: 2, progress: 25, overdue: 1, health: 'at_risk', currentPhase: 'Design', lastReportAt: null, unreadReports: 0 });
      expect((await call('doc1', 'get', '/doctor/teams')).status).toBe(200);
    });
  });
});
