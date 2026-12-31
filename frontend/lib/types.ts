export type Role = "LECTURER" | "HOD" | "ADMIN";

export interface TokenOut {
  access_token: string;
  token_type: string;
  user: UserOut;
}

export interface UserOut {
  id: string;
  institution_id: string;
  department_id: string | null;
  email: string;
  role: Role;
  is_active: boolean;
}

export interface UserCreate {
  email: string;
  password: string;
  role: Role;
  department_id: string | null;
}

export interface UserUpdate {
  is_active?: boolean;
  role?: Role;
  department_id?: string | null;
}

export interface DepartmentOut {
  id: string;
  institution_id: string;
  name: string;
}

export interface DepartmentCreate {
  name: string;
}

export interface AssignedLecturerOut {
  id: string;
  email: string;
}

export interface SubjectOut {
  id: string;
  institution_id: string;
  department_id: string;
  code: string;
  name: string;
  owner_id: string;
  assigned_lecturers: AssignedLecturerOut[];
}

export interface SubjectCreate {
  code: string;
  name: string;
}

export interface SubjectUpdate {
  code?: string;
  name?: string;
}

export interface SyllabusSummaryOut {
  id: string;
  filename: string;
  status: string;
}

export interface TopicIn {
  title: string;
  description: string;
}

export interface ModuleIn {
  number: number;
  title: string;
  topics: TopicIn[];
}

export interface SyllabusStructure {
  modules: ModuleIn[];
}

export interface TopicOut {
  id: string;
  title: string;
  description: string;
}

export interface ModuleOut {
  id: string;
  number: number;
  title: string;
  topics: TopicOut[];
}

export interface SyllabusOut {
  id: string;
  subject_id: string;
  filename: string;
  status: string;
  modules: ModuleOut[];
}

export interface SyllabusConfirmOut {
  id: string;
  status: string;
  chunks_created: number;
}

export interface SearchResultOut {
  chunk_id: string;
  topic_id: string;
  topic_title: string;
  module_number: number;
  text: string;
  score: number;
}

export interface QuestionCreate {
  text: string;
  marks: number;
  topic_id: string | null;
}

export interface QuestionUpdate {
  text: string;
  marks: number;
  topic_id: string | null;
}

export interface QuestionOut {
  id: string;
  institution_id: string;
  subject_id: string;
  topic_id: string | null;
  text: string;
  marks: number;
  created_at: string;
}
