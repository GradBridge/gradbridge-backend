import { ACADEMIC_YEAR } from './constants';
import type {
  AppEvent,
  Challenge,
  ChatMessage,
  Company,
  ContactRequest,
  Department,
  EvidenceLink,
  Field,
  ID,
  Meeting,
  Membership,
  Notification,
  Project,
  Proposal,
  Question,
  Task,
  Team,
  User,
  WeeklyReport,
  Phase,
  PrivacyLevel,
  ProjectStatus,
  Readiness,
  ResultMetric,
  SupervisionRequest,
  AuditEntry,
  DefenseResult,
} from './types';
import { daysFrom, registerSeeder, type Db } from './db';

const FIRST = [
  'Ahmed',
  'Mona',
  'Karim',
  'Salma',
  'Hana',
  'Tarek',
  'Layla',
  'Ziad',
  'Rana',
  'Adam',
  'Dina',
  'Hassan',
  'Farah',
  'Mostafa',
  'Nada',
  'Ibrahim',
  'Aya',
  'Sherif',
  'Malak',
  'Yassin',
  'Reem',
  'Khaled',
  'Jana',
  'Amr',
  'Heba',
  'Seif',
  'Lina',
  'Walid',
  'Noha',
  'Bassem',
  'Habiba',
  'Omar',
  'Sara',
  'Ali',
  'Mai',
  'Hady',
  'Dalia',
  'Fady',
  'Nermeen',
  'Hazem',
  'Eman',
  'Magdy',
  'Rawan',
  'Sameh',
  'Lobna',
  'Hamza',
  'Ola',
  'Tamer',
  'Marwa',
  'Nabil',
];
const LAST = [
  'Fouad',
  'Samir',
  'Gamal',
  'Nabil',
  'Ragab',
  'Zaki',
  'Anwar',
  'Helmy',
  'Shafik',
  'Mansour',
  'Said',
  'Emad',
  'Darwish',
  'Kamel',
  'Lotfy',
  'Sabry',
  'Hegazy',
  'Morsi',
  'Tawfik',
  'Fahmy',
  'Badawi',
  'Saleh',
  'Radwan',
  'Ezzat',
  'Amin',
];
let nameI = 0;
const nextName = () => `${FIRST[nameI % FIRST.length]} ${LAST[(nameI++ * 7 + 3) % LAST.length]}`;

const DEPTS: Department[] = [
  'Information Systems',
  'Information Technology',
  'Computer Science',
  'Artificial Intelligence',
];

interface PubSeed {
  id: string;
  name: string;
  field: Field;
  readiness: Readiness;
  privacy: PrivacyLevel;
  dept: Department;
  doctor: string;
  problem: string;
  solution: string;
  results: ResultMetric[];
  tech: string[];
  desc: string;
}

const PUBLISHED: PubSeed[] = [
  {
    id: 'p-1',
    name: 'CareConnect AI',
    field: 'AI',
    readiness: 'ready_to_try',
    privacy: 'public',
    dept: 'Artificial Intelligence',
    doctor: 'u-dalia',
    desc: 'A bilingual clinic assistant that routes patients and books the earliest appointment.',
    problem:
      'Patients wait hours at crowded clinics because there is no simple way to find the right department and the first free slot.',
    solution:
      'A bilingual assistant asks three questions, recommends the clinic and books the earliest appointment, with reminders by SMS.',
    results: [
      { label: 'Average wait time', value: '−38%' },
      { label: 'Correct department routing', value: '92%' },
      { label: 'Pilot patients', value: '240' },
    ],
    tech: ['Python', 'FastAPI', 'React', 'PostgreSQL', 'Twilio'],
  },
  {
    id: 'p-2',
    name: 'Smart Irrigation Monitor',
    field: 'IoT',
    readiness: 'prototype',
    privacy: 'public',
    dept: 'Information Technology',
    doctor: 'u-karim',
    desc: 'Soil sensors and a phone dashboard that tell small farms when to water.',
    problem:
      'Small farms waste water because irrigation is scheduled by habit rather than by what the soil needs.',
    solution:
      'Cuts water use on small farms with soil sensors. A low-cost node reports moisture every 15 minutes and the app says when and how long to irrigate.',
    results: [
      { label: 'Water saved in field test', value: '27%' },
      { label: 'Sensor cost per node', value: 'EGP 380' },
    ],
    tech: ['ESP32', 'MQTT', 'Node.js', 'React Native'],
  },
  {
    id: 'p-3',
    name: 'SupplySignal',
    field: 'Data',
    readiness: 'prototype',
    privacy: 'public',
    dept: 'Information Systems',
    doctor: 'u-salma',
    desc: 'Early warnings for stock-outs in small pharmacies.',
    problem:
      'Small pharmacies run out of fast-moving items because reorder decisions are made by memory.',
    solution:
      'A forecasting dashboard reads daily sales, predicts seven-day demand and highlights the items to reorder today.',
    results: [
      { label: 'Forecast error (MAPE)', value: '14%' },
      { label: 'Stock-outs avoided in pilot', value: '31' },
      { label: 'Pilot pharmacies', value: '3' },
    ],
    tech: ['Python', 'Pandas', 'Prophet', 'Power BI'],
  },
  {
    id: 'p-4',
    name: 'CarbonLens for SMEs',
    field: 'Data',
    readiness: 'ready_to_try',
    privacy: 'public',
    dept: 'Information Systems',
    doctor: 'u-dalia',
    desc: 'A simple carbon footprint report for small businesses, built from the bills they already have.',
    problem:
      'Small businesses must report their emissions to larger buyers but have no easy way to estimate them.',
    solution:
      'Upload electricity, fuel and travel bills; the tool maps them to emission factors and produces a one-page report.',
    results: [
      { label: 'Report time', value: '10 min' },
      { label: 'Businesses tested', value: '12' },
    ],
    tech: ['TypeScript', 'Next.js', 'PostgreSQL', 'Chart.js'],
  },
  {
    id: 'p-5',
    name: 'CampusGuide AR',
    field: 'Web',
    readiness: 'prototype',
    privacy: 'public',
    dept: 'Computer Science',
    doctor: 'u-karim',
    desc: 'Augmented-reality walking directions for new students.',
    problem: 'New students get lost between lecture halls in the first weeks and miss classes.',
    solution:
      'A web app that shows arrows through the phone camera and lists the next class, room and walking time.',
    results: [
      { label: 'Users who found a room first try', value: '86%' },
      { label: 'Rooms mapped', value: '64' },
    ],
    tech: ['WebXR', 'Three.js', 'React', 'Firebase'],
  },
  {
    id: 'p-6',
    name: 'PulseFit IoT',
    field: 'IoT',
    readiness: 'idea',
    privacy: 'companies_after_approval',
    dept: 'Information Technology',
    doctor: 'u-salma',
    desc: 'A low-cost wristband that tracks heart rate zones for school sports.',
    problem: 'School coaches cannot see whether students train in a safe heart-rate zone.',
    solution:
      'A wristband streams heart rate to a coach tablet and warns when a student leaves the safe zone.',
    results: [
      { label: 'Prototype battery life', value: '9 h' },
      { label: 'Heart-rate accuracy vs reference', value: '±4 bpm' },
    ],
    tech: ['nRF52', 'BLE', 'Flutter'],
  },
  {
    id: 'p-7',
    name: 'StudyBuddy Planner',
    field: 'Web',
    readiness: 'prototype',
    privacy: 'college_only',
    dept: 'Computer Science',
    doctor: 'u-dalia',
    desc: 'A weekly study planner that adapts to exam dates.',
    problem: 'Students plan revision too late and under-prepare for the hardest exams.',
    solution:
      'Enter exam dates and topics; the planner spreads revision and re-plans when a session is missed.',
    results: [{ label: 'Students who kept their plan', value: '71%' }],
    tech: ['React', 'NestJS', 'MongoDB'],
  },
  {
    id: 'p-8',
    name: 'Hospital Bed Tracker',
    field: 'Data',
    readiness: 'idea',
    privacy: 'private',
    dept: 'Information Systems',
    doctor: 'u-karim',
    desc: 'Live bed availability across wards.',
    problem: 'Nurses call each ward to find a free bed.',
    solution: 'A shared board shows free beds per ward in real time.',
    results: [{ label: 'Calls avoided per shift', value: '12' }],
    tech: ['Vue', 'Express', 'Redis'],
  },
];

const EVIDENCE = (pid: string): EvidenceLink[] => [
  {
    id: `${pid}-e1`,
    kind: 'github',
    label: 'Source code (GitHub)',
    url: 'https://github.com/example/gradshark-demo',
    allowed: true,
  },
  {
    id: `${pid}-e2`,
    kind: 'report',
    label: 'Final report (PDF)',
    url: 'https://example.com/report.pdf',
    allowed: true,
  },
  {
    id: `${pid}-e3`,
    kind: 'slides',
    label: 'Defense slides',
    url: 'https://example.com/slides.pdf',
    allowed: false,
  },
];

export function buildSeed(): Db {
  nameI = 0;
  const now = new Date();
  const iso = (n: number) => daysFrom(n, now);
  const users: User[] = [];
  const students: Db['students'] = [];
  const doctors: Db['doctors'] = [];
  const companyUsers: Db['companyUsers'] = [];
  const memberships: Membership[] = [];
  const teams: Team[] = [];
  const projects: Project[] = [];
  const tasks: Task[] = [];
  let n = 0;
  const id = (p: string) => `${p}-s${++n}`;

  const addUser = (u: Omit<User, 'createdAt' | 'status'> & { status?: User['status'] }) =>
    users.push({ status: 'active', createdAt: iso(-200), ...u });
  const addStudent = (uid: ID, name: string, email: string, dept: Department) => {
    addUser({ id: uid, name, email, role: 'student' });
    students.push({ id: uid, department: dept });
  };

  // ---- staff ----
  const doctorSeed: Array<[ID, string, string, Department]> = [
    ['u-dalia', 'Dr. Dalia Ibrahim', 'doctor@fci.kfs.edu.eg', 'Artificial Intelligence'],
    ['u-karim', 'Dr. Karim Mostafa', 'karim.mostafa@fci.kfs.edu.eg', 'Information Technology'],
    ['u-salma', 'Dr. Salma Youssef', 'salma.youssef@fci.kfs.edu.eg', 'Information Systems'],
  ];
  doctorSeed.forEach(([i, nm, em, d]) => {
    addUser({ id: i, name: nm, email: em, role: 'doctor' });
    doctors.push({ id: i, department: d });
  });
  addUser({
    id: 'u-hany',
    name: 'Dr. Hany Fathy',
    email: 'hany.fathy@fci.kfs.edu.eg',
    role: 'doctor',
    status: 'invited',
  });
  doctors.push({ id: 'u-hany', department: 'Computer Science' });
  addUser({ id: 'u-admin', name: 'Mervat Saad', email: 'admin@fci.kfs.edu.eg', role: 'admin' });

  // ---- companies ----
  const companies: Company[] = [
    {
      id: 'c-nile',
      name: 'Nile Health Labs',
      domain: 'nilehealth.example',
      workEmail: 'company@nilehealth.example',
      registrationNumber: 'CR-204518',
      website: 'https://nilehealth.example',
      status: 'verified',
      jobFairs: ['Spring Career Fair 2026'],
      about: 'Digital health tools for clinics and hospitals.',
      verifiedAt: iso(-120),
    },
    {
      id: 'c-delta',
      name: 'Delta AgriTech',
      domain: 'deltaagri.example',
      workEmail: 'hr@deltaagri.example',
      registrationNumber: 'CR-377201',
      website: 'https://deltaagri.example',
      status: 'verified',
      jobFairs: [],
      about: 'Sensors and software for Delta farms.',
      verifiedAt: iso(-90),
    },
    {
      id: 'c-cairo',
      name: 'Cairo Logistics Co.',
      domain: 'cairologistics.example',
      workEmail: 'it@cairologistics.example',
      registrationNumber: 'CR-118845',
      website: 'https://cairologistics.example',
      status: 'unverified',
      jobFairs: ['Spring Career Fair 2026'],
      about: 'Last-mile delivery and fleet software.',
    },
    {
      id: 'c-newco',
      name: 'NewCo Analytics',
      domain: 'example.com',
      workEmail: 'newco@example.com',
      registrationNumber: 'CR-902114',
      website: 'https://newco.example',
      status: 'unverified',
      jobFairs: [],
      about: 'A new analytics start-up.',
    },
    {
      id: 'c-giza',
      name: 'Giza Retail Systems',
      domain: 'gizaretail.example',
      workEmail: 'ops@gizaretail.example',
      registrationNumber: 'CR-555010',
      website: 'https://gizaretail.example',
      status: 'rejected',
      jobFairs: [],
      about: 'Point-of-sale software.',
    },
  ];
  const cu: Array<[ID, string, string, ID]> = [
    ['u-nile', 'Rania Soliman', 'company@nilehealth.example', 'c-nile'],
    ['u-delta', 'Tamer Wahba', 'hr@deltaagri.example', 'c-delta'],
    ['u-cairo', 'Mina Adly', 'it@cairologistics.example', 'c-cairo'],
    ['u-newco', 'Laila Hosny', 'newco@example.com', 'c-newco'],
    ['u-giza', 'Sami Reda', 'ops@gizaretail.example', 'c-giza'],
  ];
  cu.forEach(([i, nm, em, c]) => {
    addUser({ id: i, name: nm, email: em, role: 'company' });
    companyUsers.push({ id: i, companyId: c });
  });

  // ---- graduated teams & published projects ----
  PUBLISHED.forEach((p, i) => {
    const teamId = `team-g${i + 1}`;
    const ids: ID[] = [];
    for (let k = 0; k < 3 + (i % 2); k++) {
      const uid = `u-g${i + 1}-${k + 1}`;
      const nm = nextName();
      addStudent(uid, nm, `${nm.toLowerCase().replace(/ /g, '.')}${i}${k}@fci.kfs.edu.eg`, p.dept);
      ids.push(uid);
      memberships.push({
        id: id('m'),
        teamId,
        studentId: uid,
        state: 'active',
        isLeader: k === 0,
        joinedAt: iso(-400),
      });
    }
    teams.push({
      id: teamId,
      name: `Team G${i + 1}`,
      projectId: p.id,
      joinCode: { code: `GRAD${i + 1}`, expiresAt: iso(-200), disabled: true, maxSize: 5 },
      startDate: iso(-420),
      endDate: iso(-60),
    });
    projects.push({
      id: p.id,
      name: p.name,
      field: p.field,
      readiness: p.readiness,
      status: 'published',
      privacy: p.privacy,
      department: p.dept,
      description: p.desc,
      problem: p.problem,
      solution: p.solution,
      results: p.results,
      technologies: p.tech,
      supervisorId: p.doctor,
      teamId,
      evidence: EVIDENCE(p.id),
      academicYear: '2025/26',
      createdAt: iso(-420),
      finalSubmittedAt: iso(-90),
      defendedAt: iso(-75),
      publishedAt: iso(-30 - i * 3),
      review: {
        decision: 'approved',
        decidedAt: iso(-30 - i * 3),
        decidedById: p.doctor,
        consentGiven: true,
        consentAt: iso(-33 - i * 3),
      },
    });
  });

  // ---- active teams 01-07 ----
  interface TeamSeed {
    n: number;
    name: string;
    project: string;
    field: Field;
    doctor: ID;
    dept: Department;
    status: ProjectStatus;
    plannedDays: [number, number];
    total: number;
    done: number;
    overdue: number;
  }
  const TEAMS: TeamSeed[] = [
    {
      n: 1,
      name: 'Library Seat Finder',
      project: 'p-t01',
      field: 'IoT',
      doctor: 'u-dalia',
      dept: 'Information Technology',
      status: 'in_progress',
      plannedDays: [-50, 70],
      total: 12,
      done: 6,
      overdue: 0,
    },
    {
      n: 2,
      name: 'Clinic Queue Display',
      project: 'p-t02',
      field: 'Web',
      doctor: 'u-karim',
      dept: 'Computer Science',
      status: 'in_progress',
      plannedDays: [-70, 50],
      total: 12,
      done: 5,
      overdue: 0,
    },
    {
      n: 3,
      name: 'Crop Disease Scanner',
      project: 'p-t03',
      field: 'AI',
      doctor: 'u-salma',
      dept: 'Artificial Intelligence',
      status: 'in_progress',
      plannedDays: [-80, 40],
      total: 14,
      done: 4,
      overdue: 2,
    },
    {
      n: 4,
      name: 'CareConnect AI',
      project: 'p-t04',
      field: 'AI',
      doctor: 'u-dalia',
      dept: 'Artificial Intelligence',
      status: 'in_progress',
      plannedDays: [-70, 50],
      total: 0,
      done: 0,
      overdue: 0,
    },
    {
      n: 5,
      name: 'Exam Hall Allocator',
      project: 'p-t05',
      field: 'Data',
      doctor: 'u-dalia',
      dept: 'Information Systems',
      status: 'submitted',
      plannedDays: [-120, -5],
      total: 10,
      done: 10,
      overdue: 0,
    },
    {
      n: 6,
      name: 'Bus Route Optimiser',
      project: 'p-t06',
      field: 'Data',
      doctor: 'u-karim',
      dept: 'Computer Science',
      status: 'defended',
      plannedDays: [-130, -15],
      total: 11,
      done: 11,
      overdue: 0,
    },
    {
      n: 7,
      name: 'Greenhouse Controller',
      project: 'p-t07',
      field: 'IoT',
      doctor: 'u-salma',
      dept: 'Information Technology',
      status: 'pending_approval',
      plannedDays: [-140, -25],
      total: 10,
      done: 10,
      overdue: 0,
    },
  ];
  const PHASE_ORDER: Phase[] = [
    'Proposal',
    'SRS',
    'Design',
    'Implementation',
    'Testing',
    'Documentation',
  ];
  const supervision: SupervisionRequest[] = [];
  const defenses: DefenseResult[] = [];

  TEAMS.forEach((t) => {
    const teamId = `team-0${t.n}`;
    // members
    const memberIds: ID[] = [];
    if (t.n === 4) {
      addStudent('u-nour', 'Nour Hassan', 'student@fci.kfs.edu.eg', t.dept);
      addStudent('u-omar', 'Omar Salah', 'omar.salah@fci.kfs.edu.eg', t.dept);
      addStudent('u-mariam', 'Mariam Khaled', 'mariam.khaled@fci.kfs.edu.eg', t.dept);
      addStudent('u-youssef', 'Youssef Ali', 'youssef.ali@fci.kfs.edu.eg', t.dept);
      memberIds.push('u-nour', 'u-omar', 'u-mariam', 'u-youssef');
    } else {
      for (let k = 0; k < 4; k++) {
        const uid = `u-t${t.n}-${k + 1}`;
        const nm = nextName();
        addStudent(
          uid,
          nm,
          `${nm.toLowerCase().replace(/ /g, '.')}.t${t.n}${k}@fci.kfs.edu.eg`,
          t.dept,
        );
        memberIds.push(uid);
      }
    }
    memberIds.forEach((uid, k) =>
      memberships.push({
        id: id('m'),
        teamId,
        studentId: uid,
        state: 'active',
        isLeader: k === 0,
        joinedAt: iso(t.plannedDays[0] + 3),
      }),
    );
    teams.push({
      id: teamId,
      name: `Team 0${t.n}`,
      projectId: t.project,
      joinCode: {
        code: t.n === 4 ? 'CARE04' : `TEAM0${t.n}`,
        expiresAt: iso(t.n === 3 ? -2 : 6),
        disabled: false,
        maxSize: 5,
      },
      startDate: iso(t.plannedDays[0]),
      endDate: iso(t.plannedDays[1]),
    });
    const submitted = t.status !== 'in_progress';
    projects.push({
      id: t.project,
      name: t.name,
      field: t.field,
      readiness: 'prototype',
      status: t.status,
      privacy: 'private',
      department: t.dept,
      description: `${t.name}: a graduation project in progress.`,
      problem:
        t.n === 4
          ? 'Patients wait hours at crowded clinics because there is no simple way to find the right department and the first free slot.'
          : '',
      solution:
        t.n === 4
          ? 'A bilingual assistant asks three questions, recommends the clinic and books the earliest appointment, with reminders by SMS.'
          : '',
      results: [],
      technologies: t.n === 4 ? ['Python', 'FastAPI', 'React'] : [],
      supervisorId: t.doctor,
      teamId,
      evidence: [],
      academicYear: ACADEMIC_YEAR,
      createdAt: iso(t.plannedDays[0] + 2),
      finalSubmittedAt: submitted ? iso(-20 - t.n) : undefined,
      defendedAt:
        t.status === 'defended' || t.status === 'pending_approval' ? iso(-10 - t.n) : undefined,
      review:
        t.status === 'pending_approval'
          ? { decision: 'pending', consentGiven: true, consentAt: iso(-3) }
          : undefined,
    });
    supervision.push({
      id: id('sr'),
      projectId: t.project,
      teamId,
      doctorId: t.doctor,
      status: 'accepted',
      createdAt: iso(t.plannedDays[0] + 1),
    });
    if (t.status === 'defended' || t.status === 'pending_approval') {
      defenses.push({
        id: id('d'),
        projectId: t.project,
        date: iso(-10 - t.n),
        result: t.n === 6 ? 'passed_with_notes' : 'passed',
        notes:
          t.n === 6
            ? 'Strong results; tighten the evaluation chapter.'
            : 'Clear demo and good Q&A.',
        recordedById: t.doctor,
      });
    }
    if (t.n !== 4) {
      // generated tasks
      for (let k = 0; k < t.total; k++) {
        const phase = PHASE_ORDER[Math.min(5, Math.floor((k / t.total) * 6))];
        const isDone = k < t.done;
        const overdue = !isDone && k >= t.done && k < t.done + t.overdue;
        const due = isDone
          ? iso(t.plannedDays[0] + 10 + k * 8)
          : overdue
            ? iso(-4 - k)
            : iso(8 + k * 4);
        tasks.push({
          id: id('t'),
          teamId,
          phase,
          title: `${phase}: task ${k + 1}`,
          description: `Work item ${k + 1} for the ${phase} phase.`,
          startDate: iso(t.plannedDays[0] + k * 6),
          dueDate: due,
          status: isDone ? 'done' : k === t.done ? 'in_progress' : 'todo',
          isLate: false,
          assigneeId: memberIds[k % memberIds.length],
          completionNote: isDone ? 'Completed and reviewed with the team.' : undefined,
          completedAt: isDone ? due : undefined,
        });
      }
    }
  });

  // ---- Team 04 tasks (18; phase %: 100/100/60/20/0/40; 8 done: Nour 3, Omar 2, Youssef 2, Mariam 1; one overdue) ----
  const T4 = 'team-04';
  const t4 = (
    phase: Phase,
    title: string,
    who: ID | null,
    status: Task['status'],
    due: number,
    opts: Partial<Task> = {},
  ) => {
    const done = status === 'done';
    tasks.push({
      id: id('t'),
      teamId: T4,
      phase,
      title,
      description: `${title}. Agree the outcome with your supervisor in the weekly meeting.`,
      startDate: iso(due - 12),
      dueDate: iso(due),
      status,
      isLate: false,
      assigneeId: who,
      completionNote: done ? 'Done. Notes are in the shared folder.' : undefined,
      completedAt: done ? iso(due - 1) : undefined,
      ...opts,
    });
  };
  t4('Proposal', 'Write the project proposal', 'u-nour', 'done', -58);
  t4('SRS', 'Collect requirements from three clinics', 'u-omar', 'done', -46);
  t4('Design', 'Draw the conversation flow', 'u-nour', 'done', -30);
  t4('Design', 'Design the database schema', 'u-omar', 'done', -22, {
    isLate: true,
    completedAt: iso(-19),
  });
  t4('Design', 'Design the booking screens', 'u-mariam', 'done', -20);
  t4('Design', 'Define the SMS reminder rules', 'u-youssef', 'in_progress', -3);
  t4('Design', 'Review the design with the supervisor', 'u-omar', 'todo', 9);
  t4('Implementation', 'Build the clinic recommendation API', 'u-youssef', 'done', -8);
  t4('Implementation', 'Build the chat interface', 'u-nour', 'in_progress', 10);
  t4('Implementation', 'Connect appointment booking', 'u-omar', 'todo', 18);
  t4('Implementation', 'Add Arabic and English support', 'u-mariam', 'todo', 22);
  t4('Implementation', 'Send SMS reminders', 'u-youssef', 'todo', 26);
  t4('Testing', 'Run usability tests with 10 patients', null, 'todo', 34);
  t4('Documentation', 'Write the introduction chapter', 'u-nour', 'done', -12);
  t4('Documentation', 'Write the system design chapter', 'u-youssef', 'done', -6);
  t4('Documentation', 'Write the implementation chapter', 'u-mariam', 'in_progress', 20);
  t4('Documentation', 'Write the testing chapter', 'u-omar', 'todo', 38);
  t4('Documentation', 'Prepare the defense slides', 'u-nour', 'todo', 42);

  // ---- Team 04 chat (counts: Nour 15, Omar 10, Youssef 8, Mariam 7 = 40) ----
  const chat: ChatMessage[] = [];
  const nameOf = (uid: ID) => users.find((u) => u.id === uid)!.name;
  const LINES = [
    'Pushed the latest changes.',
    'Can we meet after the lecture?',
    'I updated the task board.',
    'Dr. Dalia asked for a demo on Sunday.',
    'The API is returning the right clinic now.',
    'Please review my pull request.',
    'I will finish this tonight.',
    'Thanks, that fixes it.',
    'Which clinics did we agree on?',
    'Uploaded the interview notes.',
    'Can someone check the Arabic labels?',
    'Design review is on Sunday at 11.',
    'I am stuck on the SMS provider.',
    'Lunch break, back in 30 minutes.',
    'Great work everyone.',
  ];
  const order: ID[] = [];
  const quota: Record<ID, number> = { 'u-nour': 15, 'u-omar': 10, 'u-youssef': 8, 'u-mariam': 7 };
  while (order.length < 40)
    for (const k of Object.keys(quota))
      if (quota[k] > 0) {
        order.push(k);
        quota[k]--;
      }
  order.forEach((uid, i) =>
    chat.push({
      id: id('c'),
      teamId: T4,
      authorId: uid,
      authorName: nameOf(uid),
      body: LINES[i % LINES.length],
      sentAt: new Date(now.getTime() - (40 - i) * 6 * 3600000).toISOString(),
    }),
  );

  // ---- Q&A (3 threads) ----
  const questions: Question[] = [
    {
      id: id('q'),
      teamId: T4,
      authorId: 'u-omar',
      authorName: 'Omar Salah',
      title: 'Can we use an open-source SMS gateway?',
      body: 'Twilio costs too much for the pilot. Is an open-source gateway acceptable?',
      status: 'answered',
      createdAt: iso(-12),
      answers: [
        {
          id: id('a'),
          authorId: 'u-dalia',
          authorName: 'Dr. Dalia Ibrahim',
          body: 'Yes, as long as you document the choice and test delivery on two networks.',
          at: iso(-11),
        },
      ],
    },
    {
      id: id('q'),
      teamId: T4,
      authorId: 'u-nour',
      authorName: 'Nour Hassan',
      title: 'How many patients do we need for usability testing?',
      body: 'Is ten enough for the report?',
      status: 'answered',
      createdAt: iso(-6),
      answers: [
        {
          id: id('a'),
          authorId: 'u-dalia',
          authorName: 'Dr. Dalia Ibrahim',
          body: 'Ten is fine if they come from at least two clinics.',
          at: iso(-5),
        },
      ],
    },
    {
      id: id('q'),
      teamId: T4,
      authorId: 'u-mariam',
      authorName: 'Mariam Khaled',
      title: 'Which chapters should I start with?',
      body: 'I am writing the implementation chapter. Should I wait for the design review?',
      status: 'open',
      createdAt: iso(-1),
      answers: [],
    },
  ];

  // ---- weekly reports (3) ----
  const reports: WeeklyReport[] = [
    {
      id: id('w'),
      teamId: T4,
      authorId: 'u-nour',
      weekOf: iso(-21),
      completed: ['Booking screens drafted', 'Database schema agreed'],
      next: 'Start the recommendation API',
      blockers: 'None',
      sentAt: iso(-20),
      readByDoctor: true,
    },
    {
      id: id('w'),
      teamId: T4,
      authorId: 'u-nour',
      weekOf: iso(-14),
      completed: ['Recommendation API first version', 'Introduction chapter'],
      next: 'SMS reminder rules',
      blockers: 'Waiting for clinic data',
      sentAt: iso(-13),
      readByDoctor: true,
    },
    {
      id: id('w'),
      teamId: T4,
      authorId: 'u-nour',
      weekOf: iso(-7),
      completed: ['System design chapter', 'API connected to the chat prototype'],
      next: 'Finish the design review tasks',
      blockers: 'SMS provider pricing',
      sentAt: iso(-6),
      readByDoctor: false,
    },
  ];

  // ---- meetings ----
  const meetings: Meeting[] = [
    {
      id: id('mt'),
      teamId: T4,
      doctorId: 'u-dalia',
      day: 0,
      time: '11:00',
      location: 'Room B-204',
      repeatWeekly: true,
      reminder: 'scheduled',
    },
    {
      id: id('mt'),
      teamId: 'team-01',
      doctorId: 'u-dalia',
      day: 2,
      time: '12:30',
      location: 'Room B-204',
      repeatWeekly: true,
      reminder: 'scheduled',
    },
    {
      id: id('mt'),
      teamId: 'team-05',
      doctorId: 'u-dalia',
      day: 3,
      time: '10:00',
      location: 'Lab 3',
      repeatWeekly: false,
      reminder: 'not_set',
    },
  ];

  // ---- contact requests ----
  const cr = (
    company: ID,
    project: ID,
    status: ContactRequest['status'],
    days: number,
    msg: string,
  ): ContactRequest => ({
    id: id('cr'),
    companyId: company,
    projectId: project,
    message: msg,
    status,
    createdAt: iso(days),
  });
  const contactRequests: ContactRequest[] = [
    cr('c-nile', 'p-1', 'pending', -2, 'We would like to discuss a pilot in two of our clinics.'),
    cr('c-nile', 'p-2', 'student_accepted', -6, 'Interested in the sensor design.'),
    cr('c-delta', 'p-2', 'approved', -14, 'We run 40 farms and would like to test the monitor.'),
    cr('c-delta', 'p-3', 'student_declined', -9, 'Forecasting for our supply chain.'),
    cr('c-nile', 'p-4', 'declined', -20, 'Reporting for our partners.'),
    cr('c-delta', 'p-5', 'pending', -1, 'Could the AR guide work for farm visits?'),
  ];
  const savedProjects = [
    { companyId: 'c-nile', projectId: 'p-1' },
    { companyId: 'c-nile', projectId: 'p-2' },
    { companyId: 'c-nile', projectId: 'p-4' },
    { companyId: 'c-delta', projectId: 'p-2' },
  ];

  // ---- challenges + proposals ----
  const challenges: Challenge[] = [
    {
      id: 'ch-1',
      companyId: 'c-nile',
      title: 'Reduce missed clinic appointments',
      description:
        'About one in five booked patients do not show up. Propose a reminder or scheduling approach we can test in two clinics.',
      deadline: iso(21),
      status: 'published',
      createdAt: iso(-10),
    },
    {
      id: 'ch-2',
      companyId: 'c-delta',
      title: 'Low-cost soil moisture alerts for smallholders',
      description: 'Design an alert that works on basic phones and costs under EGP 500 per field.',
      deadline: iso(35),
      status: 'pending_review',
      createdAt: iso(-2),
    },
    {
      id: 'ch-3',
      companyId: 'c-nile',
      title: 'Summarise patient feedback in Arabic',
      description: 'Turn free-text feedback into themes our managers can act on.',
      deadline: iso(-5),
      status: 'closed',
      createdAt: iso(-45),
    },
  ];
  const proposals: Proposal[] = [
    {
      id: id('pr'),
      challengeId: 'ch-1',
      teamId: 'team-01',
      studentId: 'u-t1-1',
      teamName: 'Team 01',
      text: 'We can adapt our seat-finder notifications into appointment reminders.',
      createdAt: iso(-4),
    },
    {
      id: id('pr'),
      challengeId: 'ch-1',
      teamId: 'team-02',
      studentId: 'u-t2-1',
      teamName: 'Team 02',
      text: 'A queue display that also confirms attendance by QR.',
      createdAt: iso(-3),
    },
    {
      id: id('pr'),
      challengeId: 'ch-3',
      teamId: 'team-03',
      studentId: 'u-t3-1',
      teamName: 'Team 03',
      text: 'Topic modelling on anonymised Arabic comments.',
      createdAt: iso(-30),
    },
  ];

  // ---- events ----
  const events: AppEvent[] = [
    {
      id: 'ev-1',
      type: 'defense',
      title: 'Capstone Defense Week · Session A',
      date: iso(4),
      location: 'Main Hall, Faculty of Computers & Information',
      openToCompanies: true,
      active: true,
      slots: [],
      projects: [
        { projectId: 'p-t05', qrToken: 'qr-exam-hall', attended: true },
        { projectId: 'p-t06', qrToken: 'qr-bus-route', attended: false },
        { projectId: 'p-t07', qrToken: 'qr-greenhouse', attended: false },
        { projectId: 'p-t04', qrToken: 'qr-careconnect', attended: false },
      ],
    },
    {
      id: 'ev-2',
      type: 'job_fair',
      title: 'Spring Career Fair 2027',
      date: iso(40),
      location: 'Faculty Atrium',
      openToCompanies: true,
      active: false,
      slots: [
        { id: 'sl-1', time: '10:00', companyId: 'c-nile' },
        { id: 'sl-2', time: '11:00', companyId: null },
        { id: 'sl-3', time: '12:00', companyId: 'c-delta' },
        { id: 'sl-4', time: '13:00', companyId: null },
        { id: 'sl-5', time: '14:00', companyId: null },
      ],
      projects: [
        { projectId: 'p-1', qrToken: 'qr-fair-care', attended: false },
        { projectId: 'p-2', qrToken: 'qr-fair-irrigation', attended: false },
      ],
    },
    {
      id: 'ev-3',
      type: 'job_fair',
      title: 'Spring Career Fair 2026',
      date: iso(-250),
      location: 'Faculty Atrium',
      openToCompanies: false,
      active: false,
      slots: [],
      projects: [{ projectId: 'p-1', qrToken: 'qr-old-care', attended: true }],
    },
  ];

  // ---- notifications ----
  const nt = (
    userId: ID,
    type: Notification['type'],
    title: string,
    body: string,
    link: string,
    read: boolean,
    days: number,
  ): Notification => ({ id: id('n'), userId, type, title, body, link, read, createdAt: iso(days) });
  const notifications: Notification[] = [
    nt(
      'u-nour',
      'report',
      'Dr. Dalia read your weekly report',
      'Week of last Sunday.',
      '/student/reports/weekly',
      false,
      -0.2,
    ),
    nt(
      'u-nour',
      'team',
      'Mariam commented on a task',
      '“Define the SMS reminder rules”',
      '/student/tasks',
      false,
      -0.6,
    ),
    nt(
      'u-nour',
      'project',
      'Task due in 3 days',
      'Review the design with the supervisor.',
      '/student/tasks',
      true,
      -1,
    ),
    nt(
      'u-nour',
      'event',
      'Defense Week · Session A is on Thursday',
      'Check the schedule.',
      '/student/dashboard',
      true,
      -3,
    ),
    nt(
      'u-nour',
      'system',
      'Welcome to GradShark',
      'Your team workspace is ready.',
      '/student/overview',
      true,
      -40,
    ),
    nt(
      'u-yara',
      'system',
      'Welcome to GradShark',
      'Create a project or join a team with a code.',
      '/student/projects/join',
      false,
      -1,
    ),
    nt(
      'u-dalia',
      'request',
      '2 supervision requests are waiting',
      'Please accept or decline.',
      '/doctor/requests',
      false,
      -0.3,
    ),
    nt(
      'u-dalia',
      'report',
      'Team 04 sent a weekly report',
      'CareConnect AI',
      '/doctor/reports',
      false,
      -0.8,
    ),
    nt(
      'u-dalia',
      'review',
      'Greenhouse Controller is waiting for review',
      'Team 07',
      '/doctor/reviews',
      true,
      -2,
    ),
    nt(
      'u-dalia',
      'project',
      'Team 03 has 2 late tasks',
      'Crop Disease Scanner',
      '/doctor/projects',
      true,
      -4,
    ),
    nt(
      'u-nile',
      'request',
      'The team accepted your interest request',
      'Smart Irrigation Monitor. The college will contact the team for you.',
      '/company/requests',
      false,
      -1,
    ),
    nt(
      'u-nile',
      'review',
      'Your challenge is published',
      'Reduce missed clinic appointments',
      '/company/challenges',
      true,
      -9,
    ),
    nt(
      'u-nile',
      'event',
      'Spring Career Fair 2027: choose a time slot',
      'Slots are open.',
      '/company/job-fairs',
      true,
      -5,
    ),
    nt(
      'u-newco',
      'system',
      'Verification is pending',
      'We will email you when the college has checked your details.',
      '/company/verification',
      false,
      -1,
    ),
    nt(
      'u-admin',
      'request',
      '3 company requests need review',
      'Verification and contact requests.',
      '/admin/companies',
      false,
      -0.2,
    ),
    nt(
      'u-admin',
      'review',
      'A challenge is waiting for review',
      'Low-cost soil moisture alerts for smallholders',
      '/admin/requests',
      false,
      -2,
    ),
    nt(
      'u-admin',
      'system',
      'Weekly report is ready',
      'Projects by department and technology.',
      '/admin/reports',
      true,
      -6,
    ),
  ];

  // ---- audit ----
  const audit: AuditEntry[] = [
    {
      id: id('au'),
      actorId: 'u-admin',
      actorName: 'Mervat Saad',
      action: 'Verified company',
      target: 'Nile Health Labs',
      at: iso(-120),
    },
    {
      id: id('au'),
      actorId: 'u-admin',
      actorName: 'Mervat Saad',
      action: 'Verified company',
      target: 'Delta AgriTech',
      at: iso(-90),
    },
    {
      id: id('au'),
      actorId: 'u-admin',
      actorName: 'Mervat Saad',
      action: 'Rejected company',
      target: 'Giza Retail Systems',
      at: iso(-60),
    },
    {
      id: id('au'),
      actorId: 'u-admin',
      actorName: 'Mervat Saad',
      action: 'Invited doctor',
      target: 'Dr. Hany Fathy',
      at: iso(-8),
    },
    {
      id: id('au'),
      actorId: 'u-dalia',
      actorName: 'Dr. Dalia Ibrahim',
      action: 'Approved project',
      target: 'CareConnect AI',
      at: iso(-30),
    },
    {
      id: id('au'),
      actorId: 'u-karim',
      actorName: 'Dr. Karim Mostafa',
      action: 'Recorded defense',
      target: 'Bus Route Optimiser',
      at: iso(-16),
    },
    {
      id: id('au'),
      actorId: 'u-admin',
      actorName: 'Mervat Saad',
      action: 'Approved contact request',
      target: 'Delta AgriTech → Smart Irrigation Monitor',
      at: iso(-13),
    },
    {
      id: id('au'),
      actorId: 'u-admin',
      actorName: 'Mervat Saad',
      action: 'Created event',
      target: 'Spring Career Fair 2027',
      at: iso(-7),
    },
  ];

  // ---- student without a team + pending supervision requests for the doctor view ----
  addStudent('u-yara', 'Yara Adel', 'student2@fci.kfs.edu.eg', 'Information Technology');
  // two pending supervision requests from new teams (so the doctor has something to decide)
  [
    ['team-p1', 'Traffic Pulse', 'u-karim'],
    ['team-p2', 'Parking Radar', 'u-dalia'],
    ['team-p3', 'Recipe Lens', 'u-dalia'],
  ].forEach(([tid, nm, doc], k) => {
    const pid = `p-p${k + 1}`;
    const leader = `u-p${k + 1}`;
    const ln = nextName();
    addStudent(
      leader,
      ln,
      `${ln.toLowerCase().replace(/ /g, '.')}.p${k}@fci.kfs.edu.eg`,
      'Computer Science',
    );
    memberships.push({
      id: id('m'),
      teamId: tid,
      studentId: leader,
      state: 'active',
      isLeader: true,
      joinedAt: iso(-2),
    });
    teams.push({
      id: tid,
      name: `Team 1${k}`,
      projectId: pid,
      joinCode: { code: `NEW${k + 1}`, expiresAt: iso(5), disabled: false, maxSize: 5 },
      startDate: iso(-2),
      endDate: iso(118),
    });
    projects.push({
      id: pid,
      name: nm,
      field: 'AI',
      readiness: 'idea',
      status: 'in_progress',
      privacy: 'private',
      department: 'Computer Science',
      description: `${nm}: a new graduation project waiting for a supervisor.`,
      problem: '',
      solution: '',
      results: [],
      technologies: [],
      supervisorId: doc,
      teamId: tid,
      evidence: [],
      academicYear: ACADEMIC_YEAR,
      createdAt: iso(-2),
    });
    supervision.push({
      id: id('sr'),
      projectId: pid,
      teamId: tid,
      doctorId: doc,
      status: 'pending',
      createdAt: iso(-2),
    });
  });
  void DEPTS;

  return {
    users,
    students,
    doctors,
    companyUsers,
    companies,
    projects,
    teams,
    memberships,
    supervision,
    tasks,
    reports,
    meetings,
    defenses,
    chat,
    questions,
    contactRequests,
    savedProjects,
    challenges,
    proposals,
    events,
    notifications,
    audit,
    drafts: [],
    preferences: {},
    otp: {},
    counter: 1000,
  };
}

registerSeeder(buildSeed);
