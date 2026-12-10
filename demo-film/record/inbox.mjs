/**
 * "Her inbox": a clean mail-app view of the REAL emails BankSphere sent to one person (read from Mailpit's
 * API), so the film shows exactly the message the customer receives, without the developer mail catcher's
 * shared inbox around it.
 */
import { CURSOR_SCRIPT, sleep } from './lib.mjs';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function ago(iso) {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 1) return 'now';
  if (m < 60) return `${m} min`;
  return new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
}

export async function showInbox(persona, mailpit, to, subject, ownerName) {
  let list = [];
  for (let i = 0; i < 80; i++) {
    const res = await (await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}&limit=20`)).json();
    list = res.messages ?? [];
    if (list.some((m) => subject.test(m.Subject))) break;
    await sleep(750);
  }
  const open = list.find((m) => subject.test(m.Subject));
  if (!open) throw new Error(`no email to ${to} matching ${subject}`);
  const full = await (await fetch(`${mailpit}/api/v1/message/${open.ID}`)).json();
  const initials = ownerName.split(' ').map((w) => w[0]).join('').slice(0, 2);
  const rows = list.slice(0, 7).map((m) => `
      <div class="row ${m.ID === open.ID ? 'active' : ''} ${m.Read || m.ID === open.ID ? '' : 'unread'}">
        <div class="dot"></div>
        <div class="who"><b>BankSphere</b><span>${esc(ago(m.Created))}</span></div>
        <div class="subj">${esc(m.Subject)}</div>
        <div class="snip">${esc((m.Snippet || '').slice(0, 90))}</div>
      </div>`).join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    *{box-sizing:border-box} body{margin:0;font:14px/1.45 "Segoe UI",Inter,system-ui,sans-serif;color:#1d1d1f;background:#f5f5f7;height:100vh;display:flex;flex-direction:column}
    header{height:58px;display:flex;align-items:center;gap:14px;padding:0 22px;background:#fff;border-bottom:1px solid #e3e3e8}
    header .logo{font-weight:600;font-size:17px;letter-spacing:-.01em;display:flex;align-items:center;gap:9px}
    header .logo i{width:26px;height:20px;border-radius:5px;background:linear-gradient(135deg,#3399ff,#0066cc);display:inline-block;position:relative}
    header .logo i:after{content:"";position:absolute;left:5px;right:5px;top:5px;height:7px;border-left:2px solid #fff;border-right:2px solid #fff;border-top:2px solid #fff;transform:skewY(0);border-radius:2px 2px 0 0;clip-path:polygon(0 0,100% 0,50% 100%)}
    header .search{flex:1;max-width:520px;margin-left:40px;height:36px;border-radius:10px;background:#eeeef0;color:#8a8a8f;display:flex;align-items:center;padding:0 14px}
    header .me{margin-left:auto;display:flex;align-items:center;gap:10px;color:#6c6c71}
    header .me b{width:34px;height:34px;border-radius:50%;background:#1d1d1f;color:#fff;display:grid;place-items:center;font-size:13px}
    main{flex:1;display:flex;min-height:0}
    nav{width:200px;padding:18px 12px;color:#6c6c71}
    nav div{padding:8px 12px;border-radius:8px;display:flex;justify-content:space-between}
    nav .on{background:#e8f0fb;color:#0066cc;font-weight:600}
    .list{width:380px;background:#fff;border-left:1px solid #e3e3e8;border-right:1px solid #e3e3e8;overflow:hidden}
    .list h2{margin:0;padding:18px 20px 12px;font-size:20px;letter-spacing:-.02em}
    .row{position:relative;padding:12px 20px 12px 30px;border-top:1px solid #f0f0f2}
    .row.active{background:#eaf2fc}
    .row .dot{position:absolute;left:12px;top:19px;width:8px;height:8px;border-radius:50%}
    .row.unread .dot{background:#0066cc}
    .who{display:flex;justify-content:space-between}.who span{color:#8a8a8f;font-size:12.5px}
    .subj{font-weight:600;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .snip{color:#6c6c71;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .read{flex:1;display:flex;flex-direction:column;background:#fff;min-width:0}
    .meta{padding:22px 30px 16px;border-bottom:1px solid #eee}
    .meta h1{margin:0 0 12px;font-size:22px;letter-spacing:-.02em}
    .from{display:flex;align-items:center;gap:12px}.from b.av{width:40px;height:40px;border-radius:50%;background:#1d1d1f;color:#fff;display:grid;place-items:center}
    .from small{display:block;color:#8a8a8f}
    iframe{flex:1;border:0;width:100%}
  </style></head><body>
    <header><div class="logo"><i></i>Mail</div><div class="search">Search mail</div><div class="me">${esc(to)}<b>${esc(initials)}</b></div></header>
    <main>
      <nav><div class="on">Inbox <span>${list.filter((m) => !m.Read).length || ''}</span></div><div>Starred</div><div>Sent</div><div>Drafts</div><div>Archive</div></nav>
      <section class="list"><h2>Inbox</h2>${rows}</section>
      <section class="read">
        <div class="meta"><h1>${esc(full.Subject)}</h1>
          <div class="from"><b class="av">B</b><div><b>BankSphere</b> &lt;${esc(full.From?.Address ?? 'no-reply')}&gt;<small>to ${esc(to)} · ${esc(ago(full.Date))}</small></div></div>
        </div>
        <iframe id="mail" srcdoc="${esc(full.HTML || `<pre>${esc(full.Text)}</pre>`)}"></iframe>
      </section>
    </main></body></html>`;
  await persona.page.setContent(html, { waitUntil: 'load' });
  await persona.page.evaluate(CURSOR_SCRIPT);
  await sleep(300);
  const text = full.Text ?? '';
  return {
    text,
    /** The call-to-action link inside the email */
    link: (pattern) => persona.page.frameLocator('#mail').getByRole('link').filter({ hasText: pattern }).first(),
  };
}
