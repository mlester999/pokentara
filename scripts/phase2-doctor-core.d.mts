export interface DoctorCheck {
  status: 'PASS' | 'WARNING' | 'BLOCKED';
  name: string;
  detail: string;
}

export interface DoctorReport {
  checks: DoctorCheck[];
  summary: 'PASS' | 'WARNING' | 'BLOCKED';
}

export interface DoctorFs {
  exists(path: string): boolean;
  readdir(path: string): string[];
  /** Optional: enables the local signing-key consistency check. */
  readFile?(path: string): string | null;
}

export const SECRET_KEYS: string[];
export function runDoctor(env: Record<string, string | undefined>, fs: DoctorFs): DoctorReport;
export function renderReport(report: DoctorReport, env: Record<string, string | undefined>): string;
