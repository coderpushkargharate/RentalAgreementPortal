'use client';

import { useState } from 'react';
import { KeyRound, Plus } from 'lucide-react';
import { api, ApiClientError } from '@/lib/client/api';
import { useApi } from '@/lib/client/hooks';
import { relative, titleCase } from '@/lib/format';
import { Badge, Button, Card, ErrorState, Input, Modal, PageHeader, PageSkeleton, Select, useUi } from '@/components/ui';

type U = { id: string; name: string; email: string; mobile: string; adminRole: string; status: string; lastLoginAt?: string; createdAt: string };
type Data = { items: U[]; roles: { role: string; permissions: string[] }[]; allPermissions: string[] };

export default function AdminUsers() {
  const { toast, confirm } = useUi();
  const { data, error, loading, reload } = useApi<Data>('/api/admin/users');
  const [create, setCreate] = useState<{ name: string; email: string; mobile: string; password: string; adminRole: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [pwFor, setPwFor] = useState<U | null>(null);
  const [pw, setPw] = useState('');

  if (loading && !data) return <PageSkeleton />;
  if (error || !data) return <ErrorState message={error?.message} onRetry={reload} />;

  async function patch(u: U, body: Record<string, unknown>, msg: string) {
    try {
      await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body });
      toast(msg);
      void reload();
      return true;
    } catch (e) {
      toast((e as Error).message, 'error');
      return false;
    }
  }

  return (
    <>
      <PageHeader title="Admin users & permissions" actions={<Button onClick={() => setCreate({ name: '', email: '', mobile: '', password: '', adminRole: 'support' })}><Plus className="size-4" /> Add admin</Button>} />
      <Card padded={false}>
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Name</th><th>Email / mobile</th><th>Role</th><th>Status</th><th>Last sign-in</th><th /></tr></thead>
            <tbody>
              {data.items.map((u) => (
                <tr key={u.id}>
                  <td className="font-semibold">{u.name}</td>
                  <td>{u.email}<span className="block text-xs text-slate-500">{u.mobile}</span></td>
                  <td>
                    <select className="input w-auto py-1.5 text-sm" value={u.adminRole} onChange={(e) => patch(u, { adminRole: e.target.value }, 'Role updated')} aria-label={`Role for ${u.name}`}>
                      {data.roles.map((r) => <option key={r.role} value={r.role}>{titleCase(r.role)}</option>)}
                    </select>
                  </td>
                  <td><Badge tone={u.status === 'active' ? 'green' : 'red'}>{u.status}</Badge></td>
                  <td className="text-slate-500">{u.lastLoginAt ? relative(u.lastLoginAt) : 'Never'}</td>
                  <td className="text-right whitespace-nowrap">
                    <Button size="sm" variant="ghost" onClick={() => { setPw(''); setPwFor(u); }}><KeyRound className="size-3.5" /> Reset password</Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className={u.status === 'active' ? 'text-rose-600' : ''}
                      onClick={async () => {
                        const next = u.status === 'active' ? 'disabled' : 'active';
                        const r = await confirm({ title: `${next === 'disabled' ? 'Disable' : 'Enable'} ${u.name}?`, danger: next === 'disabled', confirmLabel: next === 'disabled' ? 'Disable' : 'Enable' });
                        if (r.ok) await patch(u, { status: next }, `Admin ${next}`);
                      }}
                    >
                      {u.status === 'active' ? 'Disable' : 'Enable'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="mt-5" title="Role permissions">
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Permission</th>{data.roles.map((r) => <th key={r.role}>{titleCase(r.role)}</th>)}</tr></thead>
            <tbody>
              {data.allPermissions.map((p) => (
                <tr key={p}>
                  <td className="font-mono text-xs">{p}</td>
                  {data.roles.map((r) => <td key={r.role}>{r.permissions.includes(p) ? <Badge tone="green">✓</Badge> : <span className="text-slate-300">—</span>}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-slate-500">Permissions are enforced on the server for every admin request. Recording legal review of templates is limited to super admins.</p>
      </Card>

      <Modal
        open={Boolean(create)}
        onClose={() => setCreate(null)}
        title="Add admin user"
        footer={<><Button variant="outline" onClick={() => setCreate(null)}>Cancel</Button><Button loading={busy} onClick={async () => {
          if (!create) return;
          setBusy(true); setErrors({});
          try { await api('/api/admin/users', { body: create }); toast('Admin user created'); setCreate(null); void reload(); }
          catch (e) { const ae = e as ApiClientError; if (ae.fields) setErrors(ae.fields); toast(ae.message, 'error'); }
          finally { setBusy(false); }
        }}>Create</Button></>}
      >
        {create && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Name" value={create.name} onChange={(e) => setCreate({ ...create, name: e.target.value })} error={errors.name} />
            <Input label="Email" type="email" value={create.email} onChange={(e) => setCreate({ ...create, email: e.target.value })} error={errors.email} />
            <Input label="Mobile" value={create.mobile} onChange={(e) => setCreate({ ...create, mobile: e.target.value })} error={errors.mobile} />
            <Select label="Role" value={create.adminRole} onChange={(e) => setCreate({ ...create, adminRole: e.target.value })}>
              {data.roles.map((r) => <option key={r.role} value={r.role}>{titleCase(r.role)}</option>)}
            </Select>
            <Input className="sm:col-span-2" label="Initial password" type="password" autoComplete="new-password" value={create.password} onChange={(e) => setCreate({ ...create, password: e.target.value })} error={errors.password} hint="Share securely; they should change it after first sign-in." />
          </div>
        )}
      </Modal>

      <Modal open={Boolean(pwFor)} onClose={() => setPwFor(null)} title={`Reset password · ${pwFor?.name}`} footer={<><Button variant="outline" onClick={() => setPwFor(null)}>Cancel</Button><Button disabled={pw.length < 8} onClick={async () => { if (pwFor && (await patch(pwFor, { newPassword: pw }, 'Password reset; user signed out everywhere'))) setPwFor(null); }}>Reset</Button></>}>
        <Input label="New password" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} hint="At least 8 characters with a number" />
      </Modal>
    </>
  );
}
