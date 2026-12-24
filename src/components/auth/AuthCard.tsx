import type { ReactNode } from 'react';
import { Logo } from '../layout/Brand';

export function AuthCard({ title, subtitle, children, footer, logo }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode; logo?: boolean }) {
  return (
    <div className="mx-auto w-full max-w-md px-4 py-10 sm:py-16">
      {logo && (
        <div className="mb-6 flex justify-center">
          <Logo />
        </div>
      )}
      <div className="card p-6 sm:p-8">
        <h1 className="text-2xl font-bold">{title}</h1>
        {subtitle && <p className="mt-1 mb-6 text-sm text-slate-500">{subtitle}</p>}
        {!subtitle && <div className="mb-6" />}
        {children}
      </div>
      {footer && <div className="mt-5 text-center text-sm text-slate-500">{footer}</div>}
    </div>
  );
}
