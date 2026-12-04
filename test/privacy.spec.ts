import { bearer, login, makeApp, seedWorld, TestCtx } from './helpers';

type W = Awaited<ReturnType<typeof seedWorld>>;
const LEVELS = ['public', 'college_only', 'companies_after_approval', 'private'] as const;

describe('privacy and visibility', () => {
  let c: TestCtx;
  let w: W;
  const ids: Record<string, string> = {};
  const tok: Record<string, string | null> = {};

  beforeAll(async () => {
    c = await makeApp();
    w = await seedWorld(c);
    for (const lvl of LEVELS) ids[lvl] = (await w.project(`pub-${lvl}`, 'published', lvl)).id;
    ids.draft = (await w.project('in-progress-public', 'in_progress', 'public')).id;
    ids.pending = (await w.project('pending-public', 'pending_approval', 'public')).id;
    tok.visitor = null;
    tok.outsider = await login(c, 'omar@fci.kfs.edu.eg');
    tok.team = await login(c, 'lena@fci.kfs.edu.eg');
    tok.otherDoctor = await login(c, 'doc2@fci.kfs.edu.eg');
    tok.supervisor = await login(c, 'doc1@fci.kfs.edu.eg');
    tok.verifiedCo = await login(c, 'hr@v.com');
    tok.unverifiedCo = await login(c, 'hr@n.com');
    tok.admin = await login(c, 'admin@fci.kfs.edu.eg');
  });
  afterAll(() => c.close());

  const as = (who: string, req: any) => (tok[who] ? req.set(bearer(tok[who]!)) : req);
  const get = (who: string, path: string) => as(who, c.http().get(path));

  // who may open a PUBLISHED project at each level (rules 1-3 first, then the table)
  const TABLE: Record<(typeof LEVELS)[number], Record<string, boolean>> = {
    public:                   { visitor: true,  outsider: true, otherDoctor: true, verifiedCo: true,  unverifiedCo: true,  team: true, supervisor: true, admin: true },
    college_only:             { visitor: false, outsider: true, otherDoctor: true, verifiedCo: false, unverifiedCo: false, team: true, supervisor: true, admin: true },
    companies_after_approval: { visitor: false, outsider: true, otherDoctor: true, verifiedCo: true,  unverifiedCo: false, team: true, supervisor: true, admin: true },
    private:                  { visitor: false, outsider: false, otherDoctor: false, verifiedCo: false, unverifiedCo: false, team: true, supervisor: true, admin: true },
  };

  describe.each(LEVELS)('published project, privacy=%s', (lvl) => {
    it.each(Object.entries(TABLE[lvl]))('GET /projects/:id as %s → %s', async (who, allowed) => {
      const r = await get(who, `/api/projects/${ids[lvl]}`);
      expect(r.status).toBe(allowed ? 200 : 403);
      if (!allowed) expect(r.body.code).toBe('FORBIDDEN');
    });
    it.each(Object.entries(TABLE[lvl]))('GET /projects lists it for %s → %s', async (who, allowed) => {
      const r = await get(who, '/api/projects?pageSize=50').expect(200);
      expect(r.body.items.some((p: any) => p.id === ids[lvl])).toBe(allowed);
    });
  });

  it('GET /projects total counts only visible projects', async () => {
    const counts: Record<string, number> = {};
    for (const who of Object.keys(tok)) counts[who] = (await get(who, '/api/projects?pageSize=50').expect(200)).body.total;
    expect(counts).toEqual({ visitor: 1, outsider: 3, otherDoctor: 3, verifiedCo: 2, unverifiedCo: 1, team: 4, supervisor: 4, admin: 4 });
  });

  it('unpublished projects are never in the catalogue, even for admin and the team', async () => {
    for (const who of ['admin', 'team', 'supervisor']) {
      const r = await get(who, '/api/projects?pageSize=50').expect(200);
      expect(r.body.items.map((p: any) => p.id)).not.toContain(ids.draft);
      expect(r.body.items.map((p: any) => p.id)).not.toContain(ids.pending);
    }
  });

  it('unpublished project by id: only admin, team and supervisor; others 403; unknown id 404', async () => {
    const expected: Record<string, number> = { visitor: 403, outsider: 403, otherDoctor: 403, verifiedCo: 403, unverifiedCo: 403, team: 200, supervisor: 200, admin: 200 };
    for (const [who, status] of Object.entries(expected)) expect((await get(who, `/api/projects/${ids.draft}`)).status).toBe(status);
    expect((await get('admin', '/api/projects/does-not-exist')).status).toBe(404);
    expect((await get('visitor', '/api/projects/does-not-exist')).body.code).toBe('NOT_FOUND');
  });

  it('a student who is only PENDING on the team does not get team access to a private project', async () => {
    const proj = await c.prisma.project.findUnique({ where: { id: ids.private }, include: { team: true } });
    await c.prisma.membership.create({ data: { teamId: proj!.team!.id, studentId: w.out.id, state: 'pending' } });
    expect((await get('outsider', `/api/projects/${ids.private}`)).status).toBe(403);
  });

  it('Page<T> shape and filters', async () => {
    const r = await get('visitor', '/api/projects?page=1&pageSize=6&field=AI&readiness=prototype&q=PUB-PUBLIC').expect(200);
    expect(r.body).toEqual({ items: expect.any(Array), total: 1, page: 1, pageSize: 6 });
    expect((await get('visitor', '/api/projects?field=Nope')).status).toBe(422);
  });

  describe('PRIVACY: no student contact details in public responses', () => {
    const EMAILS = ['lena@fci.kfs.edu.eg', 'mona@fci.kfs.edu.eg', 'omar@fci.kfs.edu.eg'];
    const leak = (body: unknown) => EMAILS.some((e) => JSON.stringify(body).includes(e)) || /phone|mobile/i.test(JSON.stringify(Object.keys(flat(body))));
    const flat = (o: any, out: Record<string, 1> = {}): Record<string, 1> => { if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { out[k] = 1; flat(v, out); } return out; };

    it.each(['visitor', 'verifiedCo', 'unverifiedCo', 'outsider', 'otherDoctor'])('catalogue and detail for %s contain no e-mail or phone', async (who) => {
      const list = await get(who, '/api/projects?pageSize=50').expect(200);
      expect(leak(list.body)).toBe(false);
      const one = await get(who, `/api/projects/${ids.public}`).expect(200);
      expect(leak(one.body)).toBe(false);
    });

    it('PublicProject.team is names and isLeader only; no teamId, no review; only allowed evidence', async () => {
      const r = await get('visitor', `/api/projects/${ids.public}`).expect(200);
      expect(r.body.team).toEqual([{ name: 'Lena Leader', isLeader: true }, { name: 'Mona Member', isLeader: false }]);
      expect(r.body).not.toHaveProperty('teamId');
      expect(r.body).not.toHaveProperty('review');
      expect(r.body.evidence.map((e: any) => e.id)).toEqual(['e1']);
      expect(r.body.supervisorName).toBe('Dr. One');
      expect(r.body.verifiedBySupervisor).toBe(true);
    });

    it('pending or removed members are not listed as team on the public project', async () => {
      const r = await get('visitor', `/api/projects/${ids.public}`).expect(200);
      expect(r.body.team.map((m: any) => m.name)).not.toContain('Omar Outsider');
    });
  });

  describe('GET /projects/:id/record (team, supervising doctor, admin only)', () => {
    it.each([['visitor', 401], ['outsider', 403], ['otherDoctor', 403], ['verifiedCo', 403], ['unverifiedCo', 403], ['team', 200], ['supervisor', 200], ['admin', 200]])(
      'as %s → %s', async (who, status) => {
        // even for a PUBLIC published project, the record is stricter than the catalogue
        expect((await get(who as string, `/api/projects/${ids.public}/record`)).status).toBe(status);
      });
    it('returns the full Project with non-public evidence and the review record', async () => {
      const r = await get('team', `/api/projects/${ids.public}/record`).expect(200);
      expect(r.body.evidence).toHaveLength(2);
      expect(r.body.review).toMatchObject({ decision: 'approved' });
      expect(r.body.teamId).toEqual(expect.any(String));
    });
  });

  it('setPrivacy applies immediately to what visitors can see', async () => {
    const id = (await w.project('flip', 'published', 'public')).id;
    expect((await get('visitor', `/api/projects/${id}`)).status).toBe(200);
    await as('team', c.http().patch(`/api/projects/${id}/privacy`)).send({ privacy: 'college_only' }).expect(200);
    expect((await get('visitor', `/api/projects/${id}`)).status).toBe(403);
    expect((await get('outsider', `/api/projects/${id}`)).status).toBe(200);
  });

  it('visibility follows an expired token as a visitor on public routes (no redirect loop)', async () => {
    const r = await c.http().get('/api/projects').set(bearer('stale-token')).expect(200);
    expect(r.body).toHaveProperty('items');
  });
});
