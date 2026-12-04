export type Role = 'visitor' | 'student' | 'doctor' | 'company' | 'admin';

export type ProjectStatus =
  | 'in_progress'
  | 'submitted'
  | 'defended'
  | 'pending_approval'
  | 'published'
  | 'rejected'
  | 'withdrawn';
export type PrivacyLevel = 'public' | 'college_only' | 'companies_after_approval' | 'private';
export type Readiness = 'idea' | 'prototype' | 'ready_to_try';
export type Field = 'AI' | 'Web' | 'Data' | 'IoT';
export type TaskStatus = 'todo' | 'in_progress' | 'done'; // plus isLate flag
export type Phase = 'Proposal' | 'SRS' | 'Design' | 'Implementation' | 'Testing' | 'Documentation';
export type ProgressHealth = 'on_track' | 'at_risk' | 'late';
export type MembershipState = 'pending' | 'active' | 'rejected' | 'removed';
export type CompanyStatus = 'unverified' | 'verified' | 'rejected';
export type ContactRequestStatus =
  'pending' | 'student_accepted' | 'student_declined' | 'approved' | 'declined';
export type ChallengeStatus = 'pending_review' | 'published' | 'rejected' | 'closed';
export type EventType = 'defense' | 'job_fair';
export type SupervisionRequestStatus = 'pending' | 'accepted' | 'declined';
export type ReviewDecision = 'pending' | 'approved' | 'rejected';

export const PHASES: Phase[] = [
  'Proposal',
  'SRS',
  'Design',
  'Implementation',
  'Testing',
  'Documentation',
];
export const FIELDS: Field[] = ['AI', 'Web', 'Data', 'IoT'];
export const READINESS: Readiness[] = ['idea', 'prototype', 'ready_to_try'];
export const PRIVACY_LEVELS: PrivacyLevel[] = [
  'public',
  'college_only',
  'companies_after_approval',
  'private',
];
export const DEPARTMENTS = [
  'Information Systems',
  'Information Technology',
  'Computer Science',
  'Artificial Intelligence',
] as const;
export type Department = (typeof DEPARTMENTS)[number];
