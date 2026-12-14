/**
 * Helper for the selftest: start a browser, print its PID and profile folder, then behave as
 * the second argument says. The selftest watches what happens to the browser afterwards.
 *
 *   node hold-browser.mjs <chrome|edge> <mode>
 *
 *   hold    keep running (the selftest kills this process hard: no exit handler can run)
 *   exit    process.exit(3) right away
 *   throw   an uncaught exception after 100 ms
 *   reject  an unhandled promise rejection after 100 ms
 *   close   browser.close() and end normally
 */
import { launch } from '../cdp.mjs';

const [name = 'chrome', mode = 'hold'] = process.argv.slice(2);
const browser = await launch({ browser: name });
await browser.newPage();
process.stdout.write(`BROWSER_PID ${browser.pid}\nPROFILE ${browser.proc.profileDir}\n`, () => {
  if (mode === 'exit') process.exit(3);
  else if (mode === 'throw') setTimeout(() => { throw new Error('deliberate uncaught error'); }, 100);
  else if (mode === 'reject') setTimeout(() => { Promise.reject(new Error('deliberate unhandled rejection')); }, 100);
  else if (mode === 'close') browser.close();
  else setInterval(() => {}, 1000);
});
