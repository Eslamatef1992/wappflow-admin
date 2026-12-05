// Website live chat ("Talk to sales"): visitors write from wappflow.online, the platform admin replies here.
import { useEffect, useRef, useState } from 'react';
import { del, get, post, useApi } from '../../lib/api.js';
import { useRealtime } from '../../lib/session.jsx';
import { Badge, Button, Confirm, Empty, Loading, PageHeader, cx, useAction } from '../../components/ui.jsx';
import { Icon } from '../../components/icons.jsx';
import { ago, dateTime, isRtl, time } from '../../lib/format.js';
import { useT } from '../../lib/i18n.jsx';

const waLink = (contact) => {
  const digits = String(contact || '').replace(/\D/g, '');
  return !String(contact || '').includes('@') && digits.length >= 8 ? `https://wa.me/${digits}` : null;
};

function ping() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.frequency.value = 880; g.gain.setValueAtTime(0.08, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
    o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.35);
  } catch { /* ignore */ }
}

export default function LiveChat() {
  const tr = useT();
  const [filter, setFilter] = useState('open');
  const list = useApi(`/api/admin/chats?status=${filter}`);
  const [selected, setSelected] = useState(() => +new URLSearchParams(window.location.search).get('id') || null);
  const [thread, setThread] = useState(null);
  const [text, setText] = useState('');
  const [toDelete, setToDelete] = useState(false);
  const [run, busy] = useAction();
  const bottom = useRef(null);

  const openChat = async (id) => { setSelected(id); setThread(await get(`/api/admin/chats/${id}`)); list.reload(); };
  useEffect(() => { if (selected) openChat(selected); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }); }, [thread?.messages?.length]);

  useRealtime((event, d) => {
    if (event === 'chat.message') {
      if (d.message.sender === 'visitor') ping();
      if (d.chatId === selected) {
        setThread((t) => (t && !t.messages.some((m) => m.id === d.message.id) ? { ...t, messages: [...t.messages, d.message] } : t));
        if (d.message.sender === 'visitor') get(`/api/admin/chats/${selected}`).catch(() => {}); // keeps it marked read
      }
      list.reload();
    }
    if (event === 'chat.status') list.reload();
  });

  const send = () => run(async () => {
    const body = text.trim();
    if (!body) return;
    const m = await post(`/api/admin/chats/${selected}/messages`, { body });
    setText('');
    setThread((t) => (t.messages.some((x) => x.id === m.id) ? t : { ...t, chat: { ...t.chat, status: 'open' }, messages: [...t.messages, m] }));
  });
  const setStatus = (status) => run(async () => { await post(`/api/admin/chats/${selected}/status`, { status }); setThread((t) => ({ ...t, chat: { ...t.chat, status } })); list.reload(); });
  const chat = thread?.chat;
  const wa = waLink(chat?.contact);

  return (
    <>
      <PageHeader title={tr('Live chat')} subtitle="Messages from visitors who click “Talk to sales” on your website. They see your replies in the chat box on the site." />
      <div className="bg-white border border-line rounded-lg grid md:grid-cols-[320px_1fr] min-h-[560px] overflow-hidden">
        <aside className={cx('border-e border-line flex flex-col min-h-0', selected && 'hidden md:flex')}>
          <div className="flex gap-1 p-2 border-b border-line">
            {[['open', 'Open'], ['closed', 'Closed'], ['', 'All']].map(([v, l]) => (
              <button key={v || 'all'} onClick={() => setFilter(v)} className={cx('px-3 py-1 rounded-md text-[13px] font-medium', filter === v ? 'bg-ink text-white' : 'text-ink-3 hover:bg-paper')}>{tr(l)}</button>
            ))}
          </div>
          <div className="flex-1 overflow-y-auto max-h-[640px]">
            {!list.data ? <Loading /> : !list.data.data.length ? (
              <p className="p-6 text-center text-[13px] text-ink-3">{tr(filter === 'open' ? 'No open chats. New messages from the website appear here.' : 'No chats.')}</p>
            ) : list.data.data.map((c) => (
              <button key={c.id} onClick={() => openChat(c.id)} className={cx('w-full text-start px-3 py-3 border-b border-line hover:bg-paper', selected === c.id && 'bg-paper')}>
                <div className="flex items-center gap-2">
                  <p className={cx('flex-1 truncate', c.unread ? 'font-semibold' : 'font-medium')}>{c.name}</p>
                  <span className="text-[12px] text-ink-3 shrink-0">{ago(c.last_message_at)}</span>
                </div>
                <div className="flex items-center gap-2 mt-0.5">
                  <p className={cx('flex-1 truncate text-[13px]', c.unread ? 'text-ink' : 'text-ink-3')} dir="auto">{c.last?.sender === 'admin' ? `${tr('You')}: ` : ''}{c.last?.body}</p>
                  {c.unread > 0 && <span className="min-w-5 h-5 px-1.5 rounded-full bg-signal text-white text-[11px] font-semibold grid place-items-center">{c.unread}</span>}
                </div>
              </button>
            ))}
          </div>
        </aside>
        <section className={cx('flex flex-col min-h-0', !selected && 'hidden md:flex')}>
          {!selected ? (
            <div className="flex-1 grid place-items-center"><Empty icon="chat" title={tr('Choose a chat')} body="Pick a conversation on the left to read and reply." /></div>
          ) : !thread ? <Loading /> : (
            <>
              <header className="px-4 py-3 border-b border-line flex flex-wrap items-center gap-3">
                <button className="md:hidden text-ink-3" onClick={() => { setSelected(null); setThread(null); }} aria-label={tr('Back')}><Icon name="arrowLeft" size={18} /></button>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold truncate">{chat.name} <Badge tone={chat.status === 'open' ? 'green' : 'gray'}>{tr(chat.status === 'open' ? 'Open' : 'Closed')}</Badge></p>
                  <p className="text-[12px] text-ink-3 truncate" dir="ltr">{[chat.contact, chat.lang === 'ar' ? 'العربية' : 'English', chat.page].filter(Boolean).join(' · ')}</p>
                </div>
                {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border border-line text-[13px] font-medium hover:border-ink-3"><Icon name="phone" size={15} />WhatsApp</a>}
                {chat.contact?.includes('@') && <a href={`mailto:${chat.contact}`} className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border border-line text-[13px] font-medium hover:border-ink-3"><Icon name="send" size={15} />{tr('Email')}</a>}
                {chat.status === 'open'
                  ? <Button size="sm" icon="check" loading={busy} onClick={() => setStatus('closed')}>{tr('Close chat')}</Button>
                  : <Button size="sm" loading={busy} onClick={() => setStatus('open')}>{tr('Reopen')}</Button>}
                <Button size="sm" variant="ghost" icon="trash" onClick={() => setToDelete(true)} aria-label={tr('Delete chat')} />
              </header>
              <div className="flex-1 overflow-y-auto chat-ground p-4 space-y-2 max-h-[520px] min-h-[320px]">
                <p className="text-center text-[12px] text-ink-3 mb-2">{tr('Started {date}', { date: dateTime(chat.created_at) })}</p>
                {thread.messages.map((m) => (
                  <div key={m.id} className={cx('flex', m.sender === 'admin' ? 'justify-end' : 'justify-start')}>
                    <div className={cx('max-w-[75%] rounded-xl px-3 py-2 shadow-[0_1px_0_rgba(0,0,0,.06)]', m.sender === 'admin' ? 'bg-[#d9fdd3] rounded-tr-sm' : 'bg-white rounded-tl-sm')}>
                      <p className={cx('whitespace-pre-wrap text-[14px]', isRtl(m.body) && 'text-right')} dir="auto">{m.body}</p>
                      <p className="text-[11px] text-ink-3 text-end mt-0.5">{time(m.created_at)}</p>
                    </div>
                  </div>
                ))}
                {chat.visitor_seen_at && thread.messages.at(-1)?.sender === 'admin' && chat.visitor_seen_at > thread.messages.at(-1).created_at && <p className="text-end text-[11px] text-ink-3">{tr('Seen')}</p>}
                <div ref={bottom} />
              </div>
              <form className="border-t border-line p-3 flex gap-2 items-end" onSubmit={(e) => { e.preventDefault(); send(); }}>
                <textarea className="field flex-1 resize-none min-h-[42px] max-h-40" rows={2} dir="auto" placeholder={tr('Write a reply… (Enter to send, Shift+Enter for a new line)')}
                  value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
                <Button type="submit" variant="primary" icon="send" loading={busy} disabled={!text.trim()}>{tr('Send')}</Button>
              </form>
            </>
          )}
        </section>
      </div>
      <Confirm open={toDelete} title={tr('Delete this chat?')} body={tr('The conversation is removed for good.')} busy={busy} onClose={() => setToDelete(false)}
        onConfirm={() => run(async () => { await del(`/api/admin/chats/${selected}`); setToDelete(false); setSelected(null); setThread(null); list.reload(); })} />
    </>
  );
}
