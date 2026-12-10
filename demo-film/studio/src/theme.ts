import { continueRender, delayRender, staticFile } from 'remotion';

export const C = {
  bg: '#06070a',
  ink: '#f5f5f7',
  muted: 'rgba(245,245,247,0.62)',
  faint: 'rgba(245,245,247,0.38)',
  blue: '#3399ff',
  blueDeep: '#0066cc',
  green: '#30d158',
  red: '#ff453a',
  amber: '#ffb340',
  card: 'rgba(255,255,255,0.06)',
  hairline: 'rgba(255,255,255,0.12)',
};

export const FONT = 'Inter, "Segoe UI", system-ui, sans-serif';
export const MONO = '"Cascadia Mono", Consolas, "SF Mono", monospace';

// Inter Variable, the app's own typeface, loaded from the project (no network)
const handle = delayRender('Inter font');
const inter = new FontFace('Inter', `url(${staticFile('fonts/Inter.woff2')}) format('woff2')`, { weight: '100 900' });
inter
  .load()
  .then((f) => {
    document.fonts.add(f);
    continueRender(handle);
  })
  .catch(() => continueRender(handle));

export const PERSONAS: Record<string, { name: string; role: string }> = {
  ananya: { name: 'Ananya Sharma', role: 'Customer' },
  inbox: { name: 'Ananya’s inbox', role: 'Email' },
  kavya: { name: 'Kavya Reddy', role: 'KYC officer' },
  meera: { name: 'Meera Iyer', role: 'Head of operations' },
  priya: { name: 'Priya Nair', role: 'Teller' },
  aarav: { name: 'Aarav Mehta', role: 'Customer' },
  vikram: { name: 'Vikram Shah', role: 'Fraud analyst' },
  rohan: { name: 'Rohan Kapoor', role: 'Branch manager' },
  phone: { name: 'Aarav Mehta', role: 'On his phone' },
};

export const URLS: Record<string, string> = {
  inbox: 'mail.example.com',
};
