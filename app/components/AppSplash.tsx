'use client';

import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { Wordmark } from './home/HomeShell';

export default function AppSplash({ initial = false }: { initial?: boolean }) {
  const { status } = useSession();
  const pathname = usePathname();
  const visible = initial || status === 'loading' || (pathname === '/' && status === 'unauthenticated');

  return (
    <div className="app-splash" aria-hidden={!visible} role="status">
      <Image src="/pwa-icon.svg" width={160} height={160} alt="" unoptimized loading="eager" />
      <Wordmark />
      <span className="splash-line" />
      <span className="sr-only">Gardırop açılıyor…</span>
    </div>
  );
}
