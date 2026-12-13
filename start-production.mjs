import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root = path.dirname(fileURLToPath(import.meta.url));
if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  console.error('Cấu hình SESSION_SECRET cố định, ít nhất 32 ký tự ngẫu nhiên trong Render Environment trước khi khởi động.');
  process.exit(1);
}
const children = new Set();
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  process.exitCode = code;
}
function launch(args, cwd, env) {
  const child = spawn(process.execPath, args, {cwd, env, stdio:'inherit', windowsHide:true});
  children.add(child);
  child.on('error', error => {console.error(error.message); stop(1);});
  child.on('exit', code => {children.delete(child); stop(code || 1);});
  return child;
}
process.on('SIGTERM', () => stop(0));
process.on('SIGINT', () => stop(0));
const env = {...process.env, NODE_ENV:'production'};
launch(['web-ui.mjs'], root, {...env, PORT:'3456'});
let ready = false;
for (let attempt = 0; attempt < 60 && !stopping; attempt++) {
  try {
    const response = await fetch('http://127.0.0.1:3456/api/health', {signal:AbortSignal.timeout(1000)});
    if (response.ok && (await response.json()).ok) {ready = true; break;}
  } catch { /* Wait for backend startup. */ }
  await new Promise(resolve => setTimeout(resolve, 500));
}
if (!stopping) {
  if (!ready) {console.error('Backend không khởi động được trên cổng 3456. Kiểm tra log ở trên.'); stop(1);}
  else launch(['node_modules/next/dist/bin/next', 'start', '-H', '0.0.0.0', '-p', process.env.PORT || '3000'], path.join(root,'dashboard'), env);
}
