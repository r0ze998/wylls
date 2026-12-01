// Living map (workstream 07): run one command so that nothing it starts outlives the tool that asked for it.
//
// The tools of this folder that run test files (feed-mutants.mjs; on the living-map branch also unseal-mutants.mjs and run-conservative.mjs) start
// `node --test <file>`: a runner, which starts ANOTHER process for the test file. Twice a test process was found
// left running with no parent — where the test never ends (a rewrite that loops for ever) it then spins at full
// load until somebody stops it by hand:
//   - until 2026-11-23 the tools stopped the runner alone at their cap: 41 such processes were found on this
//     machine that day, 35 of them a day old;
//   - the tools then put each runner in a process group of its own and stopped the whole group — unless the tool was
//     itself ended from outside first: by a signal it did not hear (an alarm, for one), or, for the tool that waits
//     for its runner without doing anything else meanwhile, by any signal at all. A group of its own is not reached
//     by the interrupt a terminal sends to the tool's group either, so for an interrupt from the keyboard this was
//     worse than before (the check of 2026-11-23 at night, its first finding).
// So the tools start the runner through THIS file, which watches over it:
//
//   node run-group.mjs <seconds> <the starter's process id> <command> [args…]
//
// It is to be started `detached` (child_process spawn or spawnSync): it then leads a process group of its own, and
// the command and everything the command starts are in that group. It ends the whole group, itself with it (KILL:
// nothing in the group can refuse),
//   - when the process that started it is gone — it is told which process that is, and asks four times a second
//     whether that is still its parent: a process whose parent has ended is given another one. Where the starter is
//     gone before the first look, the command is not started at all (a first version took whatever parent it found
//     at its first look for its starter: a starter that ended within the thirtieth of a second it takes to start
//     this was never missed — the fourth look of 2026-11-23) —,
//   - when it is sent a signal it can hear (INT, TERM, HUP, ALRM, QUIT),
//   - when `seconds` have passed (a last resort: the tools stop the group at their own cap, which is shorter).
// When the command ends by itself this ends with the command's exit code (1 where a signal ended the command),
// after telling whatever the command left in the group to end (TERM: a process that does not mind TERM stays — the
// tools KILL the group themselves once a run has ended).
// NOT covered: this process and the tool both ended by KILL, which neither can hear; a process that leaves the group
// on purpose (a test that starts a detached process of its own); and the quarter of a second, at the most, between
// the tool's end and the next look at the parent.
// Started without `detached` there is no group of its own: it then ends the command alone, and what the command
// started is left as it is.
import { spawn } from 'node:child_process';

const [secs, starter, command, ...args] = process.argv.slice(2), cap = Number(secs), parent = Number(starter);
if (!(cap > 0) || !Number.isInteger(parent) || !(parent > 0) || !command) { console.error('usage: node run-group.mjs <seconds> <the starter\'s process id> <command> [args…]'); process.exit(2); }
// (the starter is gone already: nothing is started)
if (process.ppid !== parent) { console.error('# run-group: the process that was to start this is gone'); process.exit(1); }
let child = null, leaving = false;
/** End the whole group, this process with it; where this leads no group, the command alone. */
function sweep(why) {
  if (leaving) return;
  leaving = true;
  try { process.stderr.write(`# run-group: ${why}\n`); } catch { /* nobody listens any more */ }
  try { process.kill(-process.pid, 'SIGKILL'); } catch { /* no group of its own: started without `detached` */ }
  try { child?.kill('SIGKILL'); } catch { /* it has ended */ }
  process.exit(1);
}
// (the signals are listened for BEFORE the command is started: one that came between the two would have ended this
// process by itself, with the command started and nobody watching it — the fifth check, 2026-11-23, by reading)
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGALRM', 'SIGQUIT']) process.on(s, () => sweep(`ended by ${s}`));
child = spawn(command, args, { stdio: ['ignore', 'inherit', 'inherit'] });
const watch = setInterval(() => { if (process.ppid !== parent) sweep('the process that started this is gone'); }, 250);
const last = setTimeout(() => sweep(`not ended in ${cap} s`), cap * 1000);
child.on('error', e => { console.error(`run-group: ${e.message}`); process.exit(127); });
child.on('exit', (code, signal) => {
  clearInterval(watch);
  clearTimeout(last);
  // (from here a signal is not minded: the one sent to the group below reaches this process too)
  leaving = true;
  try { process.kill(-process.pid, 'SIGTERM'); } catch { /* no group of its own */ }
  setImmediate(() => process.exit(code ?? (signal ? 1 : 0)));
});
