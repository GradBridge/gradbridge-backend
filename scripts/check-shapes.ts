// Compares live API responses (seeded database) with the frontend TypeScript types, using the TypeScript compiler API.
// Checks: required keys present, no unexpected keys, primitive types, enum (string literal) values, nested objects and arrays.
// Run: npx ts-node scripts/check-shapes.ts      (exit code 1 if anything differs)
import ts from 'typescript';
import { join } from 'path';
import { bearer, login, makeApp } from '../test/helpers';
import { seedDatabase } from '../prisma/seed';
import { DEPARTMENTS, EVIDENCE_KINDS, FIELDS, PHASES, PRIVACY_LEVELS, PROJECT_STATUSES, READINESS, ROLES, TASK_STATUSES, TEXT_SIZES } from '../src/common/enums';
import { ERROR_CODES } from '../src/common/errors';

const shapeFile = join(__dirname, 'shape-types.ts');
const program = ts.createProgram([shapeFile], { strict: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, skipLibCheck: true, noEmit: true, esModuleInterop: true });
const checker = program.getTypeChecker();
const sf = program.getSourceFile(shapeFile)!;

function typeNamed(name: string): ts.Type {
  for (const st of sf.statements) {
    if ((ts.isTypeAliasDeclaration(st) || ts.isInterfaceDeclaration(st)) && st.name.text === name) return checker.getTypeAtLocation(st.name);
    if (ts.isExportDeclaration(st) && st.exportClause && ts.isNamedExports(st.exportClause)) {
      const el = st.exportClause.elements.find((e) => e.name.text === name);
      if (el) return checker.getDeclaredTypeOfSymbol(checker.getAliasedSymbol(checker.getSymbolAtLocation(el.name)!));
    }
  }
  throw new Error(`type ${name} not found`);
}

const F = ts.TypeFlags;
function check(value: unknown, type: ts.Type, path: string, out: string[], extra: string[] = []) {
  const nullish = (t: ts.Type) => !!(t.flags & (F.Null | F.Undefined));
  const allows = (flag: ts.TypeFlags) => type.isUnion() ? type.types.some((t) => t.flags & flag) : !!(type.flags & flag);
  if (value === undefined) { if (!allows(F.Undefined)) out.push(`${path}: missing`); return; }
  if (value === null) { if (!allows(F.Null)) out.push(`${path}: is null but the type does not allow null`); return; }
  if (type.flags & (F.Any | F.Unknown)) return;
  if (type.flags & (F.Boolean | F.BooleanLiteral)) { if (typeof value !== 'boolean') out.push(`${path}: expected boolean, got ${typeof value}`); return; }
  if (type.isUnion()) {
    const members = type.types.filter((t) => !nullish(t));
    if (members.every((t) => t.isStringLiteral() || t.isNumberLiteral() || t.flags & F.BooleanLiteral)) {
      const ok = members.some((t) => (t.isStringLiteral() || t.isNumberLiteral() ? t.value === value : false) || (t.flags & F.BooleanLiteral && typeof value === 'boolean'));
      if (!ok) out.push(`${path}: value ${JSON.stringify(value)} is not one of ${members.map((t) => (t.isStringLiteral() || t.isNumberLiteral() ? JSON.stringify(t.value) : 'boolean')).join(' | ')}`);
      return;
    }
    const tries = members.map((m) => { const o: string[] = []; check(value, m, path, o, extra); return o; });
    if (!tries.some((o) => o.length === 0)) out.push(...(tries[0] ?? [`${path}: no matching union member`]));
    return;
  }
  if (type.isStringLiteral()) { if (value !== type.value) out.push(`${path}: expected ${JSON.stringify(type.value)}, got ${JSON.stringify(value)}`); return; }
  if (type.flags & F.StringLike) { if (typeof value !== 'string') out.push(`${path}: expected string, got ${typeof value}`); return; }
  if (type.flags & F.NumberLike) { if (typeof value !== 'number') out.push(`${path}: expected number, got ${typeof value}`); return; }
  if (checker.isArrayType(type)) {
    if (!Array.isArray(value)) { out.push(`${path}: expected array`); return; }
    const el = checker.getTypeArguments(type as ts.TypeReference)[0];
    value.forEach((v, i) => check(v, el, `${path}[${i}]`, out));
    return;
  }
  if (type.flags & F.Object || type.isIntersection()) {
    if (checker.getIndexInfosOfType(type).length) return; // Record<...>: not checked
    if (typeof value !== 'object' || Array.isArray(value)) { out.push(`${path}: expected object`); return; }
    const props = checker.getPropertiesOfType(type);
    const names = new Set(props.map((p) => p.name));
    for (const p of props) check((value as Record<string, unknown>)[p.name], checker.getTypeOfSymbolAtLocation(p, sf), `${path}.${p.name}`, out);
    for (const k of Object.keys(value as object)) if (!names.has(k) && !extra.includes(k)) out.push(`${path}.${k}: not in the frontend type`);
  }
}

function literals(name: string): string[] {
  const t = typeNamed(name);
  return (t.isUnion() ? t.types : [t]).filter((x) => x.isStringLiteral()).map((x) => (x as ts.StringLiteralType).value);
}
function checkEnums(problems: string[]) {
  const pairs: Array<[string, readonly string[], string[]?]> = [
    ['ProjectStatus', PROJECT_STATUSES], ['PrivacyLevel', PRIVACY_LEVELS], ['Readiness', READINESS], ['Field', FIELDS], ['TaskStatus', TASK_STATUSES],
    ['Phase', PHASES], ['Department', DEPARTMENTS], ['Role', ROLES], ['EvidenceKind', EVIDENCE_KINDS], ['TextSize', TEXT_SIZES],
    ['ErrorCode', ERROR_CODES, ['NETWORK']], // NETWORK is client-side only; the backend never sends it
  ];
  for (const [name, mine, clientOnly = []] of pairs) {
    const fe = literals(name).filter((v) => !clientOnly.includes(v));
    const missing = fe.filter((v) => !mine.includes(v)), extra = mine.filter((v) => !fe.includes(v));
    if (missing.length || extra.length) problems.push(`enum ${name}: backend is missing [${missing}] and has extra [${extra}]`);
  }
  console.log(`${pairs.length} enums compared with the frontend.`);
}

(async () => {
  const c = await makeApp();
  await seedDatabase(c.prisma);
  const problems: string[] = [];
  let checks = 0;
  checkEnums(problems);
  const email = async (id: string) => (await c.prisma.user.findUniqueOrThrow({ where: { id } })).email;
  const tok: Record<string, string> = {};
  for (const id of ['u-nour', 'u-yara', 'u-dalia', 'u-admin', 'u-nile', 'u-delta', 'u-cairo', 'u-g1-1', 'u-g2-1', 'u-t1-1']) tok[id] = await login(c, await email(id));
  const get = async (who: string | null, path: string) => {
    const r = who ? await c.http().get(`/api${path}`).set(bearer(tok[who])) : await c.http().get(`/api${path}`);
    if (r.status >= 400) { problems.push(`GET ${path} as ${who}: HTTP ${r.status} ${JSON.stringify(r.body)}`); return null; }
    return r.text === 'null' ? null : r.body;
  };
  const verify = (label: string, value: unknown, typeName: string, extra: string[] = []) => {
    checks++;
    const out: string[] = [];
    check(value, typeNamed(typeName), typeName, out, extra);
    for (const o of out) problems.push(`${label}: ${o}`);
  };

  // auth
  await c.http().post('/api/auth/otp/request').send({ email: await email('u-nour') });
  const v = await c.http().post('/api/auth/otp/verify').send({ email: await email('u-nour'), code: '123456' });
  verify('POST /auth/otp/verify', v.body, 'SessionWithToken');
  verify('GET /auth/me (student)', await get('u-nour', '/auth/me'), 'SessionUser');
  verify('GET /auth/me (company)', await get('u-nile', '/auth/me'), 'SessionUser');

  // catalogue + every visible project, as visitor and as a student
  const pageV = await get(null, '/projects?pageSize=50');
  verify('GET /projects (visitor)', pageV, 'PageOfPublicProject');
  verify('GET /projects (student)', await get('u-nour', '/projects?pageSize=50'), 'PageOfPublicProject');
  for (const p of pageV.items) verify(`GET /projects/${p.id}`, await get(null, `/projects/${p.id}`), 'PublicProject');

  // student with a team
  const ws = await get('u-nour', '/me/workspace');
  verify('GET /me/workspace (active)', ws, 'Workspace');
  verify('GET /me/workspace (no team)', await get('u-yara', '/me/workspace'), 'Workspace');
  const teamId = ws.team.id, projectId = ws.project.id;
  verify('GET /teams/:id', await get('u-nour', `/teams/${teamId}`), 'TeamDetail');
  verify('GET /projects/:id/record', await get('u-nour', `/projects/${projectId}/record`), 'Project');
  verify('GET /teams/:id/tasks', await get('u-nour', `/teams/${teamId}/tasks`), 'TaskArray');
  verify('GET /teams/:id/weekly-reports', await get('u-nour', `/teams/${teamId}/weekly-reports`), 'ReportArray');
  verify('GET /teams/:id/participation', await get('u-nour', `/teams/${teamId}/participation`), 'ParticipationArray');
  verify('GET /teams/:id/chat', await get('u-nour', `/teams/${teamId}/chat`), 'ChatArray');
  verify('GET /teams/:id/questions', await get('u-nour', `/teams/${teamId}/questions`), 'QuestionArray');
  verify('GET /notifications', await get('u-nour', '/notifications'), 'NotificationArray');
  verify('GET /me/profile (student)', await get('u-nour', '/me/profile'), 'Profile');
  verify('GET /me/profile (company)', await get('u-nile', '/me/profile'), 'Profile');
  verify('GET /me/profile (doctor)', await get('u-dalia', '/me/profile'), 'Profile');
  verify('GET /me/preferences', await get('u-nour', '/me/preferences'), 'Preferences');
  verify('GET /supervisors', await get('u-nour', '/supervisors'), 'SupervisorArray');
  verify('GET /challenges', await get(null, '/challenges'), 'ChallengeViewArray');
  const ch = await get(null, '/challenges');
  if (ch.length) verify('GET /challenges/:id', await get(null, `/challenges/${ch[0].id}`), 'ChallengeView');

  // draft + defense for every project the doctor supervises, and as admin
  for (const p of await c.prisma.project.findMany({ include: { team: true } })) {
    verify(`GET /projects/${p.id}/record (admin)`, await get('u-admin', `/projects/${p.id}/record`), 'Project');
    verify(`GET /teams/${p.team!.id} (admin)`, await get('u-admin', `/teams/${p.team!.id}`), 'TeamDetail');
    const d = await get('u-admin', `/projects/${p.id}/defense`);
    if (d !== null) verify(`GET /projects/${p.id}/defense`, d, 'DefenseResult');
  }
  const dr = await get('u-nour', `/projects/${projectId}/wizard-draft`);
  if (dr !== null) verify('GET wizard-draft', dr, 'WizardDraft');


  // ---- doctor module ----
  const reqs = await get('u-dalia', '/doctor/supervision-requests');
  verify('GET /doctor/supervision-requests', reqs, 'SupervisionRequestRowArray');
  verify('GET /doctor/teams (doctor)', await get('u-dalia', '/doctor/teams'), 'TeamSummaryArray');
  verify('GET /doctor/teams (admin)', await get('u-admin', '/doctor/teams'), 'TeamSummaryArray');
  verify('GET /teams/:id/summary', await get('u-nour', `/teams/${teamId}/summary`), 'TeamSummary');
  verify('GET /meetings (doctor)', await get('u-dalia', '/meetings'), 'MeetingRowArray');
  verify('GET /meetings (student)', await get('u-nour', '/meetings'), 'MeetingRowArray');
  verify('GET /meetings (admin)', await get('u-admin', '/meetings'), 'MeetingRowArray');
  verify('GET /reviews (doctor)', await get('u-dalia', '/reviews'), 'ReviewItemArray');
  verify('GET /reviews (admin)', await get('u-admin', '/reviews'), 'ReviewItemArray');
  verify('GET /defense-results (doctor)', await get('u-dalia', '/defense-results'), 'DefenseRowArray');
  verify('GET /defense-results (student)', await get('u-nour', '/defense-results'), 'DefenseRowArray');
  verify('GET /doctor/weekly-reports', await get('u-dalia', '/doctor/weekly-reports'), 'DoctorReportArray');
  const dteams = await get('u-dalia', '/doctor/teams');
  const mt = await c.http().put(`/api/teams/${dteams[0].teamId}/meeting`).set(bearer(tok['u-dalia'])).send({ day: 2, time: '11:00', location: 'Lab 3', repeatWeekly: true, reminder: 'scheduled' });
  verify('PUT /teams/:id/meeting', mt.body, 'Meeting');
  const pend = reqs.find((r: { status: string }) => r.status === 'pending');
  if (pend) {
    const dec = await c.http().post(`/api/supervision-requests/${pend.id}/decision`).set(bearer(tok['u-dalia'])).send({ accept: true });
    verify('POST /supervision-requests/:id/decision', dec.body, 'SupervisionRequest');
  }

  // ---- company module ----
  const send = (who: string, method: 'post' | 'put', path: string, body: object = {}) => c.http()[method](`/api${path}`).set(bearer(tok[who])).send(body);
  verify('GET /contact-requests (company)', await get('u-nile', '/contact-requests'), 'ContactRequestViewArray');
  verify('GET /contact-requests (student)', await get('u-g2-1', '/contact-requests'), 'ContactRequestViewArray');
  verify('GET /contact-requests (admin)', await get('u-admin', '/contact-requests'), 'ContactRequestViewArray');
  verify('GET /company/saved-projects', await get('u-nile', '/company/saved-projects'), 'IdArray');
  verify('GET /company/verification (verified)', await get('u-nile', '/company/verification'), 'VerificationResult');
  verify('GET /company/verification (unverified)', await get('u-cairo', '/company/verification'), 'VerificationResult');
  verify('GET /company/challenges (company)', await get('u-nile', '/company/challenges'), 'ChallengeViewArray');
  verify('GET /company/challenges (admin)', await get('u-admin', '/company/challenges'), 'ChallengeViewArray');
  verify('GET /challenges/:id/proposals', await get('u-nile', '/challenges/ch-1/proposals'), 'ProposalArray');
  verify('GET /student/proposals', await get('u-t1-1', '/student/proposals'), 'ProposalRowArray');
  verify('PUT /company/saved-projects/:id', (await send('u-nile', 'put', '/company/saved-projects/p-3')).body, 'SavedToggle');
  verify('PUT /company/verification', (await send('u-cairo', 'put', '/company/verification', { name: 'Cairo Logistics', workEmail: 'it@cairologistics.example', registrationNumber: 'CR-1', website: 'https://cairologistics.example', jobFairs: ['FCI Job Fair 2025'] })).body, 'Company');
  verify('POST /challenges', (await send('u-nile', 'post', '/challenges', { title: 'Shape check challenge', description: 'A description that is long enough.', deadline: '2030-01-01T00:00:00.000Z' })).body, 'ChallengeView');
  verify('POST /contact-requests', (await send('u-delta', 'post', '/contact-requests', { projectId: 'p-1', message: 'Hello from Delta' })).body, 'ContactRequestView');
  verify('POST /contact-requests/:id/student-response', (await send('u-g1-1', 'post', '/contact-requests/cr-s204/student-response', { accept: true })).body, 'ContactRequestView');
  verify('POST /contact-requests/:id/decision', (await send('u-admin', 'post', '/contact-requests/cr-s205/decision', { approve: true })).body, 'ContactRequestView');
  verify('POST /challenges/:id/proposals', (await send('u-nour', 'post', '/challenges/ch-1/proposals', { text: 'We can do this.' })).body, 'Proposal');

  // ---- events module ----
  for (const [who, label] of [['u-admin', 'admin'], ['u-nile', 'company'], ['u-nour', 'student'], ['u-dalia', 'doctor']] as const) {
    verify(`GET /events (${label})`, await get(who, '/events'), 'AppEventArray');
    verify(`GET /events/ev-2 (${label})`, await get(who, '/events/ev-2'), 'AppEvent');
  }
  const evAdmin = await get('u-admin', '/events/ev-1');
  verify('GET /events/ev-1 (admin, defense)', evAdmin, 'AppEvent');
  verify('GET /qr/:token', await get('u-nile', '/qr/qr-fair-care'), 'QrPreview');
  verify('GET /qr/:token (defense session)', await get('u-nile', '/qr/qr-exam-hall'), 'QrPreview');
  verify('POST /events', (await send('u-admin', 'post', '/events', { type: 'job_fair', title: 'Shape check fair', date: '2031-05-01T09:00:00.000Z', location: 'Hall A', openToCompanies: true, slotTimes: ['10:00', '11:00'] })).body, 'AppEvent');
  verify('PATCH /events/:id', (await c.http().patch('/api/events/ev-2').set(bearer(tok['u-admin'])).send({ title: 'Spring Career Fair 2027 (updated)' })).body, 'AppEvent');
  verify('POST /events/:id/projects', (await send('u-admin', 'post', '/events/ev-2/projects', { projectId: 'p-3' })).body, 'AppEvent');
  verify('PUT .../attendance', (await send('u-dalia', 'put', '/events/ev-2/projects/p-1/attendance', { attended: true })).body, 'AppEvent');
  verify('POST .../slots/:id/reservation', (await send('u-delta', 'post', '/events/ev-2/slots/sl-2/reservation')).body, 'AppEvent');
  verify('DELETE .../slots/:id/reservation', (await c.http().delete('/api/events/ev-2/slots/sl-2/reservation').set(bearer(tok['u-delta']))).body, 'AppEvent');

  // ---- admin module ----
  verify('GET /admin/users', await get('u-admin', '/admin/users'), 'UserRowArray');
  verify('GET /admin/users?role&q', await get('u-admin', '/admin/users?role=student&q=nour'), 'UserRowArray');
  verify('GET /admin/companies', await get('u-admin', '/admin/companies'), 'CompanyRowArray');
  verify('GET /admin/companies?status', await get('u-admin', '/admin/companies?status=verified'), 'CompanyRowArray');
  verify('GET /admin/projects', await get('u-admin', '/admin/projects'), 'AdminProjectRowArray');
  verify('GET /admin/audit', await get('u-admin', '/admin/audit'), 'AuditEntryArray');
  verify('GET /stats (admin)', await get('u-admin', '/stats'), 'StatsSummary');
  verify('GET /stats (doctor)', await get('u-dalia', '/stats'), 'StatsSummary');
  verify('PATCH /admin/users/:id/status', (await c.http().patch('/api/admin/users/u-g1-1/status').set(bearer(tok['u-admin'])).send({ status: 'suspended' })).body, 'UserRow');
  verify('POST /admin/doctors', (await send('u-admin', 'post', '/admin/doctors', { name: 'Dr. Shape Check', email: 'shape.check@fci.kfs.edu.eg', department: 'Computer Science' })).body, 'UserRow');
  verify('POST /admin/companies/:id/decision', (await send('u-admin', 'post', '/admin/companies/c-cairo/decision', { verify: true })).body, 'CompanyRow');
  verify('POST /challenges/:id/review', (await send('u-admin', 'post', '/challenges/ch-2/review', { approve: true })).body, 'ChallengeView');
  verify('POST /admin/projects/:id/withdraw', (await send('u-admin', 'post', '/admin/projects/p-t06/withdraw')).body, 'Project');

  // mutations return the same shapes
  const created = await c.http().post('/api/projects').set(bearer(tok['u-yara'])).send({ name: 'Shape Check Project', field: 'Web', supervisorId: 'u-dalia' });
  verify('POST /projects', created.body, 'CreateProjectResult');
  const tk = await c.http().post(`/api/teams/${created.body.team?.id}/tasks`).set(bearer(tok['u-yara'])).send({ phase: 'Proposal', title: 'Write the proposal', dueDate: '2030-01-01' });
  verify('POST /teams/:id/tasks', tk.body, 'Task');
  const rp = await c.http().post(`/api/teams/${created.body.team?.id}/weekly-reports`).set(bearer(tok['u-yara'])).send({ completed: ['Setup'], next: 'Plan', blockers: '' });
  verify('POST /teams/:id/weekly-reports', rp.body, 'WeeklyReport');
  const q = await c.http().post(`/api/teams/${created.body.team?.id}/questions`).set(bearer(tok['u-yara'])).send({ title: 'T', body: 'B' });
  verify('POST /teams/:id/questions', q.body, 'Question');
  const m = await c.http().post(`/api/teams/${created.body.team?.id}/chat`).set(bearer(tok['u-yara'])).send({ body: 'hello' });
  verify('POST /teams/:id/chat', m.body, 'ChatMessage');

  // invariants on the seeded story
  const studentEmails = (await c.prisma.user.findMany({ where: { role: 'student' }, select: { email: true } })).map((u) => u.email);
  let leaked = 0, scanned = 0;
  for (const who of [null, 'u-nile'] as const) {
    const list = await get(who, '/projects?pageSize=50');
    const bodies = [list, ...(await Promise.all(list.items.map((p: { id: string }) => get(who, `/projects/${p.id}`))))];
    for (const b of bodies) { scanned++; const txt = JSON.stringify(b); leaked += studentEmails.filter((e) => txt.includes(e)).length; }
  }
  for (const path of ['/events', '/events/ev-1', '/events/ev-2', '/qr/qr-fair-care', '/qr/qr-exam-hall', '/contact-requests', '/company/saved-projects', '/company/verification', '/company/challenges', '/challenges/ch-1/proposals', '/challenges']) {
    const b = JSON.stringify(await get('u-nile', path)); scanned++; leaked += studentEmails.filter((e) => b.includes(e)).length;
  }
  if (leaked) problems.push(`PRIVACY: ${leaked} student e-mail(s) found in visitor/company responses`);
  console.log(`privacy scan: ${scanned} visitor/company responses, ${studentEmails.length} student e-mails, ${leaked} leaked.`);
  for (const t of await c.prisma.team.findMany({ select: { id: true } })) {
    const rows = await get('u-admin', `/teams/${t.id}/participation`);
    const sum = rows.reduce((a: number, r: { percent: number }) => a + r.percent, 0);
    if (rows.length && sum !== 100) problems.push(`participation for team ${t.id} sums to ${sum}`);
  }
  console.log(`${checks} response shapes checked against the frontend types.`);
  if (problems.length) { console.log(`\n${problems.length} problem(s):`); [...new Set(problems)].forEach((p) => console.log(' -', p)); }
  else console.log('No differences.');
  await c.close();
  process.exit(problems.length ? 1 : 0);
})();
