// 31 Dec 2026 (Philip: "how much did each book cost"): every AI call made while the server works on a library book is
// added up for that book (AsyncLocalStorage carries the book's id through the request and the work it starts), and
// the total is kept in the book's autopilot state (st.cost, US$) whenever that state is saved.
const { AsyncLocalStorage } = require('async_hooks');
const als = new AsyncLocalStorage(), pending = {};
const run = (id, fn) => (id ? als.run({ id: String(id) }, fn) : fn());
function add(usd) { const s = als.getStore(); if (s && s.id && usd > 0) pending[s.id] = (pending[s.id] || 0) + usd; }
function take(id) { const v = pending[id] || 0; delete pending[id]; return v; }
const none = (fn) => als.run({}, fn); // job work: its cost is in the job's own report, added when the job is merged
const enter = (id) => { if (id) als.enterWith({ id: String(id) }); };
module.exports = { run, none, enter, add, take };
