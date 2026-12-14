import { useEffect, useMemo, useState } from 'react';
import { del, post, put, useApi } from '../../lib/api.js';
import { Badge, Button, Confirm, Empty, Field, IconButton, Input, Loading, Modal, PageHeader, Select, StatusBadge, Tabs, Textarea, cx, useAction } from '../../components/ui.jsx';
import { Icon } from '../../components/icons.jsx';
import { isRtl } from '../../lib/format.js';
import { useLang, useT } from '../../lib/i18n.jsx';

// ---------- shared helpers used by inbox, campaigns and automations ----------
const varCount = (text) => (String(text || '').match(/\{\{\d+\}\}/g) || []).length;

export function templateParts(t) {
  const comps = t?.components || [];
  return {
    header: comps.find((c) => c.type === 'HEADER'),
    body: comps.find((c) => c.type === 'BODY'),
    footer: comps.find((c) => c.type === 'FOOTER'),
    buttons: comps.find((c) => c.type === 'BUTTONS')?.buttons || [],
  };
}

export function emptyVariables(t) {
  const { header, body, buttons } = templateParts(t);
  const v = {
    header: header?.format === 'TEXT' ? Array.from({ length: varCount(header.text) }, () => ({ source: 'field', value: 'contact.first_name' })) : [],
    body: Array.from({ length: varCount(body?.text) }, (_, i) => (i === 0 ? { source: 'field', value: 'contact.first_name' } : { source: 'static', value: '' })),
    buttons: buttons.map((b, index) => (b.type === 'URL' && /\{\{1\}\}/.test(b.url || '') ? { index, source: 'static', value: '' } : null)).filter(Boolean),
  };
  if (['IMAGE', 'VIDEO', 'DOCUMENT'].includes(header?.format)) v.headerMedia = '';
  return v;
}

export const CONTACT_FIELDS = [
  { value: 'contact.first_name', label: 'First name' }, { value: 'contact.name', label: 'Full name' },
  { value: 'contact.phone', label: 'Phone' }, { value: 'contact.email', label: 'Email' },
];
export const ORDER_FIELDS = [
  { value: 'order.number', label: 'Order number' }, { value: 'order.total', label: 'Order total' },
  { value: 'order.status', label: 'Order status' }, { value: 'order.items_count', label: 'Item count' }, { value: 'order.tracking_url', label: 'Tracking link' },
];

function ParamInput({ param, onChange, fields }) {
  return (
    <div className="flex gap-2">
      <Select className="!w-[150px] shrink-0" value={param.source} onChange={(e) => onChange({ ...param, source: e.target.value, value: e.target.value === 'field' ? fields[0].value : '' })}
        options={[{ value: 'field', label: 'Contact data' }, { value: 'attribute', label: 'Custom field' }, { value: 'static', label: 'Fixed text' }]} />
      {param.source === 'field'
        ? <Select value={param.value} onChange={(e) => onChange({ ...param, value: e.target.value })} options={fields} />
        : <Input dir="auto" value={param.value} placeholder={param.source === 'attribute' ? 'e.g. city' : 'Text'} onChange={(e) => onChange({ ...param, value: e.target.value })} />}
    </div>
  );
}

/** Fill {{1}}, {{2}}… of a template with contact data, custom fields or fixed text. */
export function TemplateVariables({ template, value, onChange, extraFields = [] }) {
  const tr = useT();
  const fields = [...CONTACT_FIELDS, ...extraFields];
  const { header, buttons } = templateParts(template);
  const setList = (key, i, p) => { const arr = [...(value[key] || [])]; arr[i] = p; onChange({ ...value, [key]: arr }); };
  return (
    <div className="space-y-3">
      <TemplatePreview template={template} />
      {['IMAGE', 'VIDEO', 'DOCUMENT'].includes(header?.format) && (
        <Field label={`Header ${header.format.toLowerCase()} link`}><Input placeholder={tr('https://…')} value={value.headerMedia || ''} onChange={(e) => onChange({ ...value, headerMedia: e.target.value })} /></Field>
      )}
      {(value.header || []).map((p, i) => <Field key={`h${i}`} label={`Header {{${i + 1}}}`}><ParamInput param={p} fields={fields} onChange={(x) => setList('header', i, x)} /></Field>)}
      {(value.body || []).map((p, i) => <Field key={`b${i}`} label={`Body {{${i + 1}}}`}><ParamInput param={p} fields={fields} onChange={(x) => setList('body', i, x)} /></Field>)}
      {(value.buttons || []).map((p, i) => <Field key={`u${i}`} label={tr('Link suffix for "{text}"', { text: buttons[p.index]?.text })}><ParamInput param={p} fields={fields} onChange={(x) => setList('buttons', i, x)} /></Field>)}
      {!(value.header?.length || value.body?.length || value.buttons?.length || 'headerMedia' in value) && <p className="text-ink-3 text-[13px]">{tr('This template has no variables.')}</p>}
    </div>
  );
}

/** WhatsApp-style bubble preview of a template. */
export function TemplatePreview({ template, compact }) {
  const { header, body, footer, buttons } = templateParts(template);
  const hi = (txt) => String(txt || '').split(/(\{\{\d+\}\})/).map((p, i) => (/\{\{\d+\}\}/.test(p) ? <span key={i} className="bg-signal/15 text-signal-deep rounded px-0.5">{p}</span> : p));
  return (
    <div className={cx('chat-ground rounded-md', compact ? 'p-3' : 'p-4')}>
      <div className={cx('bg-white rounded-xl rounded-tl-sm shadow-[0_1px_0_rgba(0,0,0,.06)] max-w-[320px]', isRtl(body?.text) && 'ml-auto text-right')} dir="auto">
        <div className="px-3 py-2">
          {header?.format === 'TEXT' && <p className="font-semibold mb-1">{hi(header.text)}</p>}
          {['IMAGE', 'VIDEO', 'DOCUMENT'].includes(header?.format) && (
            <div className="h-28 rounded-md bg-paper grid place-items-center text-ink-3 mb-2"><Icon name={header.format === 'DOCUMENT' ? 'file' : 'image'} size={26} /></div>
          )}
          <p className={cx('whitespace-pre-wrap text-[14px]', compact && 'line-clamp-4')}>{hi(body?.text)}</p>
          {footer?.text && <p className="text-[12px] text-ink-3 mt-1">{footer.text}</p>}
        </div>
        {buttons.length > 0 && (
          <div className="border-t border-line divide-y divide-line">
            {buttons.map((b, i) => (
              <p key={i} className="text-center text-[13px] text-[#2f8ae0] font-medium py-1.5 flex items-center justify-center gap-1">
                {b.type === 'URL' && <Icon name="link" size={13} />}{b.type === 'PHONE_NUMBER' && <Icon name="phone" size={13} />}{b.type === 'COPY_CODE' && <Icon name="copy" size={13} />}{b.type === 'COPY_CODE' ? (b.text || 'Copy offer code') : b.text}
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- create template ----------
const LANGS = [
  { value: 'en', label: 'English' }, { value: 'en_US', label: 'English (US)' }, { value: 'en_GB', label: 'English (UK)' },
  { value: 'ar', label: 'Arabic' }, { value: 'fr', label: 'French' }, { value: 'hi', label: 'Hindi' }, { value: 'ur', label: 'Urdu' },
];

const BUTTON_TYPES = [
  { value: 'QUICK_REPLY', label: 'Quick reply', max: 10 },
  { value: 'URL', label: 'Visit website', max: 2 },
  { value: 'PHONE_NUMBER', label: 'Call phone number', max: 1 },
  { value: 'COPY_CODE', label: 'Copy offer code', max: 1 },
];
const BLANK = { name: '', category: 'MARKETING', language: 'en', headerFormat: 'NONE', headerText: '', headerExample: '', body: '', footer: '', buttons: [], examples: [] };

/** A library item → the editor, so it can be changed before submitting. */
function formFromItem(item) {
  if (!item) return BLANK;
  return {
    ...BLANK, name: item.name, category: ['MARKETING', 'UTILITY', 'AUTHENTICATION'].includes(item.category) ? item.category : 'UTILITY',
    language: String(item.language || 'en').startsWith('ar') ? 'ar' : item.language === 'en_US' ? 'en_US' : 'en',
    headerFormat: item.header ? 'TEXT' : 'NONE', headerText: item.header || '', body: item.body || '', footer: item.footer || '',
    examples: (item.body_params || []).map(String),
    buttons: (item.buttons || []).map((b) => ({ type: b.type || 'QUICK_REPLY', text: b.text || '', url: b.type === 'URL' ? '' : undefined, phone: b.type === 'PHONE_NUMBER' ? '' : undefined })),
  };
}

/** A saved template (Meta components) → the editor. */
function formFromTemplate(t) {
  const c = t.components || [];
  const header = c.find((x) => x.type === 'HEADER');
  const body = c.find((x) => x.type === 'BODY');
  const footer = c.find((x) => x.type === 'FOOTER');
  const buttons = c.find((x) => x.type === 'BUTTONS')?.buttons || [];
  return {
    ...BLANK, name: t.name, category: t.category, language: t.language,
    headerFormat: header ? header.format || 'TEXT' : 'NONE', headerText: header?.text || '', headerExample: header?.example?.header_text?.[0] || '',
    body: body?.text || '', examples: (body?.example?.body_text?.[0] || []).map(String), footer: footer?.text || '',
    buttons: buttons.map((b) => ({
      type: b.type, text: b.text || '', url: b.url, phone: b.phone_number,
      sample: b.type === 'URL' && b.example?.[0] && b.url?.includes('{{1}}') ? String(b.example[0]).slice(b.url.indexOf('{{1}}')) : undefined,
      code: b.type === 'COPY_CODE' ? (Array.isArray(b.example) ? b.example[0] : b.example) || '' : undefined,
    })),
  };
}

/** Meta-style template editor. New template, or edit an existing one (name and language stay the same). */
function TemplateEditor({ open, onClose, onSaved, initial, editing }) {
  const tr = useT();
  const [f, setF] = useState(BLANK);
  useEffect(() => { if (open) setF(editing ? formFromTemplate(editing) : formFromItem(initial)); }, [open, initial, editing]);
  const [run, busy] = useAction();
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const vars = varCount(f.body);
  const headerVars = f.headerFormat === 'TEXT' ? varCount(f.headerText) : 0;
  const approved = editing && String(editing.status).toUpperCase() === 'APPROVED';
  const countOf = (type) => f.buttons.filter((b) => b.type === type).length;
  const setButton = (i, patch) => set('buttons', f.buttons.map((b, j) => (j === i ? { ...b, ...patch } : b)));

  const components = useMemo(() => {
    const c = [];
    if (f.headerFormat === 'TEXT' && f.headerText) c.push({ type: 'HEADER', format: 'TEXT', text: f.headerText, ...(headerVars ? { example: { header_text: [f.headerExample || 'value'] } } : {}) });
    if (['IMAGE', 'VIDEO', 'DOCUMENT'].includes(f.headerFormat)) c.push({ type: 'HEADER', format: f.headerFormat });
    c.push({ type: 'BODY', text: f.body, examples: f.examples });
    if (f.footer) c.push({ type: 'FOOTER', text: f.footer });
    // Meta shows quick replies together, before or after the other buttons
    const btns = f.buttons.filter((b) => b.text || b.type === 'COPY_CODE');
    const ordered = [...btns.filter((b) => b.type === 'QUICK_REPLY'), ...btns.filter((b) => b.type !== 'QUICK_REPLY')];
    if (ordered.length) {
      c.push({
        type: 'BUTTONS',
        buttons: ordered.map((b) => {
          if (b.type === 'URL') return { type: 'URL', text: b.text, url: b.url || '', ...(b.url?.includes('{{1}}') ? { example: [b.url.replace('{{1}}', b.sample || 'ABC123')] } : {}) };
          if (b.type === 'PHONE_NUMBER') return { type: 'PHONE_NUMBER', text: b.text, phone_number: b.phone || '' };
          if (b.type === 'COPY_CODE') return { type: 'COPY_CODE', example: b.code || 'CODE10' };
          return { type: 'QUICK_REPLY', text: b.text };
        }),
      });
    }
    return c;
  }, [f, headerVars]);

  const problems = [];
  if (!f.body.trim()) problems.push(tr('Write the message body'));
  f.buttons.forEach((b) => {
    if (b.type !== 'COPY_CODE' && !b.text.trim()) problems.push(tr('Every button needs text'));
    if (b.type === 'URL' && !/^https?:\/\/\S+$/.test(b.url || '')) problems.push(tr('Enter a full website link, starting with https://'));
    if (b.type === 'PHONE_NUMBER' && !/^\+?\d{8,15}$/.test(String(b.phone || '').replace(/[\s-]/g, ''))) problems.push(tr('Enter the phone number with country code, e.g. +96550000000'));
  });
  const problem = [...new Set(problems)][0];

  const submit = () => run(async () => {
    const t = editing
      ? await put(`/api/app/templates/${editing.id}`, { category: f.category, components })
      : await post('/api/app/templates', { name: f.name, category: f.category, language: f.language, components });
    onSaved(t);
  }, editing ? 'Changes sent to WhatsApp for review' : 'Template submitted to WhatsApp for review');

  return (
    <Modal open={open} onClose={onClose} title={editing ? tr('Edit template') : tr('New message template')} width={980}
      footer={<>
        {problem && <p className="me-auto text-[13px] text-warn">{problem}</p>}
        <Button onClick={onClose}>{tr('Cancel')}</Button>
        <Button variant="primary" loading={busy} disabled={!f.name || !!problem} onClick={submit}>{editing ? tr('Submit changes') : tr('Submit for review')}</Button>
      </>}>
      {editing && (
        <p className="mb-4 rounded-md bg-paper border border-line px-3 py-2 text-[13px] text-ink-2">
          {approved
            ? tr("Editing sends the template back to Meta's review; it keeps working until the new version is approved. Meta allows one edit a day and 10 edits in 30 days for approved templates, and the category can't change.")
            : tr("Fix the template and submit it again. Meta reviews the new version, usually within minutes.")}
        </p>
      )}
      <div className="grid md:grid-cols-[1fr_340px] gap-6">
        <div className="space-y-5">
          <section className="grid sm:grid-cols-3 gap-3">
            <Field label="Name" hint={editing ? "Name and language can't change" : 'Lowercase and underscores'} className="sm:col-span-3">
              <Input value={f.name} disabled={!!editing} placeholder={tr('eid_offer_2026')} onChange={(e) => set('name', e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'))} />
            </Field>
            <Field label="Category"><Select value={f.category} disabled={approved} onChange={(e) => set('category', e.target.value)} options={[{ value: 'MARKETING', label: 'Marketing' }, { value: 'UTILITY', label: 'Utility (orders, updates)' }, { value: 'AUTHENTICATION', label: 'Authentication' }]} /></Field>
            <Field label="Language"><Select value={f.language} disabled={!!editing} onChange={(e) => set('language', e.target.value)} options={LANGS.some((l) => l.value === f.language) ? LANGS : [...LANGS, { value: f.language, label: f.language }]} /></Field>
          </section>

          <section className="space-y-2">
            <p className="text-[14px] font-semibold">{tr('Header')} <span className="text-ink-3 font-normal">· {tr('optional')}</span></p>
            <div className="flex flex-wrap gap-1.5">
              {[['NONE', 'None'], ['TEXT', 'Text'], ['IMAGE', 'Image'], ['VIDEO', 'Video'], ['DOCUMENT', 'Document']].map(([v, l]) => (
                <button key={v} type="button" onClick={() => set('headerFormat', v)} className={cx('px-3 h-8 rounded-md border text-[13px]', f.headerFormat === v ? 'bg-ink text-white border-ink' : 'border-line hover:bg-paper')}>{tr(l)}</button>
              ))}
            </div>
            {f.headerFormat === 'TEXT' && (
              <div className="grid sm:grid-cols-[1fr_180px] gap-2">
                <Input dir="auto" maxLength={60} placeholder={tr('Header text')} value={f.headerText} onChange={(e) => set('headerText', e.target.value)} />
                {headerVars > 0 && <Input placeholder={tr('Example for {v}', { v: '{{1}}' })} value={f.headerExample} onChange={(e) => set('headerExample', e.target.value)} />}
              </div>
            )}
            {f.headerFormat === 'TEXT' && !headerVars && <button type="button" className="text-[13px] text-signal-deep font-medium" onClick={() => set('headerText', `${f.headerText}{{1}}`)}>{tr('+ Add variable')}</button>}
            {['IMAGE', 'VIDEO', 'DOCUMENT'].includes(f.headerFormat) && <p className="text-[12px] text-ink-3">{tr('You choose the actual file each time you send the template.')}</p>}
          </section>

          <section>
            <Field label="Body" hint="Use {{1}}, {{2}} for personal details like the customer's name">
              <Textarea rows={6} dir="auto" maxLength={1024} value={f.body} onChange={(e) => set('body', e.target.value)} />
              <div className="flex items-center justify-between mt-1">
                <button type="button" className="text-[13px] text-signal-deep font-medium" onClick={() => set('body', `${f.body}{{${vars + 1}}}`)}>{tr('+ Add variable')}</button>
                <span className="text-[12px] text-ink-3 tabular-nums">{f.body.length}/1024</span>
              </div>
            </Field>
            {vars > 0 && (
              <div className="grid sm:grid-cols-2 gap-3 mt-1">
                {Array.from({ length: vars }, (_, i) => (
                  <Field key={i} label={tr('Example for {v}', { v: `{{${i + 1}}}` })} hint="Meta reviewers see this">
                    <Input value={f.examples[i] || ''} onChange={(e) => { const ex = [...f.examples]; ex[i] = e.target.value; set('examples', ex); }} />
                  </Field>
                ))}
              </div>
            )}
          </section>

          <Field label="Footer (optional)"><Input dir="auto" maxLength={60} value={f.footer} placeholder={tr('Reply STOP to unsubscribe')} onChange={(e) => set('footer', e.target.value)} /></Field>

          <section className="space-y-2">
            <p className="text-[14px] font-semibold">{tr('Buttons')} <span className="text-ink-3 font-normal">· {tr('optional, up to 10')}</span></p>
            {f.buttons.map((b, i) => (
              <div key={i} className="rounded-md border border-line p-2.5 space-y-2">
                <div className="flex gap-2">
                  <Select className="!w-48 shrink-0" value={b.type} onChange={(e) => setButton(i, { type: e.target.value })}
                    options={BUTTON_TYPES.map((t) => ({ value: t.value, label: tr(t.label), disabled: t.value !== b.type && countOf(t.value) >= t.max }))} />
                  {b.type !== 'COPY_CODE'
                    ? <Input dir="auto" placeholder={tr('Button text')} maxLength={25} value={b.text} onChange={(e) => setButton(i, { text: e.target.value })} />
                    : <Input placeholder={tr('Offer code, e.g. EID25')} maxLength={15} value={b.code || ''} onChange={(e) => setButton(i, { code: e.target.value.toUpperCase().replace(/\s/g, '') })} />}
                  <IconButton icon="trash" label="Remove button" onClick={() => set('buttons', f.buttons.filter((_, j) => j !== i))} />
                </div>
                {b.type === 'URL' && (
                  <div className="grid sm:grid-cols-[1fr_160px] gap-2">
                    <Input dir="ltr" placeholder="https://yourshop.com/orders/{{1}}" value={b.url || ''} onChange={(e) => setButton(i, { url: e.target.value.trim() })} />
                    {b.url?.includes('{{1}}') ? <Input dir="ltr" placeholder={tr('Example: 1042')} value={b.sample || ''} onChange={(e) => setButton(i, { sample: e.target.value })} /> : <button type="button" className="text-[12.5px] text-signal-deep font-medium text-start" onClick={() => setButton(i, { url: `${(b.url || 'https://').replace(/\/?$/, '/')}{{1}}` })}>{tr('+ Make it a personal link')}</button>}
                  </div>
                )}
                {b.type === 'PHONE_NUMBER' && <Input dir="ltr" placeholder="+96550000000" value={b.phone || ''} onChange={(e) => setButton(i, { phone: e.target.value })} />}
              </div>
            ))}
            {f.buttons.length < 10 && (
              <div className="flex flex-wrap gap-1.5">
                {BUTTON_TYPES.filter((t) => countOf(t.value) < t.max).map((t) => (
                  <Button key={t.value} size="sm" icon="plus" onClick={() => set('buttons', [...f.buttons, { type: t.value, text: '', ...(t.value === 'URL' ? { url: '' } : {}), ...(t.value === 'PHONE_NUMBER' ? { phone: '' } : {}) }])}>{tr(t.label)}</Button>
                ))}
              </div>
            )}
          </section>
        </div>
        <div className="md:sticky md:top-0 self-start">
          <p className="text-[13px] font-medium mb-1.5">{tr('Preview')}</p>
          <TemplatePreview template={{ components }} />
          <p className="text-ink-3 text-[12px] mt-3">{tr('Meta usually reviews templates within minutes, sometimes up to 24 hours. Marketing templates are charged at a higher WhatsApp rate than utility ones.')}</p>
        </div>
      </div>
    </Modal>
  );
}

// ---------- template library (browse ready-made templates, like Meta's Template Library) ----------
const LIB_LANGS = [{ value: '', label: 'All languages' }, { value: 'en', label: 'English' }, { value: 'ar', label: 'Arabic' }];

function TemplateLibrary({ onUse, onCustomize, mine = [] }) {
  const tr = useT();
  const { lang } = useLang();
  const [search, setSearch] = useState('');
  const [dq, setDq] = useState('');
  const [topic, setTopic] = useState('');
  const [language, setLanguage] = useState(lang === 'ar' ? 'ar' : '');
  useEffect(() => { const t = setTimeout(() => setDq(search), 300); return () => clearTimeout(t); }, [search]);
  const qs = new URLSearchParams({ ...(dq && { search: dq }), ...(topic && { topic }), ...(language && { language }) }).toString();
  const { data, loading } = useApi(`/api/app/templates/library${qs ? `?${qs}` : ''}`);
  const topicName = (id) => { const t = data?.topics?.find((x) => x.id === id); return t ? (lang === 'ar' ? t.ar : t.en) : id ? id.replace(/_/g, ' ').toLowerCase() : ''; };
  return (
    <>
      <div className="bg-white border border-line rounded-lg p-3 mb-4 space-y-3">
        <div className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Icon name="search" size={16} className="absolute start-2.5 top-1/2 -translate-y-1/2 text-ink-3" />
            <input className="field ps-8" placeholder={tr('Search templates, e.g. delivery, payment, appointment')} value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Select className="!w-44" value={language} onChange={(e) => setLanguage(e.target.value)} options={LIB_LANGS.map((l) => ({ ...l, label: tr(l.label) }))} />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[{ id: '' }, ...(data?.topics || [])].map((t) => (
            <button key={t.id || 'all'} onClick={() => setTopic(t.id)} className={cx('px-3 h-8 rounded-full text-[13px] border', topic === t.id ? 'bg-ink text-white border-ink' : 'border-line text-ink-2 hover:bg-paper')}>
              {t.id ? (lang === 'ar' ? t.ar : t.en) : tr('All topics')}
            </button>
          ))}
        </div>
      </div>
      {data?.source && (
        <p className="text-[13px] text-ink-3 mb-3 flex items-center gap-1.5">
          <Icon name="sparkle" size={14} />
          {data.source === 'meta'
            ? tr("From Meta's template library. Utility templates used as they are are usually approved right away.")
            : tr('Ready-made templates you can use as they are or edit. They are sent to Meta for review like any new template.')}
        </p>
      )}
      {data?.notice && <p className="text-[13px] text-warn mb-3">{tr(data.notice)}</p>}
      {loading && !data ? <Loading /> : !data?.items?.length ? (
        <div className="bg-white border border-line rounded-lg"><Empty icon="search" title={tr('No templates match')} body="Try another word or topic." /></div>
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {data.items.map((t) => (
            <article key={`${t.source}-${t.name}-${t.language}`} className="bg-white border border-line rounded-lg flex flex-col">
              <div className="px-4 pt-3 pb-2">
                <p className="font-semibold truncate font-mono text-[13px]">{t.name}</p>
                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                  <Badge tone={t.category === 'MARKETING' ? 'amber' : 'blue'}>{tr(t.category.charAt(0) + t.category.slice(1).toLowerCase())}</Badge>
                  {t.topic && <Badge>{topicName(t.topic)}</Badge>}
                  <span className="text-ink-3 text-[12px]">{t.language}</span>
                  {t.source === 'meta' && <Badge tone="green">Meta</Badge>}
                  {mine.some((m) => m.name === t.name.replace(/_\d+$/, '') && m.language === t.language) && <Badge tone="green">{tr('Added')}</Badge>}
                </div>
              </div>
              <div className="px-4 pb-3 flex-1"><TemplatePreview template={t} compact /></div>
              <div className="px-4 pb-4 flex gap-2">
                <Button variant="primary" size="sm" className="flex-1" onClick={() => onUse(t)}>{tr('Use template')}</Button>
                {t.source !== 'meta' && <Button size="sm" icon="edit" onClick={() => onCustomize(t)}>{tr('Edit first')}</Button>}
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}

function UseLibraryTemplate({ item, onClose, onDone, onCustomize, mine = [] }) {
  const tr = useT();
  const [name, setName] = useState('');
  const [inputs, setInputs] = useState([]);
  const [run, busy] = useAction();
  useEffect(() => {
    if (!item) return;
    const base = item.name.replace(/_\d+$/, '');
    const taken = (n) => mine.some((m) => m.name === n && m.language === item.language);
    let n = base; let i = 2;
    while (taken(n)) n = `${base}_${i++}`;
    setName(n); setInputs((item.buttons || []).map(() => ({})));
  }, [item]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!item) return null;
  const needs = (item.buttons || []).map((b, i) => ({ b, i })).filter(({ b }) => b.type === 'URL' || b.type === 'PHONE_NUMBER');
  const preview = { components: (item.components || []).map((c) => (c.type !== 'BUTTONS' ? c : { ...c, buttons: c.buttons.map((b, i) => ({ ...b, ...(inputs[i]?.url ? { url: inputs[i].url } : {}) })) })) };
  const submit = () => run(async () => {
    const t = await post('/api/app/templates/library/use', { source: item.source, libraryName: item.name, language: item.language, name, buttonInputs: inputs });
    onDone(t);
  }, item.source === 'meta' ? 'Template added' : 'Template submitted to WhatsApp for review');
  return (
    <Modal open={!!item} onClose={onClose} title={tr('Use this template')} width={760}
      footer={<>
        {item.source !== 'meta' && <Button className="me-auto" icon="edit" onClick={() => onCustomize(item)}>{tr('Edit first')}</Button>}
        <Button onClick={onClose}>{tr('Cancel')}</Button>
        <Button variant="primary" loading={busy} disabled={!name || needs.some(({ b, i }) => !(b.type === 'URL' ? inputs[i]?.url : inputs[i]?.phone_number))} onClick={submit}>{item.source === 'meta' ? tr('Add template') : tr('Submit for review')}</Button>
      </>}>
      <div className="grid md:grid-cols-[1fr_320px] gap-6">
        <div className="space-y-1">
          <Field label="Template name" hint="Lowercase and underscores"><Input dir="ltr" value={name} onChange={(e) => setName(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'))} /></Field>
          {needs.map(({ b, i }) => (
            <Field key={i} label={b.type === 'URL' ? tr('Website link for "{text}"', { text: b.text }) : tr('Phone number for "{text}"', { text: b.text })}
              hint={b.type === 'URL' ? tr('Add {{1}} at the end if each customer gets their own link, e.g. https://yourshop.com/orders/{{1}}') : tr('With country code, e.g. +96550000000')}>
              <Input dir="ltr" placeholder={b.type === 'URL' ? 'https://' : '+965'} value={(b.type === 'URL' ? inputs[i]?.url : inputs[i]?.phone_number) || ''}
                onChange={(e) => { const x = [...inputs]; x[i] = b.type === 'URL' ? { url: e.target.value } : { phone_number: e.target.value }; setInputs(x); }} />
            </Field>
          ))}
          <p className="text-[13px] text-ink-3 pt-1">{item.source === 'meta'
            ? tr("Meta's library text can't be changed, only the details above. Fill the {{1}} values when you send it.")
            : tr('You fill the {{1}}, {{2}} values with customer details when you send it in a campaign or chat.')}</p>
        </div>
        <div><p className="text-[13px] font-medium mb-1.5">{tr('Preview')}</p><TemplatePreview template={preview} /></div>
      </div>
    </Modal>
  );
}

export default function Templates() {
  const tr = useT();
  const { data, loading, reload } = useApi('/api/app/templates');
  const [open, setOpen] = useState(false);
  const [initial, setInitial] = useState(null);
  const [tab, setTab] = useState('mine');
  const [using, setUsing] = useState(null);
  const [filter, setFilter] = useState('ALL');
  const [editing, setEditing] = useState(null);
  const create = (item = null) => { setUsing(null); setEditing(null); setInitial(item); setOpen(true); };
  const edit = (t) => { setInitial(null); setEditing(t); setOpen(true); };
  const [toDelete, setToDelete] = useState(null);
  const [run, busy] = useAction();
  const rows = (data || []).filter((t) => filter === 'ALL' || t.status === filter);

  return (
    <>
      <PageHeader title={tr('Templates')} subtitle="Pre-approved messages for campaigns, order updates and restarting conversations after 24 hours."
        actions={<>
          <Button icon="refresh" loading={busy} onClick={() => run(async () => { const r = await post('/api/app/templates/sync'); await reload(); return r; }, 'Synced with WhatsApp')}>{tr('Sync from WhatsApp')}</Button>
          <Button variant="primary" icon="plus" onClick={() => create()}>{tr('New template')}</Button>
        </>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'mine', label: 'My templates', count: data?.length }, { value: 'library', label: 'Template library' }]} />
      {tab === 'library' ? <TemplateLibrary onUse={setUsing} onCustomize={create} mine={data || []} /> : <>
      <div className="flex gap-1 mb-4">
        {['ALL', 'APPROVED', 'PENDING', 'REJECTED'].map((s) => (
          <button key={s} onClick={() => setFilter(s)} className={cx('px-3 py-1 rounded-md text-[13px] font-medium', filter === s ? 'bg-ink text-white' : 'text-ink-3 hover:bg-white')}>
            {tr(s === 'ALL' ? 'All' : s.charAt(0) + s.slice(1).toLowerCase())}
          </button>
        ))}
      </div>
      {loading ? <Loading /> : !rows.length ? (
        <div className="bg-white border border-line rounded-lg"><Empty icon="file" title={tr('No templates yet')} body="Create one here, or sync templates you already made in WhatsApp Manager." action={<div className="flex flex-wrap justify-center gap-2"><Button icon="search" onClick={() => setTab('library')}>{tr('Browse the template library')}</Button><Button variant="primary" icon="plus" onClick={() => create()}>{tr('New template')}</Button></div>} /></div>
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {rows.map((t) => (
            <article key={t.id} className="bg-white border border-line rounded-lg flex flex-col">
              <div className="px-4 pt-3 pb-2 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold truncate font-mono text-[13px]">{t.name}</p>
                  <p className="text-ink-3 text-[12px] mt-0.5">{tr(t.category.charAt(0) + t.category.slice(1).toLowerCase())} · {t.language}</p>
                </div>
                <div className="flex items-center gap-1">
                  <StatusBadge status={t.status} />
                  {['APPROVED', 'REJECTED', 'PAUSED'].includes(String(t.status).toUpperCase()) && <IconButton icon="edit" label="Edit template" onClick={() => edit(t)} />}
                  <IconButton icon="trash" label="Delete template" onClick={() => setToDelete(t)} />
                </div>
              </div>
              <div className="px-4 pb-4 flex-1"><TemplatePreview template={t} compact /></div>
              {t.rejected_reason && <p className="px-4 pb-3 text-danger text-[12px]">{tr('Rejected:')} {t.rejected_reason}</p>}
            </article>
          ))}
        </div>
      )}
      </>}
      <UseLibraryTemplate mine={data || []} item={using} onClose={() => setUsing(null)} onCustomize={create} onDone={() => { setUsing(null); setTab('mine'); reload(); }} />
      <TemplateEditor open={open} initial={initial} editing={editing} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); setTab('mine'); reload(); }} />
      <Confirm open={!!toDelete} title={tr('Delete template?')} body={tr('"{name}" will also be deleted from WhatsApp. Campaigns already sent are not affected.', { name: toDelete?.name })}
        busy={busy} onClose={() => setToDelete(null)} onConfirm={() => run(async () => { await del(`/api/app/templates/${toDelete.id}`); setToDelete(null); reload(); }, 'Template deleted')} />
    </>
  );
}
