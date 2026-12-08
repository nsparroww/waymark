import type { Metadata } from 'next';
import LoginForm from './LoginForm';

export const metadata: Metadata = { title: 'Sign in' };

export default async function Login(props: PageProps<'/login'>) {
  const sp = await props.searchParams;
  const raw = typeof sp.next === 'string' ? sp.next : '/';
  const next = raw.startsWith('/') && !raw.startsWith('//') ? raw : '/';
  return <LoginForm next={next} />;
}
