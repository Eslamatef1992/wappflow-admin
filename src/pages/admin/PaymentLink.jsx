// Admin: send a workspace owner a payment link (/pay/<token>) for a plan, a custom amount or an open invoice.
// The owner pays by Visa, Mastercard or PayPal without signing in.
import { useEffect, useState } from 'react';
import { post, useApi } from '../../lib/api.js';
import { Button, Field, Input, Modal, Select, cx, useAction } from '../../components/ui.jsx';
import { Icon } from '../../components/icons.jsx';
import { money } from '../../lib/format.js';
import { useT } from '../../lib/i18n.jsx';

export default function PaymentLink({ tenant, invoice = null, onClose, onDone }) {
  const tr = useT();
  const open = !!tenant;
  const { data: plans } = useApi(open && !invoice ? '/api/admin/plans' : null, [open]);
  const [f, setF] = useState({});
  const [done, setDone] = useState(null);
  const [copied, setCopied] = useState(false);
  const [run, busy] = useAction();
  useEffect(() => {
    if (!open) return;
    setDone(null); setCopied(false);
    setF({ type: invoice ? 'invoice' : 'plan', planId: tenant.plan_id || '', interval: 'monthly', amount: '', description: '', dueInDays: 7, sendEmail: true, phone: '' });
  }, [open, tenant?.id, invoice?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (plans?.length && !f.planId) setF((x) => ({ ...x, planId: plans[0].id })); }, [plans]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const plan = plans?.find((p) => p.id === +f.planId);
  const planPrice = plan ? (f.interval === 'yearly' ? +plan.price_yearly || +plan.price_monthly * 12 : +plan.price_monthly) : 0;
  const ready = f.type === 'invoice' || (f.type === 'plan' ? !!plan : +f.amount > 0 && f.description.trim());

  const create = () => run(async () => {
    const r = await post(`/api/admin/tenants/${tenant.id}/payment-link`, {
      type: f.type, invoiceId: invoice?.id, planId: +f.planId, interval: f.interval, amount: +f.amount, description: f.description, dueInDays: +f.dueInDays, sendEmail: f.sendEmail,
    });
    setDone(r); onDone?.();
  });
  const message = done && [
    `Hi ${done.owner?.name?.split(' ')[0] || ''},`.replace(' ,', ','),
    `Here is your payment link for ${tenant.name} (${done.invoice.number}): ${money(+done.invoice.amount, done.invoice.currency)}.`,
    'You can pay by Visa, Mastercard or PayPal:',
    done.url,
    '',
    `مرحباً، هذا رابط الدفع لـ ${tenant.name} (${done.invoice.number}) بمبلغ ${money(+done.invoice.amount, done.invoice.currency)}. يمكنك الدفع بفيزا أو ماستركارد أو PayPal:`,
    done.url,
  ].join('\n');
  const waUrl = done && `https://wa.me/${String(f.phone || '').replace(/\D/g, '')}?text=${encodeURIComponent(message)}`;
  const copy = async (text) => { try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* ignore */ } };

  return (
    <Modal open={open} onClose={onClose} title={tr('Send payment link')} width={560}
      footer={done
        ? <Button variant="primary" onClick={onClose}>{tr('Done')}</Button>
        : <><Button onClick={onClose}>{tr('Cancel')}</Button><Button variant="primary" icon="link" loading={busy} disabled={!ready} onClick={create}>{tr('Create link')}</Button></>}>
      {!done ? (
        <>
          <p className="text-[13px] text-ink-2 mb-4">{tr('{name} gets a page where they pay by Visa, Mastercard or PayPal, without signing in.', { name: tenant.name })}</p>
          {invoice ? (
            <div className="rounded-lg bg-paper border border-line p-3 text-[14px] mb-3">
              <p className="font-medium">{invoice.number} · {money(+invoice.amount, invoice.currency)}</p>
              <p className="text-ink-3 text-[13px]">{invoice.notes}</p>
            </div>
          ) : (
            <>
              <Field label="What is it for?">
                <div className="flex gap-2">
                  {[['plan', 'A plan'], ['custom', 'Custom amount']].map(([v, l]) => (
                    <button key={v} type="button" onClick={() => set('type', v)} className={cx('px-3 h-9 rounded-lg border text-[13px]', f.type === v ? 'bg-ink text-white border-ink' : 'border-line hover:bg-paper')}>{tr(l)}</button>
                  ))}
                </div>
              </Field>
              {f.type === 'plan' ? (
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Plan"><Select value={f.planId} onChange={(e) => set('planId', +e.target.value)} options={(plans || []).map((p) => ({ value: p.id, label: p.name }))} /></Field>
                  <Field label="Billing period"><Select value={f.interval} onChange={(e) => set('interval', e.target.value)} options={[{ value: 'monthly', label: tr('Monthly') }, { value: 'yearly', label: tr('Yearly') }]} /></Field>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-[1fr_2fr] gap-3">
                    <Field label="Amount (KWD)"><Input type="number" min="0" step="0.001" dir="ltr" value={f.amount} onChange={(e) => set('amount', e.target.value)} /></Field>
                    <Field label="For"><Input dir="auto" placeholder={tr('e.g. Setup and training')} maxLength={200} value={f.description} onChange={(e) => set('description', e.target.value)} /></Field>
                  </div>
                  <p className="text-[12px] text-ink-3 -mt-2 mb-3">{tr("Paying a custom amount doesn't change the workspace's plan.")}</p>
                </>
              )}
              {f.type === 'plan' && plan && <p className="text-[13px] text-ink-2 -mt-1 mb-3">{tr('Amount')}: <b>{money(planPrice, plan.currency)}</b> · {tr('the plan becomes active as soon as it is paid.')}</p>}
              <Field label="Pay within (days)"><Input type="number" min="1" max="60" className="!w-28" value={f.dueInDays} onChange={(e) => set('dueInDays', e.target.value)} /></Field>
            </>
          )}
          <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={!!f.sendEmail} onChange={(e) => set('sendEmail', e.target.checked)} />{tr('Also email the link to the owner')}</label>
        </>
      ) : (
        <>
          <p className="text-[13px] text-ink-2 mb-3">{done.emailed ? tr('Link created and emailed to {email}.', { email: done.owner?.email }) : tr('Link created. Share it with the owner.')}</p>
          <div className="flex gap-2 mb-4">
            <Input readOnly dir="ltr" value={done.url} onFocus={(e) => e.target.select()} />
            <Button icon="copy" onClick={() => copy(done.url)}>{copied ? tr('Copied') : tr('Copy')}</Button>
          </div>
          <div className="rounded-lg border border-line p-3 space-y-2">
            <p className="text-[13px] font-medium flex items-center gap-1.5"><Icon name="send" size={15} />{tr('Send on WhatsApp')}</p>
            <div className="flex gap-2">
              <Input dir="ltr" placeholder={tr("Owner's WhatsApp number, e.g. 96550000000")} value={f.phone} onChange={(e) => set('phone', e.target.value)} />
              <a href={waUrl} target="_blank" rel="noopener noreferrer" className="shrink-0 inline-flex items-center gap-1.5 h-9 px-3.5 rounded-md bg-signal text-white hover:bg-signal-deep font-medium whitespace-nowrap">{tr('Open WhatsApp')}</a>
            </div>
            <p className="text-[12px] text-ink-3">{tr('Leave the number empty to choose the chat in WhatsApp.')}</p>
          </div>
          <a href={done.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[13px] text-signal-deep font-medium mt-3"><Icon name="link" size={14} />{tr('Open the payment page')}</a>
        </>
      )}
    </Modal>
  );
}
