import { start, login, waitIn } from "./harness.mjs";
const h = await start();
const p = await h.device("d1");
await login(p); await waitIn(p);
await p.waitForTimeout(600);
console.log("pill:", await p.textContent("#syncPill"), "| tabs:", await p.$$eval("#tabs button", b => b.map(x => x.textContent).join(",")));
await p.screenshot({ path: "/tmp/claude-0/-home-claude/7743d743-4701-589f-a470-c63a455e7f06/scratchpad/s1.png" });
console.log("errors:", h.errors);
await h.close();
