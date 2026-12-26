import type { ReactNode } from 'react';
import { Logo } from '../layout/Brand';
import { LoginTabs, type Portal } from './LoginTabs';

export function AuthCard({ title, subtitle, children, footer, logo, dark, portal }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode; logo?: boolean; dark?: boolean; portal?: Portal }) {
  return (
    <div className="mx-auto w-full max-w-md px-4 py-10 sm:py-16">
      {logo && (
        <div className="mb-6 flex justify-center">
          <Logo light={dark} />
        </div>
      )}
      <div className="card p-6 sm:p-8">
        {portal && <LoginTabs current={portal} />}
        <h1 className="text-2xl font-bold">{title}</h1>
        {subtitle && <p className="mt-1 mb-6 text-sm text-slate-500">{subtitle}</p>}
        {!subtitle && <div className="mb-6" />}
        {children}
      </div>
      {footer && <div className="mt-5 text-center text-sm text-slate-500">{footer}</div>}
    </div>
  );
}
