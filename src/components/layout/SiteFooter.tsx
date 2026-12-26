import Link from 'next/link';
import { Logo } from './Brand';

export function SiteFooter({ disclaimer, supportPhone, supportEmail }: { disclaimer?: string; supportPhone?: string; supportEmail?: string }) {
  return (
    <footer className="mt-16 bg-brand-950 text-brand-100">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-4">
        <div className="md:col-span-2">
          <Logo light />
          <p className="mt-3 max-w-md text-sm text-brand-200/80">Doorstep rent & leave-and-license agreement service with verified local agents and live visit tracking.</p>
          {disclaimer && <p className="mt-4 max-w-lg text-xs text-brand-200/60">{disclaimer}</p>}
        </div>
        <div>
          <p className="text-sm font-semibold text-white">Portal</p>
          <ul className="mt-3 space-y-2 text-sm">
            <li><Link className="hover:text-white" href="/enquiry/new">Book an agreement</Link></li>
            <li><Link className="hover:text-white" href="/account">Track my enquiry</Link></li>
            <li><Link className="hover:text-white" href="/agent/register">Become an agent</Link></li>
            <li><Link className="hover:text-white" href="/agent/login">Agent sign in</Link></li>
          </ul>
        </div>
        <div>
          <p className="text-sm font-semibold text-white">Support</p>
          <ul className="mt-3 space-y-2 text-sm">
            {supportPhone && <li><a className="hover:text-white" href={`tel:${supportPhone}`}>{supportPhone}</a></li>}
            {supportEmail && <li><a className="hover:text-white" href={`mailto:${supportEmail}`}>{supportEmail}</a></li>}
            {!supportPhone && !supportEmail && <li className="text-brand-200/60">Contact details coming soon</li>}
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10 py-4 text-center text-xs text-brand-200/60">© {new Date().getFullYear()} Legalwing. All rights reserved.</div>
    </footer>
  );
}
