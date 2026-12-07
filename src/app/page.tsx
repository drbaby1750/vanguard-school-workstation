import { redirect } from 'next/navigation';
import { getVerifiedSession } from '@/lib/session';

const ROLE_DASHBOARDS = {
  ADMIN: '/dashboard/admin',
  TEACHER: '/dashboard/teacher',
  BOARDING_STAFF: '/dashboard/boarding',
  MEDICAL_STAFF: '/dashboard/medical',
  PARENT: '/dashboard/parent',
} as const;

export default async function HomePage() {
  const session = await getVerifiedSession();
  if (session) {
    redirect(ROLE_DASHBOARDS[session.role] ?? '/dashboard/admin');
  }
  redirect('/login');
}
