import { bearer, login, makeApp, seedWorld, TestCtx } from './helpers';

type W = Awaited<ReturnType<typeof seedWorld>>;

const wizard = (over: object = {}) => ({
  problem: 'Students lose track of tasks', solution: 'A dashboard', results: [{ label: 'Accuracy', value: '92%' }], technologies: ['NestJS', 'React'],
  field: 'Web', readiness: 'prototype', evidence: [{ kind: 'github', label: 'Code', url: 'https://github.com/a/b', allowed: true }], privacy: 'public', consent: true, ...over,
});

describe('project lifecycle (409 INVALID_STATE for everything else)', () => {
  let c: TestCtx; let w: W;
  let lead: string; let admin: string; let doc: string;
  beforeAll(async () => {
    c = await makeApp(); w = await seedWorld(c);
    lead = await login(c, 'lena@fci.kfs.edu.eg'); admin = await login(c, 'admin@fci.kfs.edu.eg'); doc = await login(c, 'doc1@fci.kfs.edu.eg');
  });
  afterAll(() => c.close());

  const post = (t: string, path: string, body: object = {}) => c.http().post(`/api/${path}`).set(bearer(t)).send(body);
  const setStatus = (id: string, status: string) => c.prisma.project.update({ where: { id }, data: { status } });
  const addTask = (teamId: string, over: object = {}) => post(lead, `teams/${teamId}/tasks`, { phase: 'Design', title: 'Wireframes', dueDate: '2030-01-01', ...over });

  describe('in_progress → submitted (final submission)', () => {
    it('409 INVALID_STATE when there are no tasks', async () => {
      const p = await w.project('fs-none', 'in_progress', 'private');
      const r = await post(lead, `projects/${p.id}/final-submission`).expect(409);
      expect(r.body.code).toBe('INVALID_STATE');
    });
    it('open tasks need confirmOpenTasks; then it succeeds and sets finalSubmittedAt', async () => {
      const p = await w.project('fs-open', 'in_progress', 'private');
      await addTask(p.team!.id).expect(201);
      const r = await post(lead, `projects/${p.id}/final-submission`, { summary: 'done' }).expect(409);
      expect(r.body).toMatchObject({ code: 'INVALID_STATE', details: { field: 'confirmOpenTasks' } });
      const ok = await post(lead, `projects/${p.id}/final-submission`, { confirmOpenTasks: true }).expect(201);
      expect(ok.body).toMatchObject({ status: 'submitted', finalSubmittedAt: expect.any(String) });
    });
    it('a second final submission is 409 INVALID_STATE', async () => {
      const p = await w.project('fs-twice', 'in_progress', 'private');
      await addTask(p.team!.id);
      await post(lead, `projects/${p.id}/final-submission`, { confirmOpenTasks: true }).expect(201);
      expect((await post(lead, `projects/${p.id}/final-submission`, { confirmOpenTasks: true }).expect(409)).body.code).toBe('INVALID_STATE');
    });
    it.each(['submitted', 'defended', 'pending_approval', 'published', 'rejected', 'withdrawn'])('from %s → 409', async (from) => {
      const p = await w.project(`fs-from-${from}`, from, 'private');
      expect((await post(lead, `projects/${p.id}/final-submission`, { confirmOpenTasks: true })).status).toBe(409);
    });
    it('tasks can only be added while in_progress', async () => {
      const p = await w.project('tasks-locked', 'submitted', 'private');
      expect((await addTask(p.team!.id).expect(409)).body.code).toBe('INVALID_STATE');
    });
  });

  describe('defended | rejected → pending_approval (publish wizard)', () => {
    it.each(['in_progress', 'submitted', 'pending_approval', 'published', 'withdrawn'])('from %s → 409 INVALID_STATE', async (from) => {
      const p = await w.project(`pr-from-${from}`, from, 'private');
      const r = await post(lead, `projects/${p.id}/publish-request`, wizard()).expect(409);
      expect(r.body.code).toBe('INVALID_STATE');
    });
    it('consent is required: 422 VALIDATION with details.field = consent; nothing changes', async () => {
      const p = await w.project('pr-consent', 'defended', 'private');
      const r = await post(lead, `projects/${p.id}/publish-request`, wizard({ consent: false })).expect(422);
      expect(r.body).toMatchObject({ code: 'VALIDATION', details: { field: 'consent' } });
      expect((await c.prisma.project.findUnique({ where: { id: p.id } }))!.status).toBe('defended');
    });
    it('missing required content is 422 with the field name', async () => {
      const p = await w.project('pr-missing', 'defended', 'private');
      const r = await post(lead, `projects/${p.id}/publish-request`, wizard({ problem: '' })).expect(422);
      expect(r.body.details.field).toBe('problem');
    });
    it('defended → pending_approval, review is pending with consent recorded, draft removed', async () => {
      const p = await w.project('pr-ok', 'defended', 'private');
      await c.http().put(`/api/projects/${p.id}/wizard-draft`).set(bearer(lead)).send({ step: 2, problem: 'draft' }).expect(200);
      const r = await post(lead, `projects/${p.id}/publish-request`, wizard()).expect(201);
      expect(r.body).toMatchObject({ status: 'pending_approval', privacy: 'public', review: { decision: 'pending', consentGiven: true } });
      expect(r.body.evidence[0].id).toEqual(expect.any(String));
      const d = await c.http().get(`/api/projects/${p.id}/wizard-draft`).set(bearer(lead)).expect(200);
      expect(d.text).toBe('null');
    });
    it('a rejected project can be resubmitted', async () => {
      const p = await w.project('pr-resubmit', 'rejected', 'private');
      const r = await post(lead, `projects/${p.id}/publish-request`, wizard()).expect(201);
      expect(r.body.status).toBe('pending_approval');
    });
    it('a second send while pending_approval is 409', async () => {
      const p = await w.project('pr-twice', 'defended', 'private');
      await post(lead, `projects/${p.id}/publish-request`, wizard()).expect(201);
      await post(lead, `projects/${p.id}/publish-request`, wizard()).expect(409);
    });
  });

  describe('wizard draft', () => {
    it('is null until saved, then merges partial saves', async () => {
      const p = await w.project('draft', 'defended', 'private');
      expect((await c.http().get(`/api/projects/${p.id}/wizard-draft`).set(bearer(lead)).expect(200)).text).toBe('null');
      await c.http().put(`/api/projects/${p.id}/wizard-draft`).set(bearer(lead)).send({ step: 2, problem: 'A' }).expect(200);
      const r = await c.http().put(`/api/projects/${p.id}/wizard-draft`).set(bearer(lead)).send({ solution: 'B', privacy: 'college_only' }).expect(200);
      expect(r.body).toMatchObject({ projectId: p.id, step: 2, problem: 'A', solution: 'B', privacy: 'college_only', consent: false, savedAt: expect.any(String) });
    });
  });

  describe('withdraw: allowed from defended onward only', () => {
    it.each(['defended', 'pending_approval', 'published', 'rejected'])('%s → withdrawn', async (from) => {
      const p = await w.project(`wd-${from}`, from, 'private');
      expect((await post(lead, `projects/${p.id}/withdraw`).expect(201)).body.status).toBe('withdrawn');
    });
    it.each(['in_progress', 'submitted', 'withdrawn'])('%s → 409 INVALID_STATE', async (from) => {
      const p = await w.project(`wd-no-${from}`, from, 'private');
      expect((await post(lead, `projects/${p.id}/withdraw`).expect(409)).body.code).toBe('INVALID_STATE');
    });
    it('an admin may withdraw too', async () => {
      const p = await w.project('wd-admin', 'published', 'public');
      expect((await post(admin, `projects/${p.id}/withdraw`).expect(201)).body.status).toBe('withdrawn');
    });
    it('a withdrawn project disappears from the public catalogue', async () => {
      const p = await w.project('wd-hidden', 'published', 'public');
      await post(lead, `projects/${p.id}/withdraw`).expect(201);
      const r = await c.http().get('/api/projects?pageSize=50').expect(200);
      expect(r.body.items.map((x: any) => x.id)).not.toContain(p.id);
    });
  });

  describe('full happy path with the doctor steps simulated in the database (doctor endpoints come later)', () => {
    it('in_progress → submitted → defended → pending_approval → published', async () => {
      const p = await w.project('journey', 'in_progress', 'public');
      await addTask(p.team!.id).expect(201);
      expect((await post(lead, `projects/${p.id}/final-submission`, { confirmOpenTasks: true }).expect(201)).body.status).toBe('submitted');
      await c.prisma.project.update({ where: { id: p.id }, data: { status: 'defended', defendedAt: new Date() } });
      await c.prisma.defenseResult.create({ data: { projectId: p.id, date: new Date(), result: 'passed', notes: 'Well done', recordedById: w.doc1.id } });
      const def = await c.http().get(`/api/projects/${p.id}/defense`).set(bearer(lead)).expect(200);
      expect(def.body).toMatchObject({ result: 'passed', notes: 'Well done' });
      expect((await post(lead, `projects/${p.id}/publish-request`, wizard()).expect(201)).body.status).toBe('pending_approval');
      await c.prisma.project.update({ where: { id: p.id }, data: { status: 'published', publishedAt: new Date(), review: { decision: 'approved', consentGiven: true } } });
      const pub = await c.http().get(`/api/projects/${p.id}`).expect(200);
      expect(pub.body).toMatchObject({ status: 'published', verifiedBySupervisor: true });
      expect((await c.http().get(`/api/projects/${p.id}/defense`).expect(401)).body.code).toBe('UNAUTHENTICATED');
      void doc;
    });
    it('GET defense returns the JSON literal null before a defense is recorded', async () => {
      const p = await w.project('no-defense', 'submitted', 'private');
      expect((await c.http().get(`/api/projects/${p.id}/defense`).set(bearer(lead)).expect(200)).text).toBe('null');
    });
  });

  describe('team membership lifecycle (pending → active | rejected | removed)', () => {
    let teamId: string; let code: string; let omar: string;
    beforeAll(async () => {
      const p = await w.project('join-team', 'in_progress', 'private', w.doc1.id, w.lead.id, null);
      teamId = p.team!.id; code = p.team!.joinCode; omar = await login(c, 'omar@fci.kfs.edu.eg');
    });
    it('unknown code is 404 CODE_NOT_FOUND', async () => {
      expect((await post(omar, 'teams/join', { code: 'NOPE00' }).expect(404)).body.code).toBe('CODE_NOT_FOUND');
    });
    it('disabled and expired codes are 409', async () => {
      await c.prisma.team.update({ where: { id: teamId }, data: { joinCodeDisabled: true } });
      expect((await post(omar, 'teams/join', { code }).expect(409)).body.code).toBe('CODE_DISABLED');
      await c.prisma.team.update({ where: { id: teamId }, data: { joinCodeDisabled: false, joinCodeExpiresAt: new Date(Date.now() - 1000) } });
      expect((await post(omar, 'teams/join', { code }).expect(409)).body.code).toBe('CODE_EXPIRED');
      await c.prisma.team.update({ where: { id: teamId }, data: { joinCodeExpiresAt: new Date(Date.now() + 86_400_000) } });
    });
    it('join creates a pending membership; a second request is 409 ALREADY_REQUESTED; leader accepts → active', async () => {
      expect((await post(omar, 'teams/join', { code: code.toLowerCase() }).expect(200)).body).toEqual({ teamName: 'join-team Team' });
      expect((await post(omar, 'teams/join', { code }).expect(409)).body.code).toBe('ALREADY_REQUESTED');
      const ws = await c.http().get('/api/me/workspace').set(bearer(omar)).expect(200);
      expect(ws.body).toMatchObject({ membership: 'pending', isLeader: false, team: null, project: null, pendingTeamName: 'join-team Team' });
      const m = await c.prisma.membership.findFirst({ where: { teamId, studentId: w.out.id } });
      const r = await post(lead, `memberships/${m!.id}/decision`, { accept: true }).expect(200);
      expect(r.body.members.find((x: any) => x.studentId === w.out.id)).toMatchObject({ state: 'active', email: 'omar@fci.kfs.edu.eg' });
      expect((await post(lead, `memberships/${m!.id}/decision`, { accept: true }).expect(409)).body.code).toBe('INVALID_STATE');
      expect((await c.http().get('/api/me/workspace').set(bearer(omar)).expect(200)).body).toMatchObject({ membership: 'active', isLeader: false });
    });
    it('already in a team → 409 ALREADY_IN_PROJECT (join and create)', async () => {
      const other = await w.project('other-team', 'in_progress', 'private', w.doc1.id, w.mem.id, null);
      expect((await post(omar, 'teams/join', { code: other.team!.joinCode }).expect(409)).body.code).toBe('ALREADY_IN_PROJECT');
      const r = await post(omar, 'projects', { name: 'My Idea', field: 'AI', supervisorId: w.doc1.id }).expect(409);
      expect(r.body.code).toBe('ALREADY_IN_PROJECT');
    });
    it('a full team is 409 TEAM_FULL', async () => {
      const p = await w.project('full-team', 'in_progress', 'private', w.doc1.id, w.mem.id, null);
      await c.prisma.team.update({ where: { id: p.team!.id }, data: { maxSize: 1 } });
      const sam = await c.prisma.user.create({ data: { name: 'Sam', email: 'sam@fci.kfs.edu.eg', role: 'student', department: 'Computer Science' } });
      const t = await login(c, sam.email);
      expect((await post(t, 'teams/join', { code: p.team!.joinCode }).expect(409)).body.code).toBe('TEAM_FULL');
    });
    it('leaving: a leader must hand over first; a member can leave and their open tasks become unassigned', async () => {
      expect((await post(lead, 'teams/leave').expect(409)).body.code).toBe('INVALID_STATE');
      const task = (await addTask(teamId, { assigneeId: w.out.id }).expect(201)).body;
      expect(task.assigneeId).toBe(w.out.id);
      await post(omar, 'teams/leave').expect(204);
      const tasks = await c.http().get(`/api/teams/${teamId}/tasks`).set(bearer(lead)).expect(200);
      expect(tasks.body[0].assigneeId).toBeNull();
      expect((await c.http().get('/api/me/workspace').set(bearer(omar))).body.membership).toBe('none');
    });
    it('createProject makes the caller leader, a join code that expires in 7 days and a pending supervision request', async () => {
      const t = omar;
      const r = await post(t, 'projects', { name: 'Smart Farm', field: 'IoT', supervisorId: w.doc2.id }).expect(201);
      expect(r.body.project).toMatchObject({ name: 'Smart Farm', status: 'in_progress', field: 'IoT', supervisorId: w.doc2.id });
      expect(r.body.team.members).toMatchObject([{ studentId: w.out.id, isLeader: true, state: 'active' }]);
      const days = (new Date(r.body.team.joinCode.expiresAt).getTime() - Date.now()) / 86_400_000;
      expect(days).toBeGreaterThan(6.9); expect(days).toBeLessThanOrEqual(7);
      expect(await c.prisma.supervisionRequest.count({ where: { projectId: r.body.project.id, doctorId: w.doc2.id, status: 'pending' } })).toBe(1);
      const bad = await post(await login(c, 'mona@fci.kfs.edu.eg'), 'projects', { name: 'X1X', field: 'AI', supervisorId: 'nope' });
      expect(bad.status).toBe(409); // Mona already has a team in the fixture
    });
  });
});
