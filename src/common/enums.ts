export const ROLES = ['visitor', 'student', 'doctor', 'company', 'admin'] as const;
export type Role = (typeof ROLES)[number];
export type AccountRole = Exclude<Role, 'visitor'>;
export const PROJECT_STATUSES = ['in_progress', 'submitted', 'defended', 'pending_approval', 'published', 'rejected', 'withdrawn'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];
export const PRIVACY_LEVELS = ['public', 'college_only', 'companies_after_approval', 'private'] as const;
export type PrivacyLevel = (typeof PRIVACY_LEVELS)[number];
export const READINESS = ['idea', 'prototype', 'ready_to_try'] as const;
export type Readiness = (typeof READINESS)[number];
export const FIELDS = ['AI', 'Web', 'Data', 'IoT'] as const;
export type Field = (typeof FIELDS)[number];
export const TASK_STATUSES = ['todo', 'in_progress', 'done'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const PHASES = ['Proposal', 'SRS', 'Design', 'Implementation', 'Testing', 'Documentation'] as const;
export type Phase = (typeof PHASES)[number];
export const DEPARTMENTS = ['Information Systems', 'Information Technology', 'Computer Science', 'Artificial Intelligence'] as const;
export type Department = (typeof DEPARTMENTS)[number];
export const EVIDENCE_KINDS = ['github', 'report', 'slides'] as const;
export const TEXT_SIZES = ['normal', 'large'] as const;
export type CompanyStatus = 'unverified' | 'verified' | 'rejected';

export const STUDENT_EMAIL_DOMAIN = '@fci.kfs.edu.eg';
export const DAY_MS = 86_400_000;

/** The current academic year, fixed (same value as ACADEMIC_YEAR in the frontend's src/utils/constants.ts). Change both together. */
export const ACADEMIC_YEAR = '2026/27';
