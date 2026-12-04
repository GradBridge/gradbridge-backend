import { bearer, login, makeApp, seedWorld, TestCtx } from './helpers';

type W = Awaited<ReturnType<typeof seedWorld>>;

describe('permissions (403 cases are enforced on the server)', () => {
  let c: TestCtx; let w: W;
  const tok: Record<string, string> = {};
  let proj: Awaited<ReturnType<W['project']>>; let teamId: string; let projectId: string; let taskId: string; let memberMembership: string; let qId: string;

  beforeAll(async () => {
    c = await makeApp(); w = await seedWorld(c);
    proj = await w.project('perm', 'defended', 'public'); teamId = proj.team!.id; projectId = proj.id;
    const logins: Record<string, string> = { leader: 'lena@fci.kfs.edu.eg', member: 'mona@fci.kfs.edu.eg', outsider: 'omar@fci.kfs.edu.eg', supervisor: 'doc1@fci.kfs.edu.eg',
      otherDoctor: 'doc2@fci.kfs.edu.eg', verifiedCo: 'hr@v.com', admin: 'admin@fci.kfs.edu.eg' };
    for (const [k, e] of Object.entries(logins)) tok[k] = await login(c, e);
    await c.prisma.project.update({ where: { id: projectId }, data: { status: 'in_progress' } });
    taskId = (await c.http().post(`/api/teams/${teamId}/tasks`).set(bearer(tok.leader)).send({ phase: 'Design', title: 'T1', dueDate: '2030-01-01', assigneeId: w.mem.id }).expect(201)).body.id;
    memberMembership = (await c.prisma.membership.findFirst({ where: { teamId, studentId: w.mem.id } }))!.id;
    qId = (await c.http().post(`/api/teams/${teamId}/questions`).set(bearer(tok.member)).send({ title: 'Q', body: 'Why?' }).expect(201)).body.id;
  });
  afterAll(() => c.close());

  const call = (who: string | null, method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, body?: object) => {
    let r = c.http()[method](`/api${path}`);
    if (who) r = r.set(bearer(tok[who]));
    return body ? r.send(body) : r;
  };
  const expectForbidden = async (who: string, method: any, path: string, body?: object) => {
    const r = await call(who, method, path, body);
    expect([r.status, r.body.code]).toEqual([403, 'FORBIDDEN']);
    expect(typeof r.body.message).toBe('string');
  };

  describe('leader-only actions: members, outsiders, doctors and companies get 403', () => {
    const wizardBody = { problem: 'p', solution: 's', results: [], technologies: [], field: 'AI', readiness: 'idea', evidence: [], privacy: 'public', consent: true };
    const actions = (): Array<[string, any, string, object?]> => [
      ['save wizard draft', 'put', `/projects/${projectId}/wizard-draft`, { problem: 'x' }],
      ['publish request', 'post', `/projects/${projectId}/publish-request`, wizardBody],
      ['final submission', 'post', `/projects/${projectId}/final-submission`, {}],
      ['set privacy', 'patch', `/projects/${projectId}/privacy`, { privacy: 'private' }],
      ['set evidence visibility', 'patch', `/projects/${projectId}/evidence/e2`, { allowed: true }],
      ['create task', 'post', `/teams/${teamId}/tasks`, { phase: 'Design', title: 'x', dueDate: '2030-01-01' }],
      ['delete task', 'delete', `/tasks/${taskId}`],
      ['send weekly report', 'post', `/teams/${teamId}/weekly-reports`, { completed: ['a'], next: 'b', blockers: '' }],
      ['renew join code', 'post', `/teams/${teamId}/join-code/renew`],
      ['disable join code', 'patch', `/teams/${teamId}/join-code`, { disabled: true }],
      ['decide join request', 'post', `/memberships/${memberMembership}/decision`, { accept: true }],
      ['remove member', 'delete', `/memberships/${memberMembership}`],
      ['make leader', 'post', `/memberships/${memberMembership}/make-leader`],
    ];
    for (const who of ['member', 'outsider', 'supervisor', 'verifiedCo']) {
      it(`as ${who}`, async () => {
        for (const [, method, path, body] of actions()) {
          const r = await call(who, method, path, body);
          if (r.status !== 403) throw new Error(`${who} ${method.toUpperCase()} ${path} returned ${r.status}, expected 403`);
          expect(r.body.code).toBe('FORBIDDEN');
        }
      });
    }
    it('admin is not a leader either (403), except where the contract lists admin', async () => {
      for (const [, method, path, body] of actions()) expect((await call('admin', method, path, body)).status).toBe(403);
    });
    it('visitors get 401 UNAUTHENTICATED, not 403', async () => {
      for (const [, method, path, body] of actions()) {
        const r = await call(null, method, path, body);
        expect([r.status, r.body.code]).toEqual([401, 'UNAUTHENTICATED']);
      }
    });
    it('nothing was changed by the refused calls', async () => {
      const p = await c.prisma.project.findUnique({ where: { id: projectId } });
      expect(p).toMatchObject({ status: 'in_progress', privacy: 'public' });
      expect(await c.prisma.task.count({ where: { teamId } })).toBe(1);
      expect((await c.prisma.membership.findUnique({ where: { id: memberMembership } }))!.state).toBe('active');
    });
  });

  describe('team-only reads: team, supervising doctor and admin only', () => {
    const reads = () => [`/teams/${teamId}`, `/teams/${teamId}/tasks`, `/teams/${teamId}/weekly-reports`, `/teams/${teamId}/participation`, `/teams/${teamId}/chat`,
      `/teams/${teamId}/questions`, `/projects/${projectId}/defense`, `/projects/${projectId}/record`];
    it.each(['outsider', 'otherDoctor', 'verifiedCo'])('%s gets 403 on every one', async (who) => {
      for (const path of reads()) await expectForbidden(who, 'get', path);
    });
    it.each(['leader', 'member', 'supervisor', 'admin'])('%s gets 200 on every one', async (who) => {
      for (const path of reads()) expect((await call(who, 'get', path)).status).toBe(200);
    });
    it('unknown team is 404', async () => { expect((await call('leader', 'get', '/teams/nope')).status).toBe(404); });
    it('team detail with member e-mails is only shown to the team, supervisor and admin', async () => {
      for (const who of ['leader', 'supervisor', 'admin']) {
        expect(JSON.stringify((await call(who, 'get', `/teams/${teamId}`)).body)).toContain('mona@fci.kfs.edu.eg');
      }
      for (const who of ['outsider', 'otherDoctor', 'verifiedCo']) {
        const r = await call(who, 'get', `/teams/${teamId}`);
        expect(JSON.stringify(r.body)).not.toContain('@fci.kfs.edu.eg');
      }
    });
    it('a student removed from the team loses access', async () => {
      await call('leader', 'delete', `/memberships/${memberMembership}`).expect(200);
      await expectForbidden('member', 'get', `/teams/${teamId}/tasks`);
      expect((await c.prisma.task.findUnique({ where: { id: taskId } }))!.assigneeId).toBeNull(); // removal unassigns open tasks
      await c.prisma.membership.update({ where: { id: memberMembership }, data: { state: 'active' } });
      await c.prisma.task.update({ where: { id: taskId }, data: { assigneeId: w.mem.id } });
    });
  });

  describe('role-gated routes', () => {
    it('doctors and companies cannot use student endpoints', async () => {
      for (const who of ['supervisor', 'verifiedCo', 'admin']) {
        await expectForbidden(who, 'get', '/me/workspace');
        await expectForbidden(who, 'post', '/teams/join', { code: 'ABC123' });
        await expectForbidden(who, 'post', '/projects', { name: 'Nope', field: 'AI', supervisorId: w.doc1.id });
        await expectForbidden(who, 'post', '/teams/leave');
      }
    });
    it('only students on the team can ask questions; doctors cannot', async () => {
      await expectForbidden('supervisor', 'post', `/teams/${teamId}/questions`, { title: 'x', body: 'y' });
      await expectForbidden('outsider', 'post', `/teams/${teamId}/questions`, { title: 'x', body: 'y' });
    });
    it('answers: outsiders refused; only the supervisor’s answer marks the question answered', async () => {
      await expectForbidden('outsider', 'post', `/questions/${qId}/answers`, { body: 'hi' });
      await expectForbidden('otherDoctor', 'post', `/questions/${qId}/answers`, { body: 'hi' });
      const peer = await call('leader', 'post', `/questions/${qId}/answers`, { body: 'peer reply' }).expect(201);
      expect(peer.body.status).toBe('open');
      const doc = await call('supervisor', 'post', `/questions/${qId}/answers`, { body: 'official' }).expect(201);
      expect(doc.body.status).toBe('answered');
      expect(doc.body.answers).toHaveLength(2);
    });
    it('team chat: team and supervising doctor can post; others, including admin, cannot', async () => {
      for (const who of ['leader', 'member', 'supervisor']) expect((await call(who, 'post', `/teams/${teamId}/chat`, { body: 'hello' })).status).toBe(201);
      for (const who of ['outsider', 'otherDoctor', 'admin', 'verifiedCo']) await expectForbidden(who, 'post', `/teams/${teamId}/chat`, { body: 'hello' });
    });
    it('withdraw: only the leader or an admin', async () => {
      const p = await w.project('wd-perm', 'defended', 'public');
      for (const who of ['member', 'outsider', 'supervisor', 'verifiedCo']) await expectForbidden(who, 'post', `/projects/${p.id}/withdraw`);
    });
  });

  describe('task updates: leader or assignee only', () => {
    it('a team member who is not the assignee gets 403; the assignee may update status and note but not the rest', async () => {
      const other = (await call('leader', 'post', `/teams/${teamId}/tasks`, { phase: 'Testing', title: 'T2', dueDate: '2030-01-01', assigneeId: w.lead.id })).body.id;
      await expectForbidden('member', 'patch', `/tasks/${other}`, { status: 'in_progress' });
      await expectForbidden('outsider', 'patch', `/tasks/${taskId}`, { status: 'in_progress' });
      await expectForbidden('member', 'patch', `/tasks/${taskId}`, { title: 'renamed' });
      expect((await call('member', 'patch', `/tasks/${taskId}`, { status: 'in_progress' })).status).toBe(200);
    });
    it('marking done needs a completion note; finishing after the due date sets isLate', async () => {
      const r1 = await call('member', 'patch', `/tasks/${taskId}`, { status: 'done' }).expect(422);
      expect(r1.body).toMatchObject({ code: 'VALIDATION', details: { field: 'completionNote' } });
      await c.prisma.task.update({ where: { id: taskId }, data: { dueDate: new Date(Date.now() - 3 * 86_400_000) } });
      const r2 = await call('member', 'patch', `/tasks/${taskId}`, { status: 'done', completionNote: 'finished' }).expect(200);
      expect(r2.body).toMatchObject({ status: 'done', isLate: true, completionNote: 'finished', completedAt: expect.any(String) });
    });
  });

  describe('notifications and profile belong to the caller', () => {
    it('another user’s notification is 404; own list, unread count and read-all work', async () => {
      const mine = await call('supervisor', 'get', '/notifications').expect(200);
      expect(mine.body.length).toBeGreaterThan(0);
      expect(mine.body.every((n: any) => n.userId === w.doc1.id)).toBe(true);
      expect((await call('outsider', 'patch', `/notifications/${mine.body[0].id}`, { read: true })).status).toBe(404);
      const n = await call('supervisor', 'get', '/notifications/unread-count').expect(200);
      expect(Number(n.text)).toBeGreaterThan(0);
      expect((await call('supervisor', 'post', '/notifications/read-all').expect(200)).body.updated).toBe(Number(n.text));
      expect(Number((await call('supervisor', 'get', '/notifications/unread-count')).text)).toBe(0);
    });
    it('role in a profile patch is ignored; only name and department change', async () => {
      const r = await call('outsider', 'patch', '/me/profile', { name: 'Omar Z', role: 'admin', department: 'Computer Science' }).expect(200);
      expect(r.body).toMatchObject({ name: 'Omar Z', role: 'student', department: 'Computer Science' });
      expect((await call('outsider', 'get', '/auth/me')).body.role).toBe('student');
    });
  });
});
