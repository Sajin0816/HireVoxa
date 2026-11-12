import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const CLIENT_BASE = 'http://localhost:5173';
const PROFILE_DIR = 'C:\\Users\\Hp\\.gemini\\antigravity-browser-profile';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARTIFACTS_DIR = 'C:\\Users\\Hp\\.gemini\\antigravity\\brain\\ce088883-3eec-40b1-b2fb-fea71b3758c3';

// Retrieve latest employer user & token
const EMPLOYER_EMAIL = 'qa+employer_realworld_1794066063083@example.com';
const TEST_PASSWORD = 'Password123!Secure';

async function main() {
  console.log('Logging in as Employer to get fresh session token...');
  const res = await fetch('http://localhost:5000/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMPLOYER_EMAIL, password: TEST_PASSWORD })
  });
  const data = await res.json();
  if (!data.success) throw new Error('Login failed: ' + JSON.stringify(data));

  const { token, user } = data;
  console.log('Employer login success:', user.name, user.companyName);

  // Ensure Chrome is running on port 9222
  let tabs = null;
  try {
    const tabsRes = await fetch('http://127.0.0.1:9222/json/list');
    tabs = await tabsRes.json();
  } catch (e) {}

  if (!tabs || tabs.length === 0) {
    console.log('Spawning Chrome on port 9222...');
    const proc = spawn(CHROME_PATH, [
      '--remote-debugging-port=9222',
      `--user-data-dir=${PROFILE_DIR}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--window-size=1350,900',
      `${CLIENT_BASE}/login`
    ], { detached: true, stdio: 'ignore' });
    proc.unref();

    for (let i = 0; i < 20; i++) {
      await new Promise(r => setTimeout(r, 500));
      try {
        const res = await fetch('http://127.0.0.1:9222/json/list');
        tabs = await res.json();
        if (tabs && tabs.length > 0) break;
      } catch (e) {}
    }
  }

  const pageTab = tabs.find(t => t.type === 'page');

  const ws = new WebSocket(pageTab.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);

  let idCounter = 1;
  const pending = new Map();
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  };

  const cdp = (method, params = {}) => new Promise((resolve, reject) => {
    const id = idCounter++;
    pending.set(id, (msg) => {
      if (msg.error) reject(msg.error);
      else resolve(msg.result);
    });
    ws.send(JSON.stringify({ id, method, params }));
  });

  await cdp('Page.enable');
  await cdp('Runtime.enable');

  const evalJs = async (expr) => {
    const r = await cdp('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    return r.result?.value;
  };

  // Set tokens in localStorage and navigate to /app/applications
  console.log('Injecting session and navigating to /app/applications...');
  await evalJs(`
    localStorage.setItem('hirevoxa_token', '${token}');
    localStorage.setItem('hirevoxa_user', JSON.stringify(${JSON.stringify(user)}));
  `);
  await cdp('Page.navigate', { url: `${CLIENT_BASE}/app/applications` });
  await new Promise(r => setTimeout(r, 4000));

  const appShot = await cdp('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACTS_DIR, 'employer_workflow_verified.png'), Buffer.from(appShot.data, 'base64'));
  console.log('✓ Captured employer_workflow_verified.png');

  // Navigate to /app/messages
  console.log('Navigating to /app/messages...');
  await cdp('Page.navigate', { url: `${CLIENT_BASE}/app/messages` });
  await new Promise(r => setTimeout(r, 4000));

  const msgShot = await cdp('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACTS_DIR, 'employer_messages_verified.png'), Buffer.from(msgShot.data, 'base64'));
  console.log('✓ Captured employer_messages_verified.png');

  // Navigate to /app/interviews
  console.log('Navigating to /app/interviews...');
  await cdp('Page.navigate', { url: `${CLIENT_BASE}/app/interviews` });
  await new Promise(r => setTimeout(r, 4000));

  const intShot = await cdp('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACTS_DIR, 'employer_interviews_verified.png'), Buffer.from(intShot.data, 'base64'));
  console.log('✓ Captured employer_interviews_verified.png');

  ws.close();
  console.log('All employer screenshots captured successfully!');
}

main().catch(console.error);
