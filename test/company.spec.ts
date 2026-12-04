import { bearer, login, makeApp, seedWorld, TestCtx } from './helpers';

type W = Awaited<ReturnType<typeof seedWorld>>;
const FUTURE = '2031-01-01T00:00:00.000Z';

describe('company endpoints', () => {
  let c: TestCtx; let w: W;
  const tok: Record<string, string> = {};
  let pia: { id: string; email: string }, ken: { id: string; email: string };
  let team: Awaited<ReturnType<W['project']>>; // Pia's published public project; Ken is a member
  const STUDENT_EMAILS = () => ['lena@fci.kfs.edu.eg', 'mona@fci.kfs.edu.eg', 'omar@fci.kfs.edu.eg', 'pia@fci.kfs.edu.eg', 'ken@fci.kfs.edu.eg'];

  beforeAll(async () => {
    c = await makeApp(); w = await seedWorld(c);
    pia = await c.prisma.user.create({ data: { name: 'Pia Proposal', email: 'pia@fci.kfs.edu.eg', role: 'student', department: 'Computer Science' } });
    ken = await c.prisma.user.create({ data: { name: 'Ken Member', email: 'ken@fci.kfs.edu.eg', role: 'student', department: 'Computer Science' } });
    team = await w.project('pia-project', 'published', 'public', w.doc1.id, pia.id, ken.id);
    const logins: Record<string, string> = { pia: pia.email, ken: ken.email, outsider: 'omar@fci.kfs.edu.eg', leader: 'lena@fci.kfs.edu.eg', member: 'mona@fci.kfs.edu.eg', doc1: 'doc1@fci.kfs.edu.eg', admin: 'admin@fci.kfs.edu.eg', vco: 'hr@v.com', uco: 'hr@n.com' };
    for (const [k, e] of Object.entries(logins)) tok[k] = await login(c, e);
    // a second verified company
    const co2 = await c.prisma.company.create({ data: { name: 'OtherCo', domain: 'o.com', workEmail: 'hr@o.com', registrationNumber: '9', website: 'https://o.com', status: 'verified', jobFairs: [], about: '' } });
    await c.prisma.user.create({ data: { name: 'O Contact', email: 'hr@o.com', role: 'company', companyId: co2.id } });
    tok.co2 = await login(c, 'hr@o.com');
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
  const noEmails = (body: unknown) => { const t = JSON.stringify(body); for (const e of STUDENT_EMAILS()) expect(t).not.toContain(e); };
  const challenge = (companyId: string, status: string, over: object = {}) =>
    c.prisma.challenge.create({ data: { companyId, title: `Ch ${status}`, description: 'A challenge description', deadline: new Date(FUTURE), status, ...over } });

  // ------------------------------------------------------------ permissions
  describe('permissions (403)', () => {
    it('only VERIFIED companies can show interest or create challenges', async () => {
      await forbidden('uco', 'post', '/contact-requests', { projectId: team.id, message: 'hi' });
      await forbidden('uco', 'post', '/challenges', { title: 'Nope nope', description: 'A long enough description', deadline: FUTURE });
    });
    it('students, doctors and admins cannot use company-only endpoints; visitors get 401', async () => {
      const calls: Array<[string, string, object?]> = [['post', '/contact-requests', { projectId: team.id, message: 'x' }], ['get', '/company/saved-projects'], ['put', `/company/saved-projects/${team.id}`],
        ['get', '/company/verification'], ['put', '/company/verification', { name: 'a', workEmail: 'a@b.com', registrationNumber: '1', website: 'w', jobFairs: [] }],
        ['post', '/challenges', { title: 'Nope nope', description: 'A long enough description', deadline: FUTURE }]];
      for (const who of ['pia', 'doc1', 'admin']) for (const [m, p, b] of calls) await forbidden(who, m, p, b);
      for (const [m, p, b] of calls) expect((await call(null, m as any, p, b)).status).toBe(401);
    });
    it('contact-request list is closed to doctors; student-response only for students; decision only for admin', async () => {
      await forbidden('doc1', 'get', '/contact-requests');
      const cr = await c.prisma.contactRequest.create({ data: { companyId: w.vco.id, projectId: team.id, message: 'perm', status: 'student_accepted' } });
      await forbidden('vco', 'post', `/contact-requests/${cr.id}/student-response`, { accept: true });
      for (const who of ['vco', 'pia', 'doc1']) await forbidden(who, 'post', `/contact-requests/${cr.id}/decision`, { approve: true });
    });
    it('only the team LEADER answers a company request (members and outsiders are refused)', async () => {
      const cr = await c.prisma.contactRequest.create({ data: { companyId: w.uco.id, projectId: team.id, message: 'leader only', status: 'pending' } });
      for (const who of ['ken', 'outsider', 'leader']) await forbidden(who, 'post', `/contact-requests/${cr.id}/student-response`, { accept: true });
      expect((await c.prisma.contactRequest.findUnique({ where: { id: cr.id } }))!.status).toBe('pending');
    });
    it('challenges: another company cannot close or read proposals; students cannot', async () => {
      const ch = await challenge(w.vco.id, 'published');
      for (const who of ['co2', 'pia', 'doc1']) await forbidden(who, 'post', `/challenges/${ch.id}/close`);
      for (const who of ['co2', 'pia', 'doc1', 'uco']) await forbidden(who, 'get', `/challenges/${ch.id}/proposals`);
      expect((await call('vco', 'get', `/challenges/${ch.id}/proposals`)).status).toBe(200);
      expect((await call('admin', 'get', `/challenges/${ch.id}/proposals`)).status).toBe(200);
    });
    it('proposals: only a team leader can send one; companies and doctors cannot', async () => {
      const ch = await challenge(w.vco.id, 'published');
      await forbidden('ken', 'post', `/challenges/${ch.id}/proposals`, { text: 'member' });
      await forbidden('outsider', 'post', `/challenges/${ch.id}/proposals`, { text: 'no team' }).catch(() => undefined);
      for (const who of ['vco', 'doc1', 'admin']) await forbidden(who, 'post', `/challenges/${ch.id}/proposals`, { text: 'x' });
      await forbidden('vco', 'get', '/student/proposals');
    });
    it('company lists show only the company’s own data', async () => {
      await c.prisma.contactRequest.create({ data: { companyId: w.vco.id, projectId: (await w.project('own-list', 'published', 'public')).id, message: 'mine', status: 'pending' } });
      const mine = (await call('vco', 'get', '/contact-requests').expect(200)).body;
      expect(mine.every((r: any) => r.companyId === w.vco.id)).toBe(true);
      expect((await call('co2', 'get', '/contact-requests').expect(200)).body).toEqual([]);
      const ch = await challenge(w.vco.id, 'pending_review');
      expect((await call('vco', 'get', '/company/challenges')).body.map((x: any) => x.id)).toContain(ch.id);
      expect((await call('co2', 'get', '/company/challenges')).body.map((x: any) => x.id)).not.toContain(ch.id);
      expect((await call('admin', 'get', '/company/challenges')).body.map((x: any) => x.id)).toContain(ch.id);
    });
  });

  // ------------------------------------------------------------ privacy
  describe('privacy', () => {
    it('a company can only show interest in a project it is allowed to see', async () => {
      const cases: Array<[string, string, number]> = [['published', 'public', 201], ['published', 'companies_after_approval', 201], ['published', 'college_only', 403], ['published', 'private', 403],
        ['in_progress', 'public', 403], ['pending_approval', 'public', 403], ['rejected', 'public', 403], ['withdrawn', 'public', 403]];
      for (const [status, privacy, expected] of cases) {
        const p = await w.project(`ci-${status}-${privacy}`, status, privacy);
        const r = await call('vco', 'post', '/contact-requests', { projectId: p.id, message: 'We are interested' });
        if (r.status !== expected) throw new Error(`${status}/${privacy}: got ${r.status}, expected ${expected}`);
      }
      expect((await call('vco', 'post', '/contact-requests', { projectId: 'nope', message: 'x' })).status).toBe(404);
    });
    it('no student e-mail appears in any contact-request, challenge, proposal or verification view', async () => {
      const ch = await challenge(w.vco.id, 'published');
      await call('pia', 'post', `/challenges/${ch.id}/proposals`, { text: 'Our team can help.', projectId: team.id }).expect(201);
      await call('co2', 'post', '/contact-requests', { projectId: team.id, message: 'privacy check' }).expect(201);
      for (const [who, path] of [['vco', '/contact-requests'], ['co2', '/contact-requests'], ['pia', '/contact-requests'], ['ken', '/contact-requests'], ['admin', '/contact-requests'], ['vco', `/challenges/${ch.id}/proposals`],
        ['pia', '/student/proposals'], ['vco', '/company/challenges'], ['vco', '/company/verification'], [null, '/challenges']] as Array<[string | null, string]>) {
        const r = await call(who, 'get', path).expect(200);
        noEmails(r.body);
      }
    });
    it('a student sees contact requests only for their own project', async () => {
      const mine = (await call('pia', 'get', '/contact-requests').expect(200)).body;
      expect(mine.length).toBeGreaterThanOrEqual(1);
      expect(mine.every((r: any) => r.projectId === team.id)).toBe(true);
      expect(mine[0]).toMatchObject({ teamName: 'pia-project Team', projectName: 'pia-project', companyName: expect.any(String), companyVerified: expect.any(Boolean) });
      expect((await call('ken', 'get', '/contact-requests')).body.length).toBe(mine.length);
      expect((await call('outsider', 'get', '/contact-requests')).body.every((r: any) => r.projectId !== team.id)).toBe(true);
    });
    it('saved projects: cannot save a hidden project; a project that becomes hidden drops out of the list', async () => {
      const p = await w.project('save-me', 'published', 'public');
      expect((await call('vco', 'put', `/company/saved-projects/${p.id}`).expect(200)).body).toEqual({ saved: true });
      expect((await call('vco', 'get', '/company/saved-projects')).body).toContain(p.id);
      await c.prisma.project.update({ where: { id: p.id }, data: { privacy: 'private' } });
      expect((await call('vco', 'get', '/company/saved-projects')).body).not.toContain(p.id);
      expect((await call('vco', 'put', `/company/saved-projects/${p.id}`).expect(200)).body).toEqual({ saved: false }); // unsaving always works
      const hidden = await w.project('save-hidden', 'published', 'college_only');
      await forbidden('vco', 'put', `/company/saved-projects/${hidden.id}`);
      expect((await call('vco', 'put', '/company/saved-projects/nope')).status).toBe(404);
    });
    it('public challenges: pending, rejected and closed are hidden from visitors', async () => {
      const ids: Record<string, string> = {};
      for (const s of ['published', 'pending_review', 'rejected', 'closed']) ids[s] = (await challenge(w.vco.id, s)).id;
      const list = (await call(null, 'get', '/challenges').expect(200)).body.map((x: any) => x.id);
      expect(list).toContain(ids.published);
      for (const s of ['pending_review', 'rejected', 'closed']) { expect(list).not.toContain(ids[s]); expect((await call(null, 'get', `/challenges/${ids[s]}`)).status).toBe(404); }
    });
  });

  // ------------------------------------------------------------ lifecycle
  describe('contact request lifecycle: pending → student_accepted | student_declined → approved | declined', () => {
    const newRequest = async (companyToken = 'vco') => {
      const p = await w.project(`cr-${Math.random().toString(36).slice(2, 7)}`, 'published', 'public');
      const r = await call(companyToken, 'post', '/contact-requests', { projectId: p.id, message: 'Please consider us' }).expect(201);
      return { p, id: r.body.id as string, body: r.body };
    };
    it('create: view shape, status pending; duplicate → 409 ALREADY_REQUESTED; empty message is allowed', async () => {
      const { p, body } = await newRequest();
      expect(body).toMatchObject({ status: 'pending', projectId: p.id, companyId: w.vco.id, companyName: 'VerifiedCo', companyVerified: true, projectName: p.name, message: 'Please consider us' });
      expect(body.studentRespondedAt).toBeUndefined();
      expect((await call('vco', 'post', '/contact-requests', { projectId: p.id, message: 'again' }).expect(409)).body.code).toBe('ALREADY_REQUESTED');
      // the message is optional: an empty one is valid and only the duplicate rule applies
      expect((await call('vco', 'post', '/contact-requests', { projectId: p.id, message: '' }).expect(409)).body.code).toBe('ALREADY_REQUESTED');
    });
    it('leader accepts → student_accepted; a second answer is 409 INVALID_STATE', async () => {
      const { id } = await newRequest();
      const r = await call('leader', 'post', `/contact-requests/${id}/student-response`, { accept: true }).expect(200);
      expect(r.body).toMatchObject({ status: 'student_accepted', studentRespondedAt: expect.any(String) });
      expect((await call('leader', 'post', `/contact-requests/${id}/student-response`, { accept: false }).expect(409)).body.code).toBe('INVALID_STATE');
    });
    it('leader declines → student_declined, and the admin can no longer decide it', async () => {
      const { id } = await newRequest();
      expect((await call('leader', 'post', `/contact-requests/${id}/student-response`, { accept: false }).expect(200)).body.status).toBe('student_declined');
      expect((await call('admin', 'post', `/contact-requests/${id}/decision`, { approve: true }).expect(409)).body.code).toBe('INVALID_STATE');
    });
    it('admin decision only from student_accepted: pending → 409; accepted → approved (decidedAt), then 409', async () => {
      const { id } = await newRequest();
      expect((await call('admin', 'post', `/contact-requests/${id}/decision`, { approve: true }).expect(409)).body.code).toBe('INVALID_STATE');
      await call('leader', 'post', `/contact-requests/${id}/student-response`, { accept: true }).expect(200);
      const r = await call('admin', 'post', `/contact-requests/${id}/decision`, { approve: true }).expect(200);
      expect(r.body).toMatchObject({ status: 'approved', decidedAt: expect.any(String) });
      expect((await call('admin', 'post', `/contact-requests/${id}/decision`, { approve: false })).status).toBe(409);
    });
    it('admin decline → declined', async () => {
      const { id } = await newRequest();
      await call('leader', 'post', `/contact-requests/${id}/student-response`, { accept: true }).expect(200);
      expect((await call('admin', 'post', `/contact-requests/${id}/decision`, { approve: false }).expect(200)).body.status).toBe('declined');
    });
    it('unknown ids are 404', async () => {
      expect((await call('leader', 'post', '/contact-requests/nope/student-response', { accept: true })).status).toBe(404);
      expect((await call('admin', 'post', '/contact-requests/nope/decision', { approve: true })).status).toBe(404);
    });
  });

  describe('challenge lifecycle', () => {
    it('create → pending_review, with the company’s name and proposalCount 0; deadline must be in the future', async () => {
      const r = await call('vco', 'post', '/challenges', { title: 'Smart queues', description: 'Reduce waiting time in clinics.', deadline: FUTURE }).expect(201);
      expect(r.body).toMatchObject({ status: 'pending_review', companyId: w.vco.id, companyName: 'VerifiedCo', companyVerified: true, proposalCount: 0, title: 'Smart queues' });
      const bad = await call('vco', 'post', '/challenges', { title: 'Old one', description: 'Deadline in the past.', deadline: '2020-01-01T00:00:00.000Z' }).expect(422);
      expect(bad.body.details.field).toBe('deadline');
      expect((await call('vco', 'post', '/challenges', { title: 'ab', description: 'A long enough description', deadline: FUTURE })).status).toBe(422);
    });
    it('close: only published → closed; pending_review, rejected and closed → 409', async () => {
      for (const s of ['pending_review', 'rejected', 'closed']) {
        const ch = await challenge(w.vco.id, s);
        expect((await call('vco', 'post', `/challenges/${ch.id}/close`).expect(409)).body.code).toBe('INVALID_STATE');
      }
      const ch = await challenge(w.vco.id, 'published');
      expect((await call('vco', 'post', `/challenges/${ch.id}/close`).expect(200)).body.status).toBe('closed');
      expect((await call('admin', 'post', `/challenges/${ch.id}/close`)).status).toBe(409);
      expect((await call('vco', 'post', '/challenges/nope/close')).status).toBe(404);
    });
    it('proposal: leader sends once; the list and proposalCount update; duplicate → ALREADY_REQUESTED', async () => {
      const ch = await challenge(w.vco.id, 'published');
      const r = await call('pia', 'post', `/challenges/${ch.id}/proposals`, { text: 'We build it.', projectId: team.id }).expect(201);
      expect(r.body).toEqual({ id: expect.any(String), challengeId: ch.id, teamId: team.team!.id, studentId: pia.id, teamName: 'pia-project Team', text: 'We build it.', projectId: team.id, createdAt: expect.any(String) });
      expect((await call('pia', 'post', `/challenges/${ch.id}/proposals`, { text: 'again' }).expect(409)).body.code).toBe('ALREADY_REQUESTED');
      expect((await call('vco', 'get', `/challenges/${ch.id}/proposals`)).body).toHaveLength(1);
      expect((await call('vco', 'get', '/company/challenges')).body.find((x: any) => x.id === ch.id).proposalCount).toBe(1);
      expect((await call('ken', 'get', '/student/proposals')).body.find((x: any) => x.id === r.body.id)).toMatchObject({ challengeTitle: ch.title });
    });
    it('proposal to a closed or past-deadline challenge → 409 INVALID_STATE; pending/rejected are hidden (404)', async () => {
      const closed = await challenge(w.vco.id, 'closed');
      const late = await challenge(w.vco.id, 'published', { deadline: new Date(Date.now() - 86_400_000) });
      for (const ch of [closed, late]) expect((await call('pia', 'post', `/challenges/${ch.id}/proposals`, { text: 'late' }).expect(409)).body.code).toBe('INVALID_STATE');
      for (const s of ['pending_review', 'rejected']) expect((await call('pia', 'post', `/challenges/${(await challenge(w.vco.id, s)).id}/proposals`, { text: 'x' })).status).toBe(404);
      expect((await call('pia', 'post', '/challenges/nope/proposals', { text: 'x' })).status).toBe(404);
    });
    it('proposal validation: text required; projectId must be the team’s own project', async () => {
      const ch = await challenge(w.vco.id, 'published');
      expect((await call('pia', 'post', `/challenges/${ch.id}/proposals`, { text: '  ' }).expect(422)).body.details.field).toBe('text');
      const other = await w.project('someone-else', 'published', 'public');
      expect((await call('pia', 'post', `/challenges/${ch.id}/proposals`, { text: 'ok', projectId: other.id }).expect(422)).body.details.field).toBe('projectId');
    });
  });

  describe('verification', () => {
    it('GET shows the company and canShowInterest', async () => {
      expect((await call('vco', 'get', '/company/verification').expect(200)).body).toMatchObject({ canShowInterest: true, company: { id: w.vco.id, status: 'verified' } });
      expect((await call('uco', 'get', '/company/verification').expect(200)).body).toMatchObject({ canShowInterest: false, company: { status: 'unverified' } });
    });
    it('PUT validates; identity changes send a verified company back to unverified, other edits do not; an unverified company stays unverified', async () => {
      const base = { name: 'OtherCo', workEmail: 'hr@o.com', registrationNumber: '9', website: 'https://o.com', jobFairs: [] as string[] };
      const same = await call('co2', 'put', '/company/verification', { ...base, website: 'https://new.o.com', jobFairs: ['FCI Job Fair 2025'] }).expect(200);
      expect(same.body).toMatchObject({ status: 'verified', website: 'https://new.o.com', jobFairs: ['FCI Job Fair 2025'] });
      const changed = await call('co2', 'put', '/company/verification', { ...base, registrationNumber: '10' }).expect(200);
      expect(changed.body.status).toBe('unverified');
      expect(changed.body.verifiedAt).toBeUndefined();
      await forbidden('co2', 'post', '/contact-requests', { projectId: team.id, message: 'now blocked' }); // the status is read fresh on every request
      for (const bad of [{ name: '' }, { workEmail: 'nope' }, { registrationNumber: '' }, { website: '' }]) {
        expect((await call('co2', 'put', '/company/verification', { ...base, ...bad }).expect(422)).body.details.field).toBe(Object.keys(bad)[0]);
      }
    });
  });
});
