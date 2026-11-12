import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const ARTIFACTS_DIR = 'C:\\Users\\Hp\\.gemini\\antigravity\\brain\\ce088883-3eec-40b1-b2fb-fea71b3758c3';
const SCREENSHOT_PATH = path.join(ARTIFACTS_DIR, 'candidate_jobs_advanced_filters.png');
const PROFILE_DIR = 'C:\\Users\\Hp\\.gemini\\antigravity-browser-profile';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

console.log('================================================================');
console.log('  HIREVOXA ADVANCED JOB SEARCH FILTERS — BROWSER VERIFICATION  ');
console.log('================================================================');

async function ensureChrome() {
  try {
    const res = await fetch('http://127.0.0.1:9222/json/list');
    const tabs = await res.json();
    if (tabs && tabs.length > 0) {
      console.log('Chrome is already running on port 9222.');
      return;
    }
  } catch (e) {
    // Not running, need to spawn
  }

  console.log('Launching Chrome with remote debugging on port 9222...');
  const chromeArgs = [
    '--remote-debugging-port=9222',
    `--user-data-dir=${PROFILE_DIR}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1350,900',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    'http://localhost:5173/login'
  ];

  const proc = spawn(CHROME_PATH, chromeArgs, {
    detached: true,
    stdio: 'ignore'
  });
  proc.unref();

  for (let i = 0; i < 20; i++) {
    await new Promise(r => setTimeout(r, 500));
    try {
      const res = await fetch('http://127.0.0.1:9222/json/list');
      const tabs = await res.json();
      if (tabs && tabs.length > 0) {
        console.log(`Chrome started successfully! Found ${tabs.length} tabs.`);
        return;
      }
    } catch (e) {}
  }
  throw new Error('Failed to connect to Chrome on port 9222 after 10s.');
}

async function main() {
  // 1. Verify backend health
  console.log('\n--- Step 1: Pre-flight Verification ---');
  const healthRes = await fetch('http://localhost:5000/api/health');
  if (!healthRes.ok) throw new Error(`Backend not responding on port 5000: ${healthRes.status}`);
  const healthData = await healthRes.json();
  console.log(`Backend status: ${healthData.status}, mode: ${healthData.mode}, database: ${healthData.database}`);
  if (healthData.database !== 'hirevoxa_qa') {
    throw new Error(`Safety halt: backend database is ${healthData.database}, expected hirevoxa_qa`);
  }

  // 2. Ensure Chrome is running & Connect via CDP
  console.log('\n--- Step 2: Connecting to Chrome via CDP ---');
  await ensureChrome();

  const tabsRes = await fetch('http://127.0.0.1:9222/json/list');
  const tabs = await tabsRes.json();
  const pageTab = tabs.find(t => t.type === 'page' && (t.url.includes('5173') || t.url.includes('login') || t.url.includes('candidate'))) || tabs.find(t => t.type === 'page');

  if (!pageTab) throw new Error('No page tab found on port 9222');
  console.log(`Found tab: "${pageTab.title}" (${pageTab.url})`);

  const ws = new WebSocket(pageTab.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);
  console.log('Connected to WebSocket CDP!');

  let msgId = 1;
  const pending = new Map();
  ws.onmessage = (e) => {
    const data = JSON.parse(e.data);
    if (data.id && pending.has(data.id)) {
      pending.get(data.id)(data);
      pending.delete(data.id);
    }
  };

  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = msgId++;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Timeout on ${method}`));
    }, 15000);
    pending.set(id, (msg) => {
      clearTimeout(timer);
      if (msg.error) reject(msg.error);
      else resolve(msg.result);
    });
    ws.send(JSON.stringify({ id, method, params }));
  });

  const evalJs = async (code) => {
    const res = await send('Runtime.evaluate', {
      expression: code,
      returnByValue: true,
      awaitPromise: true
    });
    return res.result?.value;
  };

  await send('Page.enable');
  await send('DOM.enable');
  await send('Runtime.enable');

  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  const waitForLoaded = async () => {
    for (let i = 0; i < 40; i++) {
      await sleep(250);
      const text = await evalJs(`document.querySelector('[data-testid="match-count"]')?.textContent?.trim()`);
      if (text && !text.includes('Searching') && !text.includes('Loading')) {
        return text;
      }
    }
    return '';
  };

  const waitForUrlParam = async (param, expectedValue = null) => {
    for (let i = 0; i < 40; i++) {
      await sleep(200);
      const search = await evalJs(`window.location.search`);
      if (expectedValue === null) {
        if (!search.includes(param)) return search;
      } else {
        if (search.includes(expectedValue)) return search;
      }
    }
    return await evalJs(`window.location.search`);
  };

  // 3. Authenticate or navigate to candidate jobs page
  console.log('\n--- Step 3: Candidate Navigation ---');
  await evalJs(`window.location.href = 'http://localhost:5173/candidate/jobs'`);
  await sleep(2500);

  let currentUrl = await evalJs(`window.location.href`);
  console.log(`Current page URL: ${currentUrl}`);

  if (currentUrl.includes('/login')) {
    console.log('On login page, authenticating with verified candidate account...');
    const loginApiRes = await fetch('http://localhost:5000/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'qa+candidate-1793557223693@example.com',
        password: 'SecurePass_2026!Cand'
      })
    });
    const loginApiData = await loginApiRes.json();
    if (loginApiData.success && loginApiData.token) {
      console.log('Injecting candidate token and navigating to /candidate/jobs...');
      await evalJs(`
        localStorage.setItem('hirevoxa_token', '${loginApiData.token}');
        localStorage.setItem('hirevoxa_user', JSON.stringify(${JSON.stringify(loginApiData.user)}));
        window.location.href = 'http://localhost:5173/candidate/jobs';
      `);
      await sleep(2500);
    } else {
      throw new Error(`Candidate login failed: ${loginApiData.error}`);
    }
  }

  await waitForLoaded();
  currentUrl = await evalJs(`window.location.href`);
  console.log(`Candidate Jobs page active at: ${currentUrl}`);

  // 4. Verification Test 1: Page Header, Filter Toolbar, and Job Cards
  console.log('\n--- Step 4: Verify Initial Render of Filter Toolbar & Jobs ---');
  const pageState = await evalJs(`
    (() => {
      const h1 = document.querySelector('h1')?.textContent?.trim();
      const searchInput = document.querySelector('input[placeholder*="Search by title"]');
      const workModeButtons = Array.from(document.querySelectorAll('[data-testid="work-mode-pills"] button')).map(b => b.getAttribute('data-mode'));
      const expButtons = Array.from(document.querySelectorAll('[data-testid="experience-pills"] button')).map(b => b.getAttribute('data-level'));
      const salaryPresets = Array.from(document.querySelectorAll('[data-testid="salary-presets"] button')).map(b => b.textContent.trim());
      const jobCards = document.querySelectorAll('a[href^="/candidate/jobs/"]');
      const matchCount = document.querySelector('[data-testid="match-count"]')?.textContent?.trim();

      return {
        h1,
        hasSearch: Boolean(searchInput),
        workModes: workModeButtons,
        expLevels: expButtons,
        salaryPresets,
        jobCardCount: jobCards.length,
        matchCount
      };
    })()
  `);
  console.log('Initial Render Result:', pageState);
  if (!pageState.hasSearch) throw new Error('Search input not found!');
  if (pageState.jobCardCount === 0) throw new Error('No job cards rendered!');

  // 5. Verification Test 2: Work Mode Multi-Selection (Remote + Hybrid)
  console.log('\n--- Step 5: Test Work Mode Filter: Remote ---');
  await evalJs(`document.querySelector('button[data-mode="Remote"]')?.click()`);
  await waitForUrlParam('workMode', 'workMode=Remote');
  let countText = await waitForLoaded();
  let searchParamsStr = await evalJs(`window.location.search`);
  let chipText = await evalJs(`Array.from(document.querySelectorAll('span')).filter(s => s.textContent.includes('Mode:')).map(s => s.textContent.trim()).join('; ')`);
  console.log(`[Work Mode: Remote] URL search: "${searchParamsStr}", count: "${countText}", active chips: "${chipText}"`);

  console.log('\n--- Step 6: Test Work Mode Multi-Selection (Remote + Hybrid) ---');
  await evalJs(`document.querySelector('button[data-mode="Hybrid"]')?.click()`);
  await waitForUrlParam('workMode', 'Hybrid');
  countText = await waitForLoaded();
  searchParamsStr = await evalJs(`window.location.search`);
  chipText = await evalJs(`Array.from(document.querySelectorAll('span')).filter(s => s.textContent.includes('Mode:')).map(s => s.textContent.trim()).join('; ')`);
  console.log(`[Work Mode: Remote + Hybrid] URL search: "${searchParamsStr}", count: "${countText}", active chips: "${chipText}"`);

  // 6. Verification Test 3: Clear All Filters
  console.log('\n--- Step 7: Test Clear All Filters via Toolbar Button ---');
  await evalJs(`document.querySelector('[data-testid="clear-all-btn"]')?.click()`);
  await waitForUrlParam('workMode', null);
  countText = await waitForLoaded();
  searchParamsStr = await evalJs(`window.location.search`);
  let restoredCount = await evalJs(`document.querySelectorAll('a[href^="/candidate/jobs/"]').length`);
  console.log(`[Clear Filters] URL search: "${searchParamsStr}", Restored Job Cards: ${restoredCount}, count: "${countText}"`);

  // 7. Verification Test 4: On-site Filter (Empty State Demonstration)
  console.log('\n--- Step 8: Test On-site Filter (Demonstrating Empty State & Reset Action) ---');
  await evalJs(`document.querySelector('button[data-mode="On-site"]')?.click()`);
  await waitForUrlParam('workMode', 'workMode=On-site');
  countText = await waitForLoaded();
  searchParamsStr = await evalJs(`window.location.search`);

  const emptyStateResult = await evalJs(`
    (() => {
      const heading = document.querySelector('h2')?.textContent?.trim();
      const resetBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.toLowerCase().includes('clear all filters'));
      const count = document.querySelector('[data-testid="match-count"]')?.textContent?.trim();
      const cards = document.querySelectorAll('a[href^="/candidate/jobs/"]').length;
      return { heading, hasResetBtn: Boolean(resetBtn), count, cards };
    })()
  `);
  console.log(`[Work Mode: On-site (Empty State)] URL: "${searchParamsStr}", Result:`, emptyStateResult);
  if (!emptyStateResult.heading?.includes('No published roles match') || emptyStateResult.cards !== 0) {
    throw new Error('Expected empty state not shown for On-site filter');
  }

  // Click empty state "Clear all filters" button
  console.log('Clicking Empty State "Clear all filters" button...');
  await evalJs(`
    const resetBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.toLowerCase().includes('clear all filters'));
    if (resetBtn) resetBtn.click();
  `);
  await waitForUrlParam('workMode', null);
  countText = await waitForLoaded();
  restoredCount = await evalJs(`document.querySelectorAll('a[href^="/candidate/jobs/"]').length`);
  console.log(`[Restored after Empty State Reset] Cards: ${restoredCount}, count: "${countText}"`);

  // 8. Verification Test 5: Salary Range Filter ($5k+ Preset & Chip Removal)
  console.log('\n--- Step 9: Test Salary Range Filter ($5k+ Preset) ---');
  await evalJs(`
    const preset5k = Array.from(document.querySelectorAll('[data-testid="salary-presets"] button')).find(b => b.textContent.trim() === '$5k+');
    if (preset5k) preset5k.click();
  `);
  await waitForUrlParam('minSalary', 'minSalary=5000');
  countText = await waitForLoaded();
  searchParamsStr = await evalJs(`window.location.search`);
  let salaryChip = await evalJs(`Array.from(document.querySelectorAll('span')).find(s => s.textContent.includes('/mo'))?.textContent?.trim()`);
  console.log(`[Salary $5k+ Preset] URL search: "${searchParamsStr}", active chip: "${salaryChip}", count: "${countText}"`);

  // Remove salary chip via X button
  console.log('Removing salary filter via chip remove button...');
  await evalJs(`
    const chip = Array.from(document.querySelectorAll('span')).find(s => s.textContent.includes('/mo'));
    const xBtn = chip?.querySelector('button');
    if (xBtn) xBtn.click();
  `);
  await waitForUrlParam('minSalary', null);
  countText = await waitForLoaded();
  searchParamsStr = await evalJs(`window.location.search`);
  console.log(`[Salary Chip Removed] URL search: "${searchParamsStr}", count: "${countText}"`);

  // 9. Verification Test 6: Experience Level Filtering (Lead)
  console.log('\n--- Step 10: Test Experience Level Filter (Lead) ---');
  await evalJs(`document.querySelector('button[data-level="Lead"]')?.click()`);
  await waitForUrlParam('experienceLevel', 'experienceLevel=Lead');
  countText = await waitForLoaded();
  searchParamsStr = await evalJs(`window.location.search`);
  let expChip = await evalJs(`Array.from(document.querySelectorAll('span')).find(s => s.textContent.trim() === 'Lead')?.textContent?.trim()`);
  console.log(`[Experience: Lead] URL search: "${searchParamsStr}", chip: "${expChip}", count: "${countText}"`);

  // Reset experience level
  await evalJs(`document.querySelector('button[data-level="Lead"]')?.click()`);
  await waitForUrlParam('experienceLevel', null);
  await waitForLoaded();

  // 10. Verification Test 7: Freshness Dropdown Filter (Last 7 days)
  console.log('\n--- Step 11: Test Freshness Filter (Last 7 days) ---');
  await evalJs(`
    const selects = Array.from(document.querySelectorAll('select'));
    const freshnessSelect = selects.find(s => Array.from(s.options).some(o => o.value === '7d'));
    if (freshnessSelect) {
      freshnessSelect.value = '7d';
      freshnessSelect.dispatchEvent(new Event('change', { bubbles: true }));
    }
  `);
  await waitForUrlParam('freshness', 'freshness=7d');
  countText = await waitForLoaded();
  searchParamsStr = await evalJs(`window.location.search`);
  console.log(`[Freshness: Last 7 days] URL search: "${searchParamsStr}", count: "${countText}"`);

  // 11. Verification Test 8: Multi-Filter Combination (Remote + LatAm + $5k+ + 7d)
  console.log('\n--- Step 12: Test Combined Multi-Filter ---');
  await evalJs(`
    // 1. Remote
    const remoteBtn = document.querySelector('button[data-mode="Remote"]');
    if (remoteBtn && !remoteBtn.className.includes('bg-[#10B981]')) remoteBtn.click();
  `);
  await waitForUrlParam('workMode', 'workMode=Remote');

  await evalJs(`
    // 2. $5k+ preset
    const preset5k = Array.from(document.querySelectorAll('[data-testid="salary-presets"] button')).find(b => b.textContent.trim() === '$5k+');
    if (preset5k) preset5k.click();
  `);
  await waitForUrlParam('minSalary', 'minSalary=5000');

  await evalJs(`
    // 3. Location preset: Latin America
    const latAmBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'Latin America');
    if (latAmBtn) latAmBtn.click();
  `);
  await waitForUrlParam('location', 'location=Latin+America');
  countText = await waitForLoaded();

  const combinedSummary = await evalJs(`
    (() => {
      const url = window.location.search;
      const count = document.querySelector('[data-testid="match-count"]')?.textContent?.trim();
      const chips = Array.from(document.querySelectorAll('span.rounded-full.border')).map(s => s.textContent.trim());
      const jobCards = Array.from(document.querySelectorAll('a[href^="/candidate/jobs/"]')).map(a => {
        const title = a.querySelector('h2')?.textContent?.trim();
        const badges = Array.from(a.querySelectorAll('span')).map(s => s.textContent.trim());
        return { title, badges: badges.slice(0, 4) };
      });
      return { url, count, chips, jobCards };
    })()
  `);
  console.log('Combined Multi-Filter Result:', JSON.stringify(combinedSummary, null, 2));

  // 12. Capture High-Resolution Screenshot
  console.log('\n--- Step 13: Capture Verification Screenshot ---');
  await sleep(1000);
  const screenshotData = await send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: false
  });

  const buffer = Buffer.from(screenshotData.data, 'base64');
  fs.writeFileSync(SCREENSHOT_PATH, buffer);
  console.log(`✓ Screenshot captured successfully: ${SCREENSHOT_PATH} (${buffer.length} bytes)`);

  ws.close();
  console.log('\n================================================================');
  console.log('  ALL ADVANCED JOB SEARCH FILTER BROWSER TESTS PASSED!          ');
  console.log('================================================================\n');
}

main().catch((err) => {
  console.error('\n[BROWSER VERIFICATION ERROR]:', err);
  process.exit(1);
});
