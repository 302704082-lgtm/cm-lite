// 登录流程 · 真实浏览器核查（Windows + Edge 无头模式，Node 22 自带 WebSocket，无需装任何依赖）
// 用浏览器引擎按用户的真实点击动作走登录页，逐条核对：
//   A 根地址分流  B 密码错误  C 断网  D 请求挂起超时  E 凭据被浏览器拦下  F 正常登录  G 已登录根地址  H 图标  I 页面程序未加载提示
//
// 用法（在项目目录下运行）：
//   node scripts/login-browser-check.mjs                                   # 默认查本地 http://localhost:3002（先启动本地服务）
//   BASE=https://cm.zylor.top node scripts/login-browser-check.mjs          # 查线上：会真正登录 1 次，线上留 1 条登录记录
//   BASE=https://cm.zylor.top SKIP_LOGIN=1 node scripts/login-browser-check.mjs   # 只读模式：不登录，线上不留任何记录
// 可选环境变量：EDGE（msedge.exe 路径）、OUT（截图目录）、PROFILE（临时配置目录，跑完自动删除）、SKIP_D=1（跳过 20 秒超时项）
// 注意：不要给参数传以「/」开头的值（命令行会把它改写成路径），网址请用环境变量传。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const EDGE = process.env.EDGE || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PROFILE = process.env.PROFILE || path.join(os.tmpdir(), 'cm-login-check-profile'); // 含登录态，跑完必须删
const OUT = process.env.OUT || path.join(os.tmpdir(), 'cm-login-check');
const BASE = (process.env.BASE || 'http://localhost:3002').replace(/\/+$/, '');
const SKIP_LOGIN = process.env.SKIP_LOGIN === '1';
const SKIP_D = process.env.SKIP_D === '1';
fs.mkdirSync(OUT, { recursive: true });
fs.rmSync(PROFILE, { recursive: true, force: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const withTimeout = (p, ms, fallback) => Promise.race([p.catch(() => fallback), sleep(ms).then(() => fallback)]);
const t0 = Date.now();
const stamp = () => (String(Math.round((Date.now() - t0) / 100) / 10) + 's').padStart(6);
const results = [];
const check = (name, pass, detail = '') => { results.push({ name, pass }); console.log('[' + stamp() + '] ' + (pass ? 'PASS ' : 'FAIL ') + name + (detail ? '  → ' + detail : '')); };

const proc = spawn(EDGE, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${PROFILE}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--no-proxy-server', '--window-size=1366,900', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
proc.stderr.on('data', () => {});
let ws; let send;
try {
  const portFile = path.join(PROFILE, 'DevToolsActivePort');
  for (let i = 0; i < 160 && !fs.existsSync(portFile); i++) await sleep(250);
  const port = fs.readFileSync(portFile, 'utf8').split('\n')[0].trim();
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  ws = new WebSocket(list.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('ws error')); });
  let id = 0; const pending = new Map(); const console_ = []; const bad = []; let intercept = null; let docFail = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result); return; }
    // 主文档加载失败的原因（ERR_NAME_NOT_RESOLVED / ERR_CONNECTION_RESET / ERR_TIMED_OUT …）
    if (m.method === 'Network.loadingFailed' && m.params.type === 'Document') docFail.push(m.params.errorText);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') console_.push(m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200));
    if (m.method === 'Runtime.exceptionThrown') console_.push('EXCEPTION ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').slice(0, 300));
    // 登录接口的 401 是按设计返回的（密码错 / 凭据缺失），不算资源加载问题
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400 && !m.params.response.url.includes('/api/auth/')) bad.push(m.params.response.status + ' ' + m.params.response.url);
    if (m.method === 'Fetch.requestPaused') {
      const { requestId, request } = m.params;
      // mode === 'fail'：让请求直接失败，模拟断网；mode === 'hang'：不继续请求，让页面一直等到超时
      if (intercept && intercept.mode === 'fail' && request.url.includes(intercept.urlPart)) send('Fetch.failRequest', { requestId, errorReason: 'ConnectionRefused' }).catch(() => {});
    }
  };
  send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  const js = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); return r.result.value; };
  const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.data, 'base64')); };
  const until = async (expr, timeout) => { for (let i = 0; i < timeout / 250; i++) { if (await js(expr).catch(() => false)) return true; await sleep(250); } return false; };
  const navErr = []; // 导航命令本身返回的错误（如 net::ERR_NAME_NOT_RESOLVED）
  const goto = async (p) => {
    await send('Page.navigate', { url: BASE + p }).catch((e) => navErr.push(String(e.message)));
    await sleep(900);
    await until(`document.readyState==='complete' && document.documentElement.classList.contains('js-ok')`, 30000);
    await sleep(1200);
    return js('location.pathname').catch(() => '?');
  };
  const click = async (text) => {
    const rect = await js(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim().startsWith(${JSON.stringify(text)}));if(!b)return null;const r=b.getBoundingClientRect();return JSON.stringify({x:r.x+r.width/2,y:r.y+r.height/2})})()`);
    if (!rect) return false;
    const { x, y } = JSON.parse(rect);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    return true;
  };
  const setPass = (v) => js(`(()=>{const i=document.querySelector('input[type=password]');const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;s.call(i,${JSON.stringify(v)});i.dispatchEvent(new Event('input',{bubbles:true}));return i.value})()`);
  const errText = () => js(`(document.querySelector('.text-rose-600')||{}).textContent||''`);
  const btnText = () => js(`[...document.querySelectorAll('button[type=submit]')].map(b=>b.textContent.trim()).join('/')`);
  const clearCookies = () => send('Network.clearBrowserCookies');

  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');

  // A 未登录打开根地址 → 登录页；页面程序加载提示不显示
  await clearCookies();
  docFail = [];
  const landed = (await goto('/')) === '/login';
  if (!landed) {
    // 站点本身打不开（多为线路问题）：记录浏览器给出的原因后直接结束，后面各项无从谈起
    console.log('[' + stamp() + '] ABORT 站点未能打开：' + (docFail.concat(navErr).join(' ; ') || '页面加载超时') + '  当前地址 ' + (await js('location.href').catch(() => '?')));
    console.log('SUMMARY 0/0（站点未能打开，登录项未测）');
    process.exitCode = 2;
    throw new Error('__aborted__');
  }
  check('A1 未登录打开根地址 → /login', true);
  await sleep(10500);
  const hintNow = await js(`(()=>{const e=document.querySelector('.boot-hint');if(!e)return 'missing';const c=getComputedStyle(e);return 'display='+c.display})()`);
  check('A2 页面程序加载完成 10 秒后，加载提示仍隐藏', hintNow === 'display=none', hintNow);

  // B 密码错误
  await setPass('wrong');
  await click('进入通道');
  check('B 通道密码错误 → 中文提示', (await until(`!!document.querySelector('.text-rose-600')`, 20000)) && (await errText()).includes('通道不存在或密码错误'), await errText());
  check('B2 出错后按钮恢复可点', (await btnText()) === '进入通道', await btnText());

  // C 断网
  await setPass('demo123');
  intercept = { mode: 'fail', urlPart: '/api/auth/tenant' }; await send('Fetch.enable', { patterns: [{ urlPattern: '*/api/auth/tenant', requestStage: 'Request' }] });
  await click('进入通道');
  check('C 网络中断 → 中文提示（不出现 Failed to fetch）', (await until(`!!document.querySelector('.text-rose-600')`, 20000)) && (await errText()).includes('网络连接失败'), await errText());
  check('C2 页面上不残留英文原话', !(await js(`document.body.innerText.includes('Failed to fetch')`)));
  intercept = null; await send('Fetch.disable');

  // D 请求挂起 → 20 秒超时
  if (!SKIP_D) {
    intercept = { mode: 'hang', urlPart: '/api/auth/tenant' }; await send('Fetch.enable', { patterns: [{ urlPattern: '*/api/auth/tenant', requestStage: 'Request' }] });
    const tD = Date.now();
    await click('进入通道');
    check('D1 等待期间按钮显示「验证中…」', (await btnText()).includes('验证中'), await btnText());
    const timedOut = await until(`(document.querySelector('.text-rose-600')||{}).textContent?.includes('连接超时')`, 30000);
    check('D2 请求挂起约 20 秒后提示连接超时', timedOut, '用时 ' + Math.round((Date.now() - tD) / 1000) + ' 秒，' + (await errText()));
    intercept = null; await send('Fetch.disable');
    check('D3 超时后按钮恢复可点', (await btnText()) === '进入通道', await btnText());
  }

  if (!SKIP_LOGIN) {
    // E 正常第一步 → 第二步前清掉通道凭据 → Cookie 被拦的提示
    await click('进入通道');
    check('E1 正确通道密码 → 进入选人步骤', await until(`document.body.innerText.includes('选择用户')`, 30000));
    await send('Network.deleteCookies', { name: 'cm_pending', domain: new URL(BASE).hostname, path: '/' });
    await click('登录');
    check('E2 通道凭据丢失 → 说明原因和处理办法', (await until(`!!document.querySelector('.text-rose-600')`, 30000)) && (await errText()).includes('浏览器未保留通道验证结果'), await errText());
    await shot('cookie-hint');

    // F 正常登录全流程（线上会留下 1 条登录记录）
    await click('返回上一步'); await sleep(500);
    await click('进入通道');
    check('F1 返回上一步后可重新进入选人步骤', await until(`document.body.innerText.includes('选择用户')`, 30000));
    await click('登录');
    const okF = await until(`location.pathname==='/app'`, 60000);
    await sleep(1500);
    check('F2 点「登录」→ 整页进入 /app', okF && (await js('location.pathname')) === '/app');
    check('F3 工作台显示当前用户 张设计', await until(`document.body.innerText.includes('张设计')`, 30000));
    check('F4 页面无脚本错误', console_.length === 0, console_.join(' | ').slice(0, 300));

    // G 已登录打开根地址 → 直接进工作台
    check('G 已登录打开根地址 → /app', (await goto('/')) === '/app');
  }

  // H 图标（登录页与工作台都声明同一个图标）；在页面内部取，和浏览器走同一条网络通道
  const icon = await js(`(()=>{const l=document.querySelector('link[rel=icon]');if(!l)return 'none|0';return fetch(l.href,{cache:'no-store'}).then(r=>l.href+'|'+r.status).catch(e=>l.href+'|ERR '+e.message)})()`);
  const [iconHref, iconStatus] = icon.split('|');
  check('H1 页面声明了图标', iconHref !== 'none' && !!iconHref, iconHref.replace(BASE, ''));
  check('H2 图标可访问', iconStatus === '200', 'HTTP ' + iconStatus);

  // I 页面程序未加载：禁用脚本后，加载提示在 10 秒后出现（前 3 秒不出现，避免闪现）
  // 脚本被禁用时不能靠页面内求值，改用调试接口直接读样式
  await clearCookies();
  await send('DOM.enable'); await send('CSS.enable');
  await send('Emulation.setScriptExecutionDisabled', { value: true });
  await send('Page.navigate', { url: BASE + '/login' });
  await sleep(3500);
  const hintStyle = async () => {
    const { root } = await send('DOM.getDocument', { depth: 0 });
    const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: '.boot-hint' });
    if (!nodeId) return 'missing';
    const r = await send('CSS.getComputedStyleForNode', { nodeId });
    const m = Object.fromEntries(r.computedStyle.map((p) => [p.name, p.value]));
    return 'visibility=' + m.visibility + ' opacity=' + m.opacity;
  };
  const early = await withTimeout(hintStyle(), 8000, 'read-timeout');
  await sleep(8000);
  const late = await withTimeout(hintStyle(), 8000, 'read-timeout');
  check('I1 脚本被禁用时，前 3 秒不出现加载提示（不闪现）', early.includes('visibility=hidden'), early);
  check('I2 脚本被禁用时，10 秒后出现加载提示', late.includes('visibility=visible'), late);
  await shot('boot-hint');
  await send('Emulation.setScriptExecutionDisabled', { value: false });

  check('J 全程无 4xx/5xx 资源请求（含图标）', bad.length === 0, bad.join(' | ').slice(0, 300));
  process.exitCode = results.some((r) => !r.pass) ? 1 : 0;
} catch (e) {
  if (e && e.message !== '__aborted__') {
    console.log('SCRIPT ERROR ' + (e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : e));
    process.exitCode = 1;
  }
} finally {
  const failedN = results.filter((r) => !r.pass).length;
  if (results.length) console.log('SUMMARY ' + (results.length - failedN) + '/' + results.length + ' passed' + (SKIP_LOGIN ? '（只读模式，未登录）' : '') + '  截图目录 ' + OUT);
  try { ws && ws.readyState === 1 && (await withTimeout(send('Browser.close'), 3000)); } catch {}
  await Promise.race([new Promise((r) => proc.once('exit', r)), sleep(4000)]);
  try { proc.kill(); } catch {}
  fs.rmSync(PROFILE, { recursive: true, force: true }); // 含登录态，必须删
}
