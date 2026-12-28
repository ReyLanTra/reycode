#!/usr/bin/env node
import { loadConfig } from './src/config.mjs';
import { parseArgs, HELP } from './src/cli/args.mjs';
import { VERSION } from './src/version.mjs';

let parsed;
try {
  parsed = parseArgs(process.argv.slice(2));
} catch (e) {
  console.error(e.message);
  process.exit(2);
}

if (parsed.mode === 'help') {
  console.log(HELP);
} else if (parsed.mode === 'version') {
  console.log(`ReyCode ${VERSION}`);
} else {
  const cfg = loadConfig(parsed.profile);
  if (parsed.mode === 'doctor') {
    console.log(await (await import('./src/doctor.mjs')).doctor(cfg));
    process.exit(0);
  }
  const { startRepl, chooseMode } = await import('./src/cli/repl.mjs');
  const mode = parsed.mode === 'choose' ? await chooseMode() : parsed.mode;
  if (mode === 'web') (await import('./src/web/server.mjs')).startWeb(cfg, parsed.port);
  else if (mode === 'cli' && process.stdin.isTTY) (await import('./src/cli/tui.mjs')).startTui(cfg);
  else await startRepl(cfg, mode === 'once' ? parsed.prompt : null);
}
