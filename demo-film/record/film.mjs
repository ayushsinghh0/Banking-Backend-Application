#!/usr/bin/env node
/**
 * Films every screen scene of the demo against the seeded local stack (demo-film/seed), beat by beat.
 *
 *   node demo-film/record/film.mjs            # whole film, in story order
 *   node demo-film/record/film.mjs --from sphere   # resume from a scene (needs the earlier state to exist)
 *
 * Writes frames + meta per beat to demo-film/.state/frames/<beat>/ (encode with record/encode.mjs).
 */
import fs from 'node:fs';
import path from 'node:path';
import { Persona, beat, chromium, FILM, REPO, sleep } from './lib.mjs';
import { showInbox } from './inbox.mjs';
import { createKit } from '../../backend/scripts/lib/e2e-kit.mjs';

const BASE = 'http://localhost:8080';
const MAILPIT = 'http://localhost:8025';
const STATE = path.join(FILM, '.state');
const demo = JSON.parse(fs.readFileSync(path.join(STATE, 'demo.json'), 'utf8'));
const runFile = path.join(STATE, 'film-run.json');
const run = fs.existsSync(runFile) ? JSON.parse(fs.readFileSync(runFile, 'utf8')) : {};
const saveRun = () => fs.writeFileSync(runFile, JSON.stringify(run, null, 2));
const kit = createKit({ gateway: BASE, mailpit: MAILPIT, stateFile: path.join(STATE, 'kit.json') });

const PASSWORD = demo.password;
const ANANYA = { email: process.env.ANANYA_EMAIL || 'ananya.sharma@gmail.com', name: 'Ananya Sharma', password: 'Sunflower-Monsoon-42', newPassword: 'Banyan-Tree-Lantern-77' };
const staffEmail = (n) => demo.staff[n]?.email ?? demo.admins.find((a) => a.email.startsWith(n))?.email;
const secretOf = (email) => demo.admins.find((a) => a.email === email)?.secret ?? Object.values(demo.staff).find((s) => s.email === email)?.secret ?? demo.customers[email]?.secret ?? run.secrets?.[email];
const aarav = demo.customers['aarav.mehta@gmail.com'];

const args = process.argv.slice(2);
const from = args.includes('--from') ? args[args.indexOf('--from') + 1] : null;
const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null;

const dialog = (page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));

async function signIn(p, email, password = PASSWORD) {
  const { page } = p;
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  const twoFactor = page.getByRole('heading', { name: 'Two-factor verification' });
  const nav = page.getByRole('navigation', { name: 'Main' }).first();
  await twoFactor.or(nav).waitFor({ timeout: 30_000 });
  if (await twoFactor.isVisible()) {
    await page.getByLabel('Authenticator code').fill(await kit.freshTotp(secretOf(email)));
    await page.getByRole('button', { name: 'Verify' }).click();
  }
  await nav.waitFor({ timeout: 30_000 });
}

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

async function emailLink(to, subject, pathname) {
  const mail = await kit.waitForEmail(to, subject, { timeoutMs: 60_000 });
  if (!mail) throw new Error(`no email to ${to} matching ${subject}`);
  const m = new RegExp(`https?://[^\\s"']+(${escapeRegExp(pathname)}#token=[A-Za-z0-9_%-]+)`).exec(mail.text);
  return { id: mail.id, path: decodeURIComponent(m[1]) };
}

/** Shows a message in Mailpit's reader (her "inbox"), filtered to one recipient */
async function openInbox(p, to, subject) {
  const mail = await kit.waitForEmail(to, subject, { timeoutMs: 60_000 });
  await p.page.goto(`${MAILPIT}/view/${mail.id}`);
  await p.page.waitForLoadState('networkidle').catch(() => {});
  await sleep(600);
  return mail;
}

// ------------------------------------------------------------------------------------------------ scenes
const S = {};

S.register = async ({ ananya }) => {
  await ananya.page.goto('/login');
  await ananya.page.getByRole('heading', { name: 'Welcome back' }).waitFor();
  await beat(ananya, 'register-1', async (p) => {
    await sleep(900);
    await p.click(p.page.getByRole('link', { name: /open an account/i }));
    await p.page.getByLabel('Email').waitFor();
  });
  await beat(ananya, 'register-2', async (p) => {
    await p.type(p.page.getByLabel('Email'), ANANYA.email);
    await p.type(p.page.getByLabel('Password', { exact: true }), ANANYA.password, { delay: 70 });
    await p.type(p.page.getByLabel('Confirm password'), ANANYA.password, { delay: 60 });
  });
  await beat(ananya, 'register-3', async (p) => {
    await p.click(p.page.getByRole('button', { name: 'Create account' }));
    await p.page.getByRole('heading', { name: 'Check your email' }).waitFor();
    p.mark('focus', await p.page.getByRole('heading', { name: 'Check your email' }).boundingBox());
  });
};

S.verify = async ({ inbox }) => {
  const link = await emailLink(ANANYA.email, /Verify your BankSphere email/, '/verify-email');
  const mail = await showInbox(inbox, MAILPIT, ANANYA.email, /Verify your BankSphere email/, ANANYA.name);
  await beat(inbox, 'verify-1', async (p) => {
    await sleep(600);
    await p.hover(mail.link(/verify/i));
  });
  await beat(inbox, 'verify-2', async (p) => {
    await p.fakeClick(await mail.link(/verify/i).boundingBox());
    await p.page.goto(`${BASE}${link.path}`);
    const ok = p.page.getByRole('heading', { name: /verified/i }).first();
    await ok.waitFor({ timeout: 30_000 });
    await sleep(300);
    p.mark('focus', await ok.boundingBox());
  });
};

S.signin = async ({ ananya }) => {
  await ananya.page.goto('/login');
  await beat(ananya, 'signin-1', async (p) => {
    await p.type(p.page.getByLabel('Email'), ANANYA.email);
    await p.type(p.page.getByLabel('Password', { exact: true }), ANANYA.password, { delay: 60 });
    await p.click(p.page.getByRole('button', { name: 'Sign in' }));
    await p.page.getByRole('navigation', { name: 'Main' }).first().waitFor({ timeout: 30_000 });
  });
  await beat(ananya, 'signin-2', async (p) => {
    await sleep(600);
    await p.moveTo(980, 420, 1200);
  });
};

S.profile = async ({ ananya }) => {
  await beat(ananya, 'profile-1', async (p) => {
    const link = p.page.getByRole('link', { name: /complete your profile/i }).first();
    await p.hover(link);
    await sleep(900);
    await p.click(link);
    await p.page.getByLabel('Full name').waitFor();
  });
  await beat(ananya, 'profile-2', async (p) => {
    await p.type(p.page.getByLabel('Full name'), ANANYA.name);
    await p.type(p.page.getByLabel('Mobile number'), '+91 98200 41865');
    await p.click(p.page.getByLabel('Date of birth'));
    await p.page.getByLabel('Date of birth').fill('1996-08-21');
    await sleep(300);
    await p.type(p.page.getByLabel(/address/i), '14 Linking Road, Bandra West, Mumbai 400050', { delay: 35 });
  });
  await beat(ananya, 'profile-3', async (p) => {
    await p.click(p.page.getByRole('button', { name: 'Create profile' }));
    const pending = p.page.getByText('Verification in progress').first();
    await pending.waitFor({ timeout: 30_000 });
    await p.hover(pending);
  });
};

S.kyc = async ({ kavya }) => {
  await kavya.page.goto('/kyc');
  await kavya.page.getByLabel('Search').waitFor();
  await beat(kavya, 'kyc-1', async (p) => {
    await sleep(500);
    await p.type(p.page.getByLabel('Search'), ANANYA.name);
    await p.page.getByText(ANANYA.name).first().waitFor();
    await p.hover(p.page.getByText(ANANYA.name).first());
  });
  await beat(kavya, 'kyc-2', async (p) => {
    await p.click(p.page.getByText(ANANYA.name).first());
    await p.page.waitForURL(/\/customers\/[0-9a-f-]{36}$/);
    await sleep(800);
    await p.hover(p.page.getByText(/\+91|98200/).first()).catch(() => {});
    await sleep(500);
    await p.hover(p.page.getByText(/Bandra|Linking Road/).first()).catch(() => {});
  });
  await beat(kavya, 'kyc-3', async (p) => {
    await p.hover(p.page.getByRole('button', { name: 'Verify identity' }));
  });
  await beat(kavya, 'kyc-4', async (p) => {
    await p.click(p.page.getByRole('button', { name: 'Verify identity' }));
    await sleep(500);
    await p.click(dialog(p.page).getByRole('button', { name: 'Verify identity' }));
    const done = p.page.getByText('KYC verified').first();
    await done.waitFor({ timeout: 30_000 });
    await p.hover(done);
  });
};

S.accounts = async ({ ananya }) => {
  await ananya.page.goto('/profile');
  await beat(ananya, 'accounts-1', async (p) => {
    const badge = p.page.getByText(/verified/i).first();
    await badge.waitFor({ timeout: 30_000 });
    await p.hover(badge);
    await sleep(700);
    await p.click(p.page.getByRole('link', { name: /^accounts$/i }).first());
    await p.page.getByRole('button', { name: 'Open account' }).first().waitFor();
  });
  await beat(ananya, 'accounts-2', async (p) => {
    await p.click(p.page.getByRole('button', { name: 'Open account' }).first());
    const d = p.page.getByRole('dialog', { name: 'Open an account' });
    await d.waitFor();
    await sleep(500);
    await p.click(d.getByRole('button', { name: 'Open savings account' }));
    await p.page.waitForURL(/\/accounts\/[0-9a-f-]{36}$/);
  });
  await beat(ananya, 'accounts-3', async (p) => {
    const number = p.page.getByText(/^\d{4} \d{4} \d{4}$/).first();
    await number.waitFor();
    run.ananyaAccount = { id: p.page.url().split('/').pop(), number: (await number.textContent()).replace(/\s/g, '') };
    saveRun();
    await p.hover(number);
  });
};

S.float = async ({ meera, priya }) => {
  await meera.page.goto('/teller-sessions');
  await meera.page.getByRole('button', { name: 'Issue opening float' }).waitFor();
  await priya.page.goto('/teller');
  await beat(meera, 'float-1', async (p) => {
    await sleep(600);
    await p.click(p.page.getByRole('button', { name: 'Issue opening float' }));
    const d = dialog(p.page);
    await p.select(d.getByLabel('Teller'), { label: staffEmail('priya.nair') });
    await p.type(d.getByLabel('Opening float'), '50,000');
    await p.click(d.getByRole('button', { name: 'Issue float' }));
    await p.page.getByText('Float issued').first().waitFor();
  });
  await priya.page.reload();
  await priya.page.getByRole('heading', { name: 'Count your opening float' }).waitFor({ timeout: 30_000 });
  await beat(priya, 'float-2', async (p) => {
    await p.hover(p.page.getByRole('heading', { name: 'Count your opening float' }));
    await sleep(1800);
    await p.type(p.page.getByLabel('Total counted'), '50,000', { delay: 110 });
    await p.click(p.page.getByRole('button', { name: 'Accept float' }));
    await p.page.getByRole('tab', { name: 'Deposit' }).waitFor();
  });
};

async function findAtDesk(p, number, name) {
  await p.type(p.page.getByLabel('Account number'), number.replace(/(\d{4})(?=\d)/g, '$1 '), { delay: 70 });
  await p.click(p.page.getByRole('button', { name: 'Find account' }));
  await p.page.getByText(name).first().waitFor();
  await p.hover(p.page.getByText(name).first());
}

S.deposit = async ({ priya }) => {
  await beat(priya, 'deposit-1', async (p) => {
    await findAtDesk(p, run.ananyaAccount.number, ANANYA.name);
  });
  await beat(priya, 'deposit-2', async (p) => {
    await p.type(p.page.getByLabel('Amount'), '25,000', { delay: 90 });
    await p.type(p.page.getByLabel(/^Note/), 'Cash deposit — first deposit');
    await p.click(p.page.getByRole('button', { name: 'Review deposit' }));
    await sleep(900);
    await p.click(p.page.getByRole('button', { name: 'Confirm deposit' }));
  });
  await beat(priya, 'deposit-3', async (p) => {
    const done = p.page.getByRole('heading', { name: 'Deposit completed' });
    await done.waitFor();
    await p.hover(done);
  });
};

S.balance = async ({ ananya }) => {
  await ananya.page.goto('/dashboard');
  await beat(ananya, 'balance-1', async (p) => {
    const amount = p.page.getByText('₹25,000.00').first();
    await amount.waitFor({ timeout: 30_000 });
    await p.hover(amount);
  });
};

S.aarav = async ({ aaravP }) => {
  await aaravP.page.goto('/dashboard');
  await aaravP.page.getByRole('region', { name: 'Recent activity' }).waitFor();
  await beat(aaravP, 'aarav-1', async (p) => {
    await sleep(500);
    await p.moveTo(760, 330, 1100);
  });
  await beat(aaravP, 'aarav-2', async (p) => {
    await p.hover(p.page.getByText(/₹[\d,]+\.\d\d/).first());
    await sleep(500);
    await p.scroll(520, 1400);
    await sleep(400);
    await p.hover(p.page.getByRole('region', { name: 'Recent activity' }).getByText(/Rent|Salary/).first()).catch(() => {});
  });
  await beat(aaravP, 'aarav-3', async (p) => {
    await p.page.goto(`/accounts/${aarav.accounts[0].id}`);
    await p.page.getByText(/Salary credit/).first().waitFor();
    await sleep(500);
    await p.hover(p.page.getByText(/Salary credit/).first());
    await p.scroll(300, 900);
  });
};

S.addmoney = async ({ aaravP }) => {
  await aaravP.page.goto('/add-money');
  await aaravP.page.getByRole('heading', { name: 'Add money', level: 1 }).waitFor();
  await beat(aaravP, 'addmoney-1', async (p) => {
    await p.type(p.page.getByLabel('Amount', { exact: true }), '2,000', { delay: 120 });
  });
  await beat(aaravP, 'addmoney-2', async (p) => {
    await p.click(p.page.getByRole('button', { name: 'Continue' }));
    const checkout = p.page.getByRole('dialog', { name: 'Test checkout' });
    await checkout.waitFor();
    await sleep(600);
    await p.hover(checkout.getByText(/UPI/i).first()).catch(() => {});
  });
  await beat(aaravP, 'addmoney-3', async (p) => {
    const checkout = p.page.getByRole('dialog', { name: 'Test checkout' });
    await p.hover(checkout.getByText('Simulated payment — no real money moves'));
    await sleep(600);
    await p.click(checkout.getByRole('button', { name: /^Pay ₹2,000\.00/ }));
  });
  await beat(aaravP, 'addmoney-4', async (p) => {
    const done = p.page.getByRole('heading', { name: 'Money added' });
    await done.waitFor({ timeout: 30_000 });
    await p.hover(done);
  });
};

S.payees = async ({ aaravP }) => {
  // A payee is active at once only within minutes of an authenticator check: sign in fresh, off camera
  await aaravP.page.context().clearCookies();
  await signIn(aaravP, aarav.email);
  if (process.env.PAYEE_OVERRIDE) run.ananyaAccount = JSON.parse(process.env.PAYEE_OVERRIDE);
  // Navigate inside the app (a reload would restore the session without the fresh authenticator check)
  await beat(aaravP, 'payees-1', async (p) => {
    await p.click(p.page.getByRole('navigation', { name: 'Main' }).first().getByRole('link', { name: 'Payees' }));
    await p.page.getByRole('heading', { name: 'Payees', level: 1 }).waitFor();
    await p.click(p.page.getByRole('button', { name: 'Add payee' }).first());
    const d = dialog(p.page);
    await p.type(d.getByLabel('Account number'), run.ananyaAccount.number.replace(/(\d{4})(?=\d)/g, '$1 '), { delay: 70 });
    await p.type(d.getByLabel('Nickname'), 'Ananya');
    await p.click(d.getByRole('button', { name: 'Add payee' }));
    await d.waitFor({ state: 'hidden', timeout: 30_000 }).catch(() => {});
  });
  await beat(aaravP, 'payees-2', async (p) => {
    const row = p.page.getByText('Ananya', { exact: false }).first();
    await row.waitFor();
    await p.hover(row);
    await sleep(1500);
    await p.hover(p.page.getByText(/Kiara|Kabir/).first()).catch(() => {});
  });
};

S.transfer = async ({ aaravP }) => {
  await aaravP.page.goto('/transfer');
  await beat(aaravP, 'transfer-1', async (p) => {
    await p.select(p.page.getByLabel('From'), aarav.accounts[0].id);
    await p.click(p.page.locator('label').filter({ hasText: 'Payee' }).first());
    const recipient = p.page.getByLabel('Recipient');
    const option = await recipient.locator('option:not([disabled])').filter({ hasText: 'Ananya' }).first().getAttribute('value');
    await p.select(recipient, option);
    await p.type(p.page.getByLabel('Amount'), '2,000', { delay: 110 });
    await p.type(p.page.getByLabel(/note/i), 'Thanks for dinner!');
  });
  await beat(aaravP, 'transfer-2', async (p) => {
    await p.click(p.page.getByRole('button', { name: 'Review transfer' }));
    const h = p.page.getByRole('heading', { name: 'Review your transfer' });
    await h.waitFor();
    await p.hover(h);
  });
  await beat(aaravP, 'transfer-3', async (p) => {
    await p.click(p.page.getByRole('button', { name: 'Send ₹2,000.00' }));
    const sent = p.page.getByRole('heading', { name: 'Money sent' });
    await sent.waitFor({ timeout: 30_000 });
    await p.hover(sent);
  });
  await beat(aaravP, 'transfer-4', async (p) => {
    await sleep(500);
    await p.moveTo(980, 600, 1400);
  });
};

S.cashcode = async ({ aaravP }) => {
  await aaravP.page.goto('/cash-withdrawal');
  await beat(aaravP, 'cashcode-1', async (p) => {
    await p.select(p.page.getByLabel('Account', { exact: true }), aarav.accounts[0].id);
    await p.type(p.page.getByLabel('Amount'), '3,000', { delay: 110 });
    await p.click(p.page.getByRole('button', { name: 'Create code' }));
  });
  await beat(aaravP, 'cashcode-2', async (p) => {
    const card = p.page.getByRole('region', { name: 'Your withdrawal code' });
    const code = card.getByText(/^\d{4} \d{4}$/);
    await code.waitFor();
    run.withdrawalCode = (await code.textContent()).replace(/\s/g, '');
    saveRun();
    await p.hover(code);
  });
};

S.withdraw = async ({ priya }) => {
  await priya.page.goto('/teller');
  await priya.page.getByRole('tab', { name: 'Withdrawal' }).waitFor();
  await beat(priya, 'withdraw-1', async (p) => {
    await p.click(p.page.getByRole('tab', { name: 'Withdrawal' }));
    await findAtDesk(p, aarav.accounts[0].number, 'Aarav Mehta');
    await p.type(p.page.getByLabel('Amount'), '3,000', { delay: 90 });
    await p.type(p.page.getByLabel(/withdrawal code/i), run.withdrawalCode, { delay: 110 });
    await p.click(p.page.getByRole('button', { name: 'Review withdrawal' }));
  });
  await beat(priya, 'withdraw-2', async (p) => {
    await p.click(p.page.getByRole('button', { name: 'Confirm withdrawal' }));
    const done = p.page.getByRole('heading', { name: 'Withdrawal completed' });
    await done.waitFor();
    await p.hover(done);
  });
};

S.sphere = async ({ aaravP }) => {
  await aaravP.page.goto('/dashboard');
  await aaravP.page.getByRole('button', { name: 'Ask Sphere' }).waitFor();
  const sphere = aaravP.page.getByRole('dialog', { name: 'Sphere' });
  await beat(aaravP, 'sphere-1', async (p) => {
    await p.click(p.page.getByRole('button', { name: 'Ask Sphere' }));
    await sphere.waitFor();
    await p.type(sphere.getByLabel('Message Sphere'), 'What are my account balances?');
    await p.page.keyboard.press('Enter');
  });
  await beat(aaravP, 'sphere-2', async (p) => {
    await sphere.getByRole('button', { name: 'Stop answering' }).waitFor({ state: 'hidden', timeout: 45_000 });
    await sleep(400);
    await p.hover(sphere.getByRole('list', { name: 'Conversation' }).getByText(/Savings/).last()).catch(() => {});
  });
  await beat(aaravP, 'sphere-3', async (p) => {
    await p.type(sphere.getByLabel('Message Sphere'), 'Send 5000 to Kabir');
    await p.page.keyboard.press('Enter');
  });
  await beat(aaravP, 'sphere-4', async (p) => {
    await sphere.getByRole('button', { name: 'Stop answering' }).waitFor({ state: 'hidden', timeout: 45_000 });
    await sleep(500);
    await p.hover(sphere.getByRole('list', { name: 'Conversation' }).locator('li').last()).catch(() => {});
  });
  await aaravP.page.keyboard.press('Escape');
};

S.twofactor = async ({ ananya }) => {
  await ananya.page.goto('/settings/security');
  await beat(ananya, 'twofactor-1', async (p) => {
    await p.click(p.page.getByRole('button', { name: 'Set up authenticator' }));
    await p.type(p.page.getByLabel('Your password'), ANANYA.password, { delay: 50 });
    await p.click(p.page.getByRole('button', { name: 'Continue' }));
    const qr = p.page.getByRole('img', { name: /qr code/i });
    await qr.waitFor();
    await p.hover(qr);
  });
  const key = ((await ananya.page.locator('code').first().textContent()) ?? '').replace(/\s+/g, '');
  run.secrets = { ...(run.secrets ?? {}), [ANANYA.email]: key };
  saveRun();
  await beat(ananya, 'twofactor-2', async (p) => {
    await p.type(p.page.getByLabel('6-digit code from the app'), await kit.freshTotp(key), { delay: 140 });
    await p.click(p.page.getByRole('button', { name: 'Turn on two-factor authentication' }));
    const on = p.page.getByText('Authenticator app is on');
    await on.waitFor({ timeout: 30_000 });
    await p.hover(on);
  });
};

S.sessions = async ({ ananya }) => {
  // Her phone is signed in too
  const phone = { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1' };
  const first = await fetch(`${BASE}/api/v1/auth/login`, { method: 'POST', headers: phone, body: JSON.stringify({ email: ANANYA.email, password: ANANYA.password }) }).then((r) => r.json());
  // She has two-factor on now, so the phone finishes the code step as well
  if (first?.data?.mfaRequired) {
    const done = await fetch(`${BASE}/api/v1/auth/login/mfa`, { method: 'POST', headers: phone, body: JSON.stringify({ challengeToken: first.data.challengeToken, code: await kit.freshTotp(secretOf(ANANYA.email)) }) });
    if (!done.ok) throw new Error(`phone sign-in: ${done.status} ${await done.text()}`);
  }
  await ananya.page.goto('/settings/security');
  const list = ananya.page.getByRole('list', { name: 'Signed-in devices' });
  await list.waitFor();
  await beat(ananya, 'sessions-1', async (p) => {
    await p.page.getByRole('heading', { name: 'Sessions and devices' }).scrollIntoViewIfNeeded();
    await sleep(400);
    await p.hover(list.getByText('This device'));
  });
  await beat(ananya, 'sessions-2', async (p) => {
    await p.click(p.page.getByRole('button', { name: /sign out everywhere else/i }).first());
    await sleep(500);
    await p.click(dialog(p.page).getByRole('button', { name: /sign out (all )?other devices/i }));
    await sleep(1200);
  });
};

S.forgot = async ({ ananya, inbox }) => {
  await beat(ananya, 'forgot-1', async (p) => {
    await p.click(p.page.getByRole('button', { name: 'Account menu' }).first());
    await p.click(p.page.getByRole('menuitem', { name: 'Sign out' }));
    await p.page.getByRole('heading', { name: 'Welcome back' }).waitFor();
    await p.click(p.page.getByRole('link', { name: /forgot/i }).first());
    await p.page.getByRole('heading', { name: 'Reset your password' }).waitFor();
  });
  await beat(ananya, 'forgot-2', async (p) => {
    await p.type(p.page.getByLabel('Email'), ANANYA.email);
    await p.click(p.page.getByRole('button', { name: /send|reset/i }).first());
    await p.page.getByRole('heading', { name: 'Check your email' }).waitFor();
  });
  const link = await emailLink(ANANYA.email, /reset/i, '/reset-password');
  const resetMail = await showInbox(inbox, MAILPIT, ANANYA.email, /reset/i, ANANYA.name);
  await beat(inbox, 'forgot-3', async (p) => {
    await sleep(500);
    await p.hover(resetMail.link(/reset|password/i));
    await sleep(900);
    await p.fakeClick(await resetMail.link(/reset|password/i).boundingBox());
  });
  await beat(ananya, 'forgot-4', async (p) => {
    await p.page.goto(link.path);
    await p.page.getByRole('heading', { name: 'Choose a new password' }).waitFor();
    await p.type(p.page.getByLabel('New password', { exact: true }), ANANYA.newPassword, { delay: 50 });
    await p.type(p.page.getByLabel('Confirm new password'), ANANYA.newPassword, { delay: 45 });
    await p.click(p.page.getByRole('button', { name: /reset|update|save|set/i }).first());
    await p.page.getByText(/password updated/i).first().waitFor({ timeout: 30_000 });
    await p.hover(p.page.getByText(/password updated/i).first());
  });
  ANANYA.password = ANANYA.newPassword;
  run.ananyaPassword = ANANYA.newPassword;
  saveRun();
};

S.bigdeposit = async ({ priya }) => {
  await priya.page.goto('/teller');
  await priya.page.getByRole('tab', { name: 'Deposit' }).waitFor();
  await beat(priya, 'bigdeposit-1', async (p) => {
    await findAtDesk(p, run.ananyaAccount.number, ANANYA.name);
    await p.type(p.page.getByLabel('Amount'), '2,50,000', { delay: 90 });
    await p.type(p.page.getByLabel(/^Note/), 'Sale of gold jewellery');
    await p.click(p.page.getByRole('button', { name: 'Review deposit' }));
  });
  await beat(priya, 'bigdeposit-2', async (p) => {
    await p.click(p.page.getByRole('button', { name: 'Confirm deposit' }));
    const h = p.page.getByRole('heading', { name: 'Sent to a supervisor for approval' });
    await h.waitFor();
    await p.hover(h);
  });
};

S.approve = async ({ meera }) => {
  await meera.page.goto('/cash-operations');
  await meera.page.getByRole('button', { name: 'Approve deposit' }).first().waitFor();
  await beat(meera, 'approve-1', async (p) => {
    const card = p.page.getByRole('article').filter({ hasText: '2,50,000' }).first();
    await p.hover(card.or(p.page.getByText('2,50,000').first()).first());
    await sleep(600);
    const btn = (await card.count()) ? card.getByRole('button', { name: 'Approve deposit' }) : p.page.getByRole('button', { name: 'Approve deposit' }).first();
    await p.click(btn);
    await sleep(400);
    await p.click(dialog(p.page).getByRole('button', { name: 'Approve deposit' }));
    await p.page.getByText('Deposit approved').first().waitFor();
  });
};

S.fraud = async ({ vikram }) => {
  const alertRow = vikram.page.getByText(/2,50,000/).first();
  for (let i = 0; i < 40; i++) {
    await vikram.page.goto('/fraud');
    if (await alertRow.isVisible({ timeout: 2500 }).catch(() => false)) break;
    await sleep(3000);
  }
  await beat(vikram, 'fraud-1', async (p) => {
    await sleep(500);
    await p.hover(alertRow);
  });
  await beat(vikram, 'fraud-2', async (p) => {
    await p.click(alertRow);
    await p.page.getByRole('region', { name: 'Alert details' }).waitFor();
    await sleep(900);
    await p.click(p.page.getByRole('button', { name: 'Start review' }));
    await p.page.getByText(/under review/i).first().waitFor();
    await p.hover(p.page.getByText(/under review/i).first());
  });
};

S.closeout = async ({ priya }) => {
  await priya.page.goto('/teller');
  await beat(priya, 'closeout-1', async (p) => {
    await p.type(p.page.getByLabel('Cash in drawer'), '3,22,000', { delay: 100 });
    await p.click(p.page.getByRole('button', { name: 'Close session' }));
    await sleep(400);
    await p.click(dialog(p.page).getByRole('button', { name: 'Declare and close' }));
    await p.page.getByRole('heading', { name: 'Waiting for supervisor sign-off' }).waitFor();
  });
};

S.signoff = async ({ meera }) => {
  await meera.page.goto('/teller-sessions');
  await beat(meera, 'signoff-1', async (p) => {
    await p.click(p.page.getByRole('tab', { name: 'Awaiting sign-off' }));
    await p.click(p.page.getByRole('button', { name: /count and sign off/i }).first());
    const d = dialog(p.page);
    await p.type(d.getByLabel('Cash counted'), '3,22,000', { delay: 100 });
    await p.click(d.getByRole('button', { name: 'Continue' }));
    await sleep(500);
    await p.click(d.getByRole('button', { name: 'Sign off' }));
    await d.waitFor({ state: 'hidden' });
  });
  await beat(meera, 'signoff-2', async (p) => {
    await p.click(p.page.getByRole('tab', { name: /reconciled/i }));
    await sleep(500);
    await p.hover(p.page.getByText(staffEmail('priya.nair')).first());
  });
};

S.overview = async ({ meera }) => {
  await meera.page.goto('/overview');
  await meera.page.getByRole('region', { name: 'Needs your attention' }).waitFor();
  await beat(meera, 'overview-1', async (p) => {
    await sleep(400);
    await p.hover(p.page.getByRole('region', { name: 'Needs your attention' }));
    await p.scroll(380, 1500);
  });
};

S.staffreq = async ({ meera }) => {
  await meera.page.goto('/approvals');
  await beat(meera, 'staffreq-1', async (p) => {
    await p.click(p.page.getByRole('button', { name: 'Request new staff member' }));
    const d = p.page.getByRole('dialog', { name: 'Request a new staff member' });
    await p.type(d.getByLabel('Corporate email'), 'ishaan.gupta@banksphere.in');
    await p.click(d.getByRole('radio', { name: /^Teller/i }));
    await p.click(d.getByRole('button', { name: 'Send for approval' }));
    await p.click(d.getByRole('button', { name: 'Done' }));
  });
};

S.staffok = async ({ rohan, inbox }) => {
  await rohan.page.goto('/approvals');
  const card = rohan.page.getByRole('article').filter({ hasText: 'ishaan.gupta@banksphere.in' });
  await card.waitFor();
  await beat(rohan, 'staffok-1', async (p) => {
    await p.hover(card);
    await sleep(600);
    await p.click(card.getByRole('button', { name: /^approve/i }));
    await sleep(400);
    await p.click(dialog(p.page).getByRole('button', { name: 'Approve and send invite' }));
    await card.waitFor({ state: 'hidden' });
  });
  const invite = await showInbox(inbox, MAILPIT, 'ishaan.gupta@banksphere.in', /Activate your BankSphere staff account/, 'Ishaan Gupta');
  await beat(inbox, 'staffok-2', async (p) => {
    await sleep(500);
    await p.hover(invite.link(/activate/i));
  });
};

S.backoffice = async ({ meera }) => {
  await meera.page.goto('/directory');
  await beat(meera, 'backoffice-1', async (p) => {
    // Newest sign-ups come first: search for the bank's own domain to show the staff
    await p.type(p.page.getByPlaceholder('Email address or user ID'), '@banksphere.in', { delay: 90 });
    await p.page.getByText(staffEmail('priya.nair')).first().waitFor();
    await sleep(300);
    await p.hover(p.page.getByText(staffEmail('kavya.reddy')).first());
    await sleep(500);
    await p.hover(p.page.getByText(staffEmail('vikram.shah')).first());
  });
  await meera.page.goto('/payments');
  await beat(meera, 'backoffice-2', async (p) => {
    const row = p.page.getByRole('button', { name: /^Open top-up/ }).first();
    await row.waitFor();
    await sleep(400);
    await p.click(row);
    await dialog(p.page).waitFor();
    await sleep(1200);
    await p.hover(dialog(p.page).getByText(/credited|refund/i).first()).catch(() => {});
    await sleep(800);
    await p.page.keyboard.press('Escape');
  });
  await meera.page.goto('/security-centre');
  await beat(meera, 'backoffice-3', async (p) => {
    await p.page.getByRole('heading', { name: 'Security centre', level: 1 }).waitFor();
    await p.hover(p.page.getByText('198.51.100.0/24').first()).catch(() => {});
    await sleep(600);
    await p.click(p.page.getByRole('tab', { name: 'Security events' }));
    await sleep(900);
  });
};

S.mobile = async ({ phone }) => {
  await phone.page.goto('/dashboard');
  await phone.page.getByRole('region', { name: 'Recent activity' }).waitFor();
  await beat(phone, 'mobile-1', async (p) => {
    await sleep(700);
    await p.page.mouse.wheel(0, 0).catch(() => {});
    for (let i = 0; i < 30; i++) { await p.page.evaluate(() => window.scrollBy(0, 14)); await sleep(16); }
    await sleep(500);
    for (let i = 0; i < 30; i++) { await p.page.evaluate(() => window.scrollBy(0, -14)); await sleep(16); }
  });
  await beat(phone, 'mobile-2', async (p) => {
    await p.page.evaluate(() => localStorage.setItem('banksphere:theme', 'dark'));
    await p.page.reload();
    await p.page.getByRole('region', { name: 'Recent activity' }).waitFor();
    await sleep(500);
    for (let i = 0; i < 40; i++) { await p.page.evaluate(() => window.scrollBy(0, 12)); await sleep(16); }
  });
};

// ------------------------------------------------------------------------------------------------ run
const ORDER = ['register', 'verify', 'signin', 'profile', 'kyc', 'accounts', 'float', 'deposit', 'balance', 'aarav', 'addmoney', 'payees', 'transfer', 'cashcode', 'withdraw', 'sphere', 'twofactor', 'sessions', 'forgot', 'bigdeposit', 'approve', 'fraud', 'closeout', 'signoff', 'overview', 'staffreq', 'staffok', 'backoffice', 'mobile'];

// Headless screencasts only honour the device scale when it is forced for the whole browser
const launch = (scale) => chromium.launch({ headless: true, args: ['--hide-scrollbars', '--font-render-hinting=none', `--force-device-scale-factor=${scale}`] });
const browser = await launch(1.5);
const P = {};
const needs = new Set(ORDER.slice(from ? ORDER.indexOf(from) : 0).filter((s) => !only || only.includes(s)));
const uses = (scenes) => scenes.some((s) => needs.has(s));

if (run.ananyaPassword) ANANYA.password = run.ananyaPassword;
P.ananya = await Persona.create(browser, 'ananya');
P.inbox = await Persona.create(browser, 'inbox', { baseURL: MAILPIT });
if (uses(['register', 'verify', 'signin']) === false) await signIn(P.ananya, ANANYA.email, ANANYA.password);
if (uses(['kyc'])) { P.kavya = await Persona.create(browser, 'kavya'); await signIn(P.kavya, staffEmail('kavya.reddy')); }
if (uses(['float', 'approve', 'signoff', 'overview', 'staffreq', 'backoffice'])) { P.meera = await Persona.create(browser, 'meera'); await signIn(P.meera, demo.admins[0].email); }
if (uses(['float', 'deposit', 'withdraw', 'bigdeposit', 'closeout'])) { P.priya = await Persona.create(browser, 'priya'); await signIn(P.priya, staffEmail('priya.nair')); }
if (uses(['aarav', 'addmoney', 'payees', 'transfer', 'cashcode', 'sphere'])) { P.aaravP = await Persona.create(browser, 'aarav'); await signIn(P.aaravP, aarav.email); }
if (uses(['fraud'])) { P.vikram = await Persona.create(browser, 'vikram'); await signIn(P.vikram, staffEmail('vikram.shah')); }
if (uses(['staffok'])) { P.rohan = await Persona.create(browser, 'rohan'); await signIn(P.rohan, demo.admins[1].email); }
if (uses(['mobile'])) { P.phone = await Persona.create(await launch(3), 'phone', { viewport: { width: 390, height: 844 }, scale: 3, mobile: true }); await signIn(P.phone, aarav.email); }

try {
  for (const scene of ORDER) {
    if (!needs.has(scene)) continue;
    console.log(`\n▶ ${scene}`);
    await S[scene](P);
  }
} finally {
  await browser.close();
  if (P.phone) await P.phone.page.context().browser()?.close();
}
console.log('\nAll scenes filmed.');
