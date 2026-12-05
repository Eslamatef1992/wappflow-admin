import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { del, post, useApi } from '../../lib/api.js';
import { Button, Field, IconButton, Input, Loading, Modal, PageHeader, Pager, Select, StatusBadge, Table, useAction } from '../../components/ui.jsx';
import { Icon } from '../../components/icons.jsx';
import { date, num } from '../../lib/format.js';
import { useT } from '../../lib/i18n.jsx';
import ResetPassword from './ResetPassword.jsx';
import PaymentLink from './PaymentLink.jsx';

export default function Tenants() {
  const tr = useT();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ company: '', name: '', email: '', password: '', planId: '' });
  const [run, busy] = useAction();
  const [toDelete, setToDelete] = useState(null); // { tenant, confirm }
  const [resetUser, setResetUser] = useState(null);
  const [payFor, setPayFor] = useState(null);
  useEffect(() => { const t = setTimeout(() => { setDq(q); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
  const { data, reload } = useApi(`/api/admin/tenants?page=${page}${dq ? `&q=${encodeURIComponent(dq)}` : ''}${status ? `&status=${status}` : ''}`);
  const plans = useApi('/api/admin/plans');
  return (
    <>
      <PageHeader title={tr('Workspaces')} subtitle="Every business using your platform."
        actions={<Button variant="primary" icon="plus" onClick={() => setOpen(true)}>{tr('Create workspace')}</Button>} />
      <div className="bg-white border border-line rounded-lg">
        <div className="flex flex-wrap gap-2 p-3 border-b border-line">
          <div className="relative flex-1 min-w-[200px]">
            <Icon name="search" size={16} className="absolute start-2.5 top-1/2 -translate-y-1/2 text-ink-3" />
            <input className="field ps-8" placeholder={tr('Search by business name')} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Select className="!w-44" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} placeholder={tr('All statuses')}
            options={[{ value: 'trial', label: 'Trial' }, { value: 'active', label: 'Active' }, { value: 'past_due', label: 'Past due' }, { value: 'suspended', label: 'Suspended' }]} />
        </div>
        {!data ? <Loading /> : (
          <>
            <Table rows={data.data} onRowClick={(t) => nav(`/admin/tenants/${t.id}`)} empty={<p className="p-6 text-ink-3">{tr('No workspaces found.')}</p>}
              columns={[
                { label: 'Business', key: 'n', render: (t) => <div><p className="font-medium">{t.name}</p><p className="text-ink-3 text-[12px]">{t.owner?.email}</p></div> },
                { label: 'Plan', key: 'p', render: (t) => t.plan_name || '—' },
                { label: 'Status', key: 's', render: (t) => <StatusBadge status={t.status} /> },
                { label: 'Messages (month)', key: 'm', render: (t) => <span className="tabular-nums">{num(t.messages_this_month)}</span> },
                { label: 'Joined', key: 'c', render: (t) => <span className="text-ink-3">{date(t.created_at)}</span> },
                { label: '', key: 'x', className: 'text-end', render: (t) => (
                  <span onClick={(e) => e.stopPropagation()} className="inline-flex gap-1">
                    <IconButton icon="link" label={tr('Send payment link')} onClick={() => setPayFor(t)} />
                    {t.owner?.id && <IconButton icon="key" label={tr('Reset owner password')} onClick={() => setResetUser(t.owner)} />}
                    <IconButton icon="trash" label={tr('Delete workspace')} className="hover:!text-danger" onClick={() => setToDelete({ tenant: t, confirm: '' })} />
                  </span>
                ) },
              ]} />
            <Pager page={page} total={data.total} limit={25} onChange={setPage} />
          </>
        )}
      </div>
      <ResetPassword user={resetUser} onClose={() => setResetUser(null)} />
      <PaymentLink tenant={payFor} onClose={() => setPayFor(null)} />
      <Modal open={!!toDelete} onClose={() => setToDelete(null)} title={tr('Delete {name}?', { name: toDelete?.tenant.name || '' })}
        footer={<><Button onClick={() => setToDelete(null)}>{tr('Cancel')}</Button><Button variant="dark" className="!bg-danger" loading={busy} disabled={toDelete?.confirm !== toDelete?.tenant.slug}
          onClick={() => run(async () => { await del(`/api/admin/tenants/${toDelete.tenant.id}`, { confirm: toDelete.confirm }); setToDelete(null); reload(); }, 'Workspace deleted')}>{tr('Delete permanently')}</Button></>}>
        {toDelete && <>
          <p className="text-[13px] text-ink-2 mb-3">{tr('This permanently deletes the workspace and everything in it: the owner and team logins, contacts, chats, campaigns, templates, WhatsApp numbers and invoices. It cannot be undone.')}</p>
          <Field label={tr('Type "{slug}" to confirm', { slug: toDelete.tenant.slug })}><Input dir="ltr" autoComplete="off" value={toDelete.confirm} onChange={(e) => setToDelete({ ...toDelete, confirm: e.target.value })} /></Field>
        </>}
      </Modal>
      <Modal open={open} onClose={() => setOpen(false)} title={tr('Create workspace')}
        footer={<><Button onClick={() => setOpen(false)}>{tr('Cancel')}</Button><Button variant="primary" loading={busy} onClick={() => run(async () => { const t = await post('/api/admin/tenants', f); setOpen(false); reload(); nav(`/admin/tenants/${t.id}`); }, 'Workspace created')}>{tr('Create')}</Button></>}>
        <Field label="Business name"><Input value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Owner name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Owner email"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Temporary password"><Input value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
          <Field label="Plan"><Select value={f.planId} onChange={(e) => setF({ ...f, planId: e.target.value })} placeholder={tr('Choose…')} options={(plans.data || []).map((p) => ({ value: p.id, label: p.name }))} /></Field>
        </div>
        <p className="text-ink-3 text-[13px]">{tr('The workspace starts on a free trial of the chosen plan.')}</p>
      </Modal>
    </>
  );
}
