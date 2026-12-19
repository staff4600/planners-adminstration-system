/* ============================================================================
   PLANNERS - app.js
   ----------------------------------------------------------------------------
   This file contains ALL the logic of the app (the JavaScript).
   Files:  index.html = the skeleton   styles.css = the looks   app.js = the brain
   Keep the three files in the SAME folder and open index.html.

   HOW THE APP WORKS IN ONE PICTURE
       1. DATA        arrays such as USERS, JOURNALS, TASKS live in memory and are
                      saved to the Supabase online database by saveAll().
       2. VIEW        functions named viewXxx() read the data and RETURN HTML TEXT.
       3. RENDER      render() puts that text into <div id="main"> (innerHTML).
       4. ACTION      buttons call functions, e.g. onclick="postJournal()". The
                      function changes the data, calls saveAll() and then render().
       5. REPEAT      the screen is rebuilt from the data every time.
   So to change what you see: change the data, then call render().

   NAMES YOU WILL SEE
       viewXxx()    builds a whole screen (tab)        openXxx()   opens a pop-up
       xxxHtml()    returns a piece of HTML text       saveXxx()   validates and saves
       addXxx()     creates a new item                 canXxx()    permission check

   JAVASCRIPT CHEAT SHEET (everything this file uses)
       const x = 5;            a value that is never re-assigned
       let y = 5;              a value that changes later
       `Hello ${name}`         template literal: text between backticks where ${...}
                               inserts a value. Almost all HTML here is written this way.
       (a, b) => a + b         arrow function: a short function with no name
       list.map(x => ...)      makes a NEW list by changing every item
       list.filter(x => ...)   keeps only the items that pass the test
       list.find(x => ...)     returns the FIRST item that passes (or undefined)
       list.reduce((s,x) => s + x, 0)   adds everything up into one value
       list.some(x => ...)     true if at least one item passes
       list.forEach(x => ...)  does something for every item
       a || b                  use a, but if a is empty use b      a && b   both must be true
       cond ? one : two        short if/else
       obj.name  /  obj['name']  read a field of an object
       { ...old, name: 'x' }   copy an object and change one field
       document.getElementById('id')   finds an element of the page
       element.value           what is typed in an input      element.innerHTML   its HTML
       onclick="save()"        written in the HTML text: runs save() when clicked
       async / await           wait for something slow (like saving a file) without freezing
       localStorage            small storage in the browser: setItem(key, text) / getItem(key)
       JSON.stringify(x)       turns data into text      JSON.parse(text)   turns it back

   FINDING THINGS: every part has a numbered banner like "11. RENDER MAIN". Use
   your editor's search (Ctrl+F) for the number or the function name.

   ADDING A FEATURE (the usual recipe)
       1. add the data (a new array, then load it and save it in saveAll())
       2. write a viewXxx() that returns the HTML
       3. add a tab in render() (menus list + the if/else chain)
       4. write the action function: change data -> saveAll() -> render()
   ============================================================================ */

/* ========================================================================
   1. DATA (in memory; saved to the Supabase online database)
   ----------------------------------------------------------------------
   WHAT: The app's data. Everything the app shows lives in a few arrays (USERS, JOURNALS,
         TASKS ...).
   HOW : After sign-in, loadAll() (section 4) fills these arrays with the rows the signed-in
         person is ALLOWED to see. When something changes we call saveAll(), which sends
         only the differences to the database.
   SEE : Nothing visible. This is the live copy behind every screen.
   ======================================================================== */

let USERS = [];             // members            (database table: profiles + profile_private)
let JOURNALS = [];          // journal entries    (journals)
let TASKS = [];             // tasks              (tasks)
let NOTIFICATIONS = [];     // my notifications   (notifications)
let AUDIT = [];             // audit trail        (audit_log)
let SET = {};               // company settings   (settings)
let DOCSUBS = [];           // role documents     (docsubs)
let MESSAGES = [];          // my messages        (messages)
let FILES = [];             // library files I may see (files)
let SHARES = [];            // who each file was sent to (file_shares)
let TRASH = [];             // Recycle Bin, Admin only (trash)
let CUSTOM_ACCOUNTS = [];   // accounts added by the Accountant: debtors, creditors, others (custom_accounts)

let CURR = null;                 // the signed-in user
window.tab = 'home';
let ACCOUNT_GROUP_STATE = {};    // categories that are open on the Accounts screen


/* ========================================================================
   2. CHART OF ACCOUNTS
   ----------------------------------------------------------------------
   WHAT: The chart of accounts: every account the accountant can post to, grouped by
         type (Assets, Liabilities, Equity, Income, Expenses).
   HOW : ACCOUNTS is an object inside an object: ACCOUNTS[type][group] = [list of
         account names].
   SEE : The account lists in the Accounts tab and the account dropdowns in the Journal.
   ======================================================================== */

const ACCOUNTS = {
  ASSETS: {
    "Current Assets": ["Cash","Bank","Inventory","Prepaid Expenses","Short-term Investments"],
    "Debtors": ["Accounts Receivable / Debtors"],
    "Non-Current Assets": ["Land","Buildings","Motor Vehicles","Furniture & Fixtures","Computers & Equipment","Other Equipment"]
  },
  LIABILITIES: {
    "Current Liabilities": ["Accrued Expenses","Tax Payable","Short-term Loan"],
    "Creditors": ["Accounts Payable / Creditors"],
    "Non-Current Liabilities": ["Long-term Loan","Mortgage","CONTRIBUTION"]
  },
  EQUITY: {
    "Capital / Equity": ["Owner Capital","Drawings","Retained Earnings"]
  },
  INCOME: {
    "Income": ["Sales","Service Income","Other Income"]
  },
  EXPENSES: {
    "Operating Expenses": ["Rent","Salaries","Electricity","Water","Transport","Marketing","Office Expenses","Telephone & Internet","Insurance","Depreciation","Other Expenses"]
  }
};

// Copy of the standard accounts. loadAll() uses it to rebuild ACCOUNTS from scratch
// before adding the custom accounts that are stored online.
const BASE_ACCOUNTS = JSON.parse(JSON.stringify(ACCOUNTS));


/* ========================================================================
   2B. COMPANIES AND REPORT PERIOD
   ----------------------------------------------------------------------
   WHAT: Several companies can be kept in this one system, each with its own books
         (journals and extra accounts). Reports can be limited to a day, week, month and so on.
   HOW : Every journal and extra account carries a companyId. ACTIVE_COMPANY is the company I am
         looking at; allLines() (the source of every number) uses only that company's journals.
         For reports, SCOPE narrows the journals further by date (see withScope).
   SEE : A company switcher at the top of the side menu (when there is more than one company),
         Settings > Companies (Admin), and a "Period" box on the Reports page.
   ======================================================================== */

let COMPANIES = [];            // [{ id, name }]   (table companies)
let ACTIVE_COMPANY = 'main';   // the company I am looking at now
let SCOPE = null;              // when set, allLines() keeps only the journals that pass it
let REPORT_RANGE = { key:'all', from:'', to:'' };   // period chosen on the Reports page (YYYY-MM-DD)
let REPORT_KIND = 'none';      // how the open report uses the period: 'period', 'upto' or 'none'

const companyOf = x => x.companyId || 'main';                        // old rows have no company: they belong to 'main'
const companyJournals = () => JOURNALS.filter(j => companyOf(j) === ACTIVE_COMPANY);
const companyAccounts = () => CUSTOM_ACCOUNTS.filter(a => companyOf(a) === ACTIVE_COMPANY);
const scopedJournals  = () => companyJournals().filter(j => !SCOPE || SCOPE(j));
const accRowId = a => a._rowId || companyOf(a) + '|' + a.name;      // database id of an extra account

/** Name of a company (the active one by default). */
function coName(id){
  const c = COMPANIES.find(x => x.id === (id || ACTIVE_COMPANY));
  return c ? c.name : (SET.name || 'PLANNERS');
}

/* ---- Report period ---- */

const REPORT_PRESETS = [
  ['all','All time'], ['today','Today'], ['yesterday','Yesterday'], ['week','This week'], ['lastweek','Last week'],
  ['month','This month'], ['lastmonth','Last month'], ['quarter','This quarter'], ['year','This year'],
  ['lastyear','Last year'], ['custom','Custom range']
];

const pad2 = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const fmtDay = s => new Date(s + 'T00:00:00').toLocaleDateString();

/**
 * First and last day of a period such as "this week". Weeks run Monday to Sunday.
 * "now" is only used by the tests; normally it is today.
 */
function presetRange(key, now){
  const t = now ? new Date(now) : new Date();
  const Y = t.getFullYear(), M = t.getMonth(), D = t.getDate();
  const day = (y, m, d) => new Date(y, m, d);
  const back = (t.getDay() + 6) % 7;                      // days since Monday
  if(key === 'today')     return { from:ymd(t), to:ymd(t) };
  if(key === 'yesterday') return { from:ymd(day(Y, M, D - 1)), to:ymd(day(Y, M, D - 1)) };
  if(key === 'week')      return { from:ymd(day(Y, M, D - back)), to:ymd(day(Y, M, D - back + 6)) };
  if(key === 'lastweek')  return { from:ymd(day(Y, M, D - back - 7)), to:ymd(day(Y, M, D - back - 1)) };
  if(key === 'month')     return { from:ymd(day(Y, M, 1)), to:ymd(day(Y, M + 1, 0)) };
  if(key === 'lastmonth') return { from:ymd(day(Y, M - 1, 1)), to:ymd(day(Y, M, 0)) };
  if(key === 'quarter'){ const q = Math.floor(M / 3) * 3; return { from:ymd(day(Y, q, 1)), to:ymd(day(Y, q + 3, 0)) }; }
  if(key === 'year')      return { from:ymd(day(Y, 0, 1)), to:ymd(day(Y, 11, 31)) };
  if(key === 'lastyear')  return { from:ymd(day(Y - 1, 0, 1)), to:ymd(day(Y - 1, 11, 31)) };
  return { from:'', to:'' };                              // all time
}

/** The Period box on the Reports page: a list of ready-made periods, or your own dates. */
function reportPeriodCardHtml(){
  const r = REPORT_RANGE;
  return `
<div class="card">
  <h4 style="margin:0 0 8px;">Period</h4>
  <select onchange="setReportPeriod(this.value)">
    ${REPORT_PRESETS.map(([k, l]) => `<option value="${k}" ${r.key === k ? 'selected' : ''}>${l}</option>`).join('')}
  </select>
  ${r.key === 'custom' ? `
  <div class="form-grid" style="margin-top:4px;">
    <div><label style="font-size:11px;">From</label><input type="date" value="${esc(r.from)}" onchange="setCustomDate('from', this.value)"></div>
    <div><label style="font-size:11px;">To</label><input type="date" value="${esc(r.to)}" onchange="setCustomDate('to', this.value)"></div>
  </div>` : ''}
  <p class="muted no-tr" style="font-size:12px;margin:10px 0 0;">${esc(coName())} | ${periodText('period')}</p>
</div>`;
}

/** Picks a ready-made period (or "Custom range") and redraws. */
function setReportPeriod(key){
  REPORT_RANGE = key === 'custom' ? { key, from:REPORT_RANGE.from, to:REPORT_RANGE.to } : Object.assign({ key }, presetRange(key));
  render();
}

/** Sets the start or the end of a custom range. */
function setCustomDate(which, value){
  REPORT_RANGE[which] = value;
  REPORT_RANGE.key = 'custom';
  render();
}

// Three ways to look at the journals, depending on the report:
const inPeriod    = j => (!REPORT_RANGE.from || j.date >= REPORT_RANGE.from) && (!REPORT_RANGE.to || j.date <= REPORT_RANGE.to);   // only the period
const upToEnd     = j => !REPORT_RANGE.to || j.date <= REPORT_RANGE.to;                                                              // everything until the end date
const beforeStart = j => !!REPORT_RANGE.from && j.date < REPORT_RANGE.from;                                                          // everything before the start
const tsInPeriod  = ts => { const d = ymd(new Date(ts)); return (!REPORT_RANGE.from || d >= REPORT_RANGE.from) && (!REPORT_RANGE.to || d <= REPORT_RANGE.to); };
const reportJournals = () => companyJournals().filter(inPeriod);

/**
 * Runs a calculation with only some journals counted.
 * 'period' = inside the period (income, expenses, cash flow), 'upto' = until the end date
 * (balances, balance sheet), 'before' = before the start (balance brought forward).
 */
function withScope(kind, fn){
  const old = SCOPE;
  SCOPE = kind === 'period' ? inPeriod : kind === 'upto' ? upToEnd : kind === 'before' ? beforeStart : null;
  try{ return fn(); }
  finally{ SCOPE = old; }
}

/** The period line printed on every report: "01/10/2026 - 31/10/2026" or "As at 31/10/2026". */
function periodText(kind){
  const r = REPORT_RANGE;
  if(kind === 'upto') return r.to ? 'As at ' + fmtDay(r.to) : 'As at today';
  if(!r.from && !r.to) return 'All time';
  return (r.from ? fmtDay(r.from) : 'Start') + ' - ' + (r.to ? fmtDay(r.to) : 'today');
}

/** Switches the company I am looking at (only for me; it does not change anything for others). */
function switchCompany(id){
  if(!COMPANIES.some(c => c.id === id)) return;
  ACTIVE_COMPANY = id;
  localStorage.setItem('pl_co_' + AUTH_UID, id);
  rebuildAccounts();
  closeDrawer();
  render();
}

/** Settings > Companies (Admin only): add, rename and delete companies. */
function companiesPageHtml(){
  const used = id => JOURNALS.filter(j => companyOf(j) === id).length;
  return `
<div class="card">
  <h4 style="margin:0 0 4px;">Add Company</h4>
  <p class="muted" style="font-size:12px;margin:0;">Each company has its own journals, accounts and reports. Members and positions are shared.</p>
  <input id="newCompany" placeholder="Company name" maxlength="80">
  <button class="btn btn-green" onclick="addCompany()">Add Company</button>
</div>
<div class="card">
  ${COMPANIES.map(c => `
  <div class="row">
    <div style="min-width:0;">
      <b class="no-tr" style="font-size:13px;word-break:break-word;">${esc(c.name)}</b>
      ${c.id === ACTIVE_COMPANY ? '<span class="badge badge-green">Active</span>' : ''}<br>
      <small class="muted">${used(c.id)} journal entries</small>
    </div>
    <div class="lib-actions">
      <button class="small-btn" onclick="openRenameCompany('${c.id}')">Rename</button>
      ${c.id !== 'main' && !used(c.id) && !CUSTOM_ACCOUNTS.some(a => companyOf(a) === c.id)
        ? `<button class="small-btn btn-red" onclick="askDeleteCompany('${c.id}')">Delete</button>` : ''}
    </div>
  </div>`).join('')}
</div>`;
}

/** Adds a company (Admin only). */
function addCompany(){
  if(!isAdmin()) return;
  const name = document.getElementById('newCompany').value.trim();
  if(name.length < 2){ notice('Enter the company name (at least 2 letters).'); return; }
  if(COMPANIES.some(c => c.name.toLowerCase() === name.toLowerCase())){ notice('A company with this name already exists.'); return; }
  COMPANIES.push({ id:'co-' + Math.random().toString(36).slice(2, 8), name });
  AUDIT.push({ id:newId('A'), action:'ADD COMPANY', journalNo:'-', by:CURR.regNo, byName:CURR.name, date:Date.now(), details:name });
  saveAll();
  render();
  notice('Company added.', 'ok');
}

/** Pop-up: change a company's name. */
function openRenameCompany(id){
  const c = COMPANIES.find(x => x.id === id);
  if(!isAdmin() || !c) return;
  showModal(`
<button class="close" onclick="closeModal()">Close</button>
<h3 style="margin-top:0;">Rename</h3>
<input id="renameCompany" value="${esc(c.name)}" maxlength="80">
<button class="btn btn-green" onclick="saveCompanyName('${c.id}')">Save</button>`);
}

function saveCompanyName(id){
  const c = COMPANIES.find(x => x.id === id);
  const name = document.getElementById('renameCompany').value.trim();
  if(!isAdmin() || !c) return;
  if(name.length < 2){ notice('Enter the company name (at least 2 letters).'); return; }
  if(COMPANIES.some(x => x.id !== id && x.name.toLowerCase() === name.toLowerCase())){ notice('A company with this name already exists.'); return; }
  c.name = name;
  AUDIT.push({ id:newId('A'), action:'RENAME COMPANY', journalNo:'-', by:CURR.regNo, byName:CURR.name, date:Date.now(), details:name });
  saveAll();
  closeModal();
  render();
}

/** Pop-up: confirm deleting an empty company. */
function askDeleteCompany(id){
  const c = COMPANIES.find(x => x.id === id);
  if(!isAdmin() || !c || id === 'main') return;
  showModal(`
<h3 style="margin-top:0;">Delete company?</h3>
<p class="no-tr" style="font-size:13px;">${esc(c.name)}</p>
<button class="btn btn-red" onclick="confirmDeleteCompany('${c.id}')">Yes, delete</button>
<button class="btn" onclick="closeModal()">Cancel</button>`);
}

function confirmDeleteCompany(id){
  if(!isAdmin() || id === 'main') return;
  if(JOURNALS.some(j => companyOf(j) === id) || CUSTOM_ACCOUNTS.some(a => companyOf(a) === id)){
    notice('This company still has records, so it cannot be deleted.');
    return;
  }
  COMPANIES = COMPANIES.filter(c => c.id !== id);
  if(ACTIVE_COMPANY === id){ ACTIVE_COMPANY = 'main'; rebuildAccounts(); }
  saveAll();
  closeModal();
  render();
}

// Reports use the chosen company and period. Each report below is wrapped so that it counts
// only the right journals: 'period' = inside the dates, 'upto' = until the end date.
const REPORT_SCOPES = {
  journalReport:'period', ledgerReport:'period', trialReport:'upto', incomeReport:'period', balanceReport:'upto',
  cashReport:'upto', cashFlowReport:'period', receivableReport:'upto', payableReport:'upto', capitalReport:'upto', auditReport:'period'
};
Object.keys(REPORT_SCOPES).forEach(name => {
  const original = window[name];
  window[name] = function(){
    REPORT_KIND = REPORT_SCOPES[name];
    try{ return withScope(REPORT_KIND, () => original.apply(this, arguments)); }
    finally{ REPORT_KIND = 'none'; }
  };
});


/* ========================================================================
   3. ACCOUNT TYPE HELPERS
   ----------------------------------------------------------------------
   WHAT: Two tiny lookups: which TYPE and which GROUP does an account name belong to?
   HOW : They loop through ACCOUNTS until the name is found.
   SEE : Nothing directly. Reports and balances use them to decide on which side an
         account counts.
   ======================================================================== */

/**
 * Returns the TYPE of an account (ASSETS, LIABILITIES, EQUITY, INCOME or EXPENSES).
 *
 * HOW IT WORKS: Loops through ACCOUNTS until it finds the name.
 */
function accountCategory(account){
  for(const cat in ACCOUNTS){
    for(const group in ACCOUNTS[cat]){
      if(ACCOUNTS[cat][group].includes(account)) return cat;
    }
  }
  return 'EXPENSES';
}

/**
 * Returns the GROUP of an account, for example "Current Assets".
 *
 * HOW IT WORKS: Same search as accountCategory.
 */
function accountGroup(account){
  for(const cat in ACCOUNTS){
    for(const group in ACCOUNTS[cat]){
      if(ACCOUNTS[cat][group].includes(account)) return group;
    }
  }
  return '';
}


/* ========================================================================
   4. SAVING AND LOADING (Supabase)
   ----------------------------------------------------------------------
   WHAT: The link between the app and the online database. Nothing else in this file
         talks to the internet except the file helpers in section 22E.
   HOW : loadAll() downloads the data the signed-in person may see. saveAll() compares
         the arrays with the last copy from the server and sends only what changed
         (insert / update / delete). The database itself decides who may do what (Row
         Level Security), so a hacked browser still cannot break the rules.
   SEE : Nothing, except a red message if the server refuses a change. Every device sees
         the same data, and screens refresh by themselves every 20 seconds.
   ======================================================================== */

const SUPABASE_URL = 'https://sowlgrcgzchbvfzsloay.supabase.co';
const SUPABASE_KEY = 'sb_publishable_ohh7bp7lpI4_0x4ORgvgRg_WgdXWva4';   // public key: safe to keep in the page
const EMAIL_DOMAIN = 'planners.co.tz';   // a Reg Number becomes an e-mail: PMN-002 -> pmn-002@planners.co.tz

// The Supabase library is loaded in index.html. If it failed to load, sb stays null.
const sb = window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY) : null;

const regToEmail = reg => String(reg).trim().toLowerCase() + '@' + EMAIL_DOMAIN;

/*
 * SECURITY: values from the database are untrusted (a member could edit their own rows with
 * developer tools). Some ids end up inside onclick="..." and the photo inside src="...", where
 * escaping text is NOT enough. So loadAll() accepts only plain ids and real image data.
 */
const SAFE_ID = /^[A-Za-z0-9._-]{1,80}$/;
const FILE_ID_OK = /^PMN-\d{3}\/[A-Za-z0-9._-]{1,80}$/;       // a storage path: PMN-002/F-123
const newId = p => p + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
const safeRows = list => list.filter(x => x && SAFE_ID.test(String(x.id)));
const safePhoto = p => (typeof p === 'string' && p.length < 400000 &&
  /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(p)) ? p : null;

let AUTH_UID = null;     // the Supabase user id of the person signed in
let AUTH_LAST = null;    // when this person last signed in (shown on the Security page)
let MISSING = [];        // new tables that are not in the database yet (migration not run)
let LAST = {};           // what the server had the last time we looked (used to find the changes)

/*
 * One entry per collection that is saved with the generic compare-and-send logic.
 *   table : the database table            row(x) : how an item becomes a database row
 *   upd(x): the columns an UPDATE may send (leave out to forbid updates)
 *   ins / del : may new items be inserted / may items be deleted
 */
const SYNC = {
  companies:     { table:'companies', get:() => COMPANIES, ins:true, del:true,
                   row: c => ({ id:c.id, name:c.name }),
                   upd: c => ({ name:c.name }) },
  journals:      { table:'journals', get:() => JOURNALS, ins:true, del:true,
                   row: j => ({ id:j.id, journal_no:j.journalNo, company_id:companyOf(j), data:j }),
                   upd: j => ({ journal_no:j.journalNo, data:j }) },
  accounts:      { table:'custom_accounts', get:() => CUSTOM_ACCOUNTS, id: accRowId, ins:true, del:true,
                   row: a => ({ id:accRowId(a), company_id:companyOf(a), data:a }),
                   upd: a => ({ data:a }) },
  files:         { table:'files', get:() => FILES, ins:true, del:true,
                   row: f => ({ id:f.id, owner_reg:f.owner, name:f.name, size:f.size, mime:f.mime || '', source:f.source || 'library' }) },
  shares:        { table:'file_shares', get:() => SHARES, ins:true, del:true,
                   row: s => ({ id:s.id, file_id:s.fileId, from_reg:s.from, to_reg:s.to, note:s.note || '' }) },
  contributions: { table:'contributions', get:() => CONTRIBUTIONS, ins:true, del:true,
                   row: c => ({ id:c.id, company_id:companyOf(c), reg_no:c.regNo, month:c.month, amount:c.amount, paid_on:c.paidOn || null,
                                note:c.note || '', journal_no:c.journalNo || null, recorded_by:c.by || null }),
                   upd: c => ({ reg_no:c.regNo, month:c.month, amount:c.amount, paid_on:c.paidOn || null, note:c.note || '', journal_no:c.journalNo || null }) },
  tasks:         { table:'tasks', get:() => TASKS, ins:true, del:true,
                   row: t => ({ id:t.id, assigned_to:t.assignedTo, data:t }),
                   upd: t => ({ assigned_to:t.assignedTo, data:t }) },
  docsubs:       { table:'docsubs', get:() => DOCSUBS, ins:true, del:true,
                   row: d => ({ id:d.id, reg_no:d.regNo, data:d }) },
  notifications: { table:'notifications', get:() => NOTIFICATIONS, ins:true, del:true,
                   row: n => ({ id:n.id, reg_no:n.regNo, data:{ title:n.title, message:n.message, type:n.type, date:n.date }, read:!!n.read }),
                   upd: n => ({ read:!!n.read }) },
  messages:      { table:'messages', get:() => MESSAGES, ins:true, del:false,
                   row: m => ({ id:m.id, from_reg:m.from, to_reg:m.to, data:{ text:m.text, date:m.date, file:m.file || null, fwd:m.fwd || null },
                                read:!!m.read, delivered:!!m.delivered }),
                   upd: m => ({ read:!!m.read, delivered:!!m.delivered }) }
};

// Members are stored in two tables: public details (everyone can read) and private ones (only me and the Admin)
const profileRow = u => ({
  role: u.role,
  must_change: !!u.mustChange,
  photo_status: u.photoStatus || 'none',
  data: { name:u.name, firstName:u.firstName, middleName:u.middleName, lastName:u.lastName,
          phone:u.phone, email:u.email, gender:u.gender, photo:u.photo || null, joined:u.joined, hideSeen:!!u.hideSeen }
});
const privateRow = u => ({
  user_id: u.uid,
  data: { dob:u.dob, address:u.address, emergencyName:u.emergencyName, emergencyPhone:u.emergencyPhone, bio:u.bio }
});

// Settings are split in two rows so that the Accountant may write only the balance warning
const settingsApp = () => { const o = {}; Object.keys(SET).forEach(k => { if(k !== 'balanceSig') o[k] = SET[k]; }); return o; };

/**
 * Sends one collection's changes to the database.
 *
 * HOW IT WORKS: Builds the current rows, compares each with the copy in LAST and then
 * INSERTs new ones, UPDATEs changed ones and DELETEs missing ones.
 */
async function syncCollection(key){
  const cfg = SYNC[key];
  const idOf = cfg.id || (x => x.id);
  const last = LAST[key] || {};
  const rows = {}, now = {}, items = {};

  cfg.get().forEach(it => {
    const id = idOf(it);
    rows[id] = cfg.row(it); now[id] = JSON.stringify(rows[id]); items[id] = it;
  });

  for(const id in now){
    if(!(id in last)){
      if(cfg.ins){
        const { error } = await sb.from(cfg.table).insert(rows[id]);
        if(error) throw error;
      }
    }else if(last[id] !== now[id] && cfg.upd){
      const { error } = await sb.from(cfg.table).update(cfg.upd(items[id])).eq('id', id);
      if(error) throw error;
    }
    last[id] = now[id];
  }
  if(cfg.del){
    for(const id in last){
      if(!(id in now)){
        const { error } = await sb.from(cfg.table).delete().eq('id', id);
        if(error) throw error;
        DELETED_SOMETHING = true;
        delete last[id];
      }
    }
  }
  LAST[key] = last;
}

/** The audit trail is append-only: send every entry that has not been sent yet. */
async function syncAudit(){
  for(const a of AUDIT){
    if(a._sent || typeof a.id === 'number') continue;     // numbers come from the database
    const { error } = await sb.from('audit_log').insert({
      by_reg:a.by, by_name:a.byName, action:a.action, journal_no:a.journalNo || null,
      details:a.details || null, old_data:a.oldData || null
    });
    if(error) throw error;
    a._sent = true;
  }
}

/** Members: my own profile, and (Admin only) other members' photo status and removals. */
async function syncUsers(){
  const last = LAST.users || {}, now = {};
  for(const u of USERS){
    if(!u.uid) continue;
    const pj = JSON.stringify(profileRow(u));
    now[u.uid] = pj;
    if(last[u.uid] !== undefined && last[u.uid] !== pj && (u.uid === AUTH_UID || isAdmin())){
      const { error } = await sb.from('profiles').update(profileRow(u)).eq('id', u.uid);
      if(error) throw error;
      last[u.uid] = pj;
    }
    if(u.uid === AUTH_UID){
      const qj = JSON.stringify(privateRow(u));
      if(LAST.private !== qj){
        const { error } = await sb.from('profile_private').upsert(privateRow(u));
        if(error) throw error;
        LAST.private = qj;
      }
    }
  }
  if(isAdmin()){
    for(const uid in last){
      if(!(uid in now)){
        const { error } = await sb.from('profiles').delete().eq('id', uid);   // removes the member's access
        if(error) throw error;
        DELETED_SOMETHING = true;
        delete last[uid];
      }
    }
  }
  LAST.users = last;
}

/** Company settings (Admin) and the balance warning flag (Accountant or Admin). */
async function syncSettings(){
  const appJson = JSON.stringify(settingsApp());
  if(isAdmin() && appJson !== LAST.settingsApp){
    const { error } = await sb.from('settings').update({ data:settingsApp() }).eq('key', 'app');
    if(error) throw error;
    LAST.settingsApp = appJson;
  }
  const balJson = JSON.stringify({ sig: SET.balanceSig || '' });
  if((canRecordFinance() || isAdmin()) && balJson !== LAST.settingsBal){
    const { error } = await sb.from('settings').update({ data:{ sig: SET.balanceSig || '' } }).eq('key', 'balance_sig');
    if(error) throw error;
    LAST.settingsBal = balJson;
  }
}

let SYNC_TIMER = null, SYNC_BUSY = false, SYNC_AGAIN = false, SYNC_PENDING = false;
let DELETED_SOMETHING = false;   // set when a delete was sent; the Admin's Recycle Bin list is then reloaded

/**
 * Saves all changes. Call it after every change, exactly as before.
 *
 * HOW IT WORKS: It only schedules the real work (syncNow) 0.25 s later, so many quick calls
 * become one trip to the server.
 */
function saveAll(){
  if(!CURR || !sb) return;
  SYNC_PENDING = true;
  clearTimeout(SYNC_TIMER);
  SYNC_TIMER = setTimeout(syncNow, 250);
}

/** Does the real saving. If the server refuses, the screen goes back to the server's version. */
async function syncNow(){
  if(SYNC_BUSY){ SYNC_AGAIN = true; return; }
  SYNC_BUSY = true;
  try{
    do{
      SYNC_AGAIN = false;
      await syncUsers();
      for(const key of Object.keys(SYNC)) await syncCollection(key);
      await syncAudit();
      await syncSettings();
    }while(SYNC_AGAIN);
    SYNC_PENDING = false;
    if(DELETED_SOMETHING){ DELETED_SOMETHING = false; if(isAdmin()) await loadTrash(); }
  }catch(e){
    console.error(e);
    SYNC_PENDING = false;
    notice('The server did not accept the change: ' + (e.message || e) + '\nThe screen was refreshed with the saved data.');
    try{ await loadAll(false); render(); }catch(e2){ console.error(e2); }
  }finally{
    SYNC_BUSY = false;
  }
}

/** Waits until everything is saved (used before signing out). */
async function flushSync(){
  clearTimeout(SYNC_TIMER);
  if(SYNC_PENDING && !SYNC_BUSY) await syncNow();
  while(SYNC_BUSY) await new Promise(r => setTimeout(r, 50));
}

/** Puts the standard accounts back and then adds the custom ones saved online. */
function rebuildAccounts(){
  Object.keys(BASE_ACCOUNTS).forEach(cat => Object.keys(BASE_ACCOUNTS[cat]).forEach(g => {
    ACCOUNTS[cat][g] = BASE_ACCOUNTS[cat][g].slice();
  }));
  applyCustomAccounts();
}

/** Remembers what the server has, so saveAll() can later find only the differences. */
function snapshotAll(){
  LAST = {};
  Object.keys(SYNC).forEach(key => {
    const cfg = SYNC[key], idOf = cfg.id || (x => x.id), m = {};
    cfg.get().forEach(it => { m[idOf(it)] = JSON.stringify(cfg.row(it)); });
    LAST[key] = m;
  });
  LAST.users = {};
  USERS.forEach(u => { if(u.uid) LAST.users[u.uid] = JSON.stringify(profileRow(u)); });
  const me = USERS.find(u => u.uid === AUTH_UID);
  LAST.private = me ? JSON.stringify(privateRow(me)) : '';
  LAST.settingsApp = JSON.stringify(settingsApp());
  LAST.settingsBal = JSON.stringify({ sig: SET.balanceSig || '' });
}

/**
 * Downloads everything the signed-in person may see and replaces the arrays.
 *
 * HOW IT WORKS: Runs the queries in parallel. The database filters the rows by the rules
 * written in 01_schema.sql, so each person receives only their own tasks, messages and
 * notifications. light = true skips the members and settings (they rarely change and
 * contain the photos, which are large).
 * Returns false when the signed-in person has no member profile (no access).
 */
async function loadAll(light){
  const get = async (table, order) => {
    let q = sb.from(table).select('*');
    if(order) q = q.order(order, { ascending:true });
    const { data, error } = await q;
    if(error) throw error;
    return data || [];
  };

  // The newer tables come from 04_library_chat_admin.sql. If it was not run yet, carry on without them.
  MISSING = [];
  const getSafe = async (table, order) => {
    try{ return await get(table, order); }
    catch(e){ console.warn(table, e.message); MISSING.push(table); return []; }
  };

  const [journals, accts, tasks, docs, notifs, msgs, audit, files, shares, trash, companies, contributions] = await Promise.all([
    get('journals','created_at'), get('custom_accounts','created_at'), get('tasks','created_at'),
    get('docsubs','created_at'), get('notifications','created_at'), get('messages','created_at'), get('audit_log','at'),
    getSafe('files','created_at'), getSafe('file_shares','created_at'), getSafe('trash','deleted_at'),
    getSafe('companies','created_at'), getSafe('contributions','created_at')
  ]);

  if(!light){
    const [profiles, priv, settings] = await Promise.all([get('profiles'), get('profile_private'), get('settings')]);
    USERS = profiles.map(p => {
      const pv = priv.find(x => x.user_id === p.id);
      return Object.assign({ uid:p.id, regNo:p.reg_no, role:p.role, mustChange:p.must_change, photoStatus:p.photo_status,
                             lastSeen:p.last_seen ? new Date(p.last_seen).getTime() : null },
                           p.data || {}, pv ? pv.data : {});
    });
    USERS = USERS.filter(u => /^PMN-\d{3}$/.test(u.regNo));
    USERS.forEach(u => { u.photo = safePhoto(u.photo); });
    USERS.forEach(ensureProfile);
    SET = {};
    settings.forEach(s => {
      if(s.key === 'app') Object.assign(SET, s.data || {});
      if(s.key === 'balance_sig' && s.data && s.data.sig) SET.balanceSig = s.data.sig;
    });
  }

  JOURNALS        = journals.map(r => Object.assign({}, r.data, { id:r.id, journalNo:r.journal_no, companyId:r.company_id || 'main' }));
  CUSTOM_ACCOUNTS = accts.map(r => Object.assign({}, r.data, { companyId:r.company_id || 'main', _rowId:r.id }));
  COMPANIES       = companies.map(r => ({ id:r.id, name:r.name }));
  CONTRIBUTIONS   = contributions.map(r => ({ id:r.id, companyId:r.company_id || 'main', regNo:r.reg_no, month:r.month, amount:Number(r.amount),
                                              paidOn:r.paid_on || '', note:r.note || '', journalNo:r.journal_no || '', by:r.recorded_by || '' }));
  TASKS           = tasks.map(r => Object.assign({}, r.data, { id:r.id, assignedTo:r.assigned_to }));
  DOCSUBS         = docs.map(r => Object.assign({}, r.data, { id:r.id, regNo:r.reg_no }));
  NOTIFICATIONS   = notifs.map(r => Object.assign({ id:r.id, regNo:r.reg_no }, r.data, { read:r.read }));
  MESSAGES        = msgs.map(r => ({ id:r.id, from:r.from_reg, to:r.to_reg, text:r.data.text, date:r.data.date,
                                      read:r.read, delivered:!!r.delivered, file:r.data.file || null, fwd:r.data.fwd || null }));
  FILES           = files.map(r => ({ id:r.id, owner:r.owner_reg, name:r.name, size:Number(r.size), mime:r.mime || '',
                                      source:r.source, date:new Date(r.created_at).getTime() }));
  SHARES          = shares.map(r => ({ id:r.id, fileId:r.file_id, from:r.from_reg, to:r.to_reg, note:r.note || '',
                                      date:new Date(r.created_at).getTime() }));
  TRASH           = trash.map(r => ({ id:Number(r.id), kind:r.kind, refId:r.ref_id, data:r.data || {}, by:r.deleted_by,
                                      date:new Date(r.deleted_at).getTime() }));
  AUDIT           = audit.map(r => ({ id:r.id, action:r.action, journalNo:r.journal_no || '-', by:r.by_reg,
                                      byName:r.by_name, date:new Date(r.at).getTime(), details:r.details || '', oldData:r.old_data }));

  // companies: only plain ids and short names; always at least the main company
  COMPANIES = COMPANIES.filter(c => SAFE_ID.test(String(c.id)) && typeof c.name === 'string' && c.name.length <= 80);
  if(!COMPANIES.length) COMPANIES = [{ id:'main', name:SET.name || 'PLANNERS' }];
  if(!COMPANIES.some(c => c.id === ACTIVE_COMPANY)){                 // pick the company I used last time
    const saved = localStorage.getItem('pl_co_' + AUTH_UID);
    ACTIVE_COMPANY = COMPANIES.some(c => c.id === saved) ? saved : COMPANIES[0].id;
  }

  CONTRIBUTIONS = CONTRIBUTIONS.filter(c => SAFE_ID.test(String(c.id)) && MONTH_RE.test(c.month) && Number.isFinite(c.amount) && c.amount > 0 && /^PMN-\d{3}$/.test(c.regNo));

  // keep only safe ids / names (see SECURITY note above)
  JOURNALS = safeRows(JOURNALS); TASKS = safeRows(TASKS); DOCSUBS = safeRows(DOCSUBS);
  NOTIFICATIONS = safeRows(NOTIFICATIONS); MESSAGES = safeRows(MESSAGES);
  CUSTOM_ACCOUNTS = CUSTOM_ACCOUNTS.filter(a => a && typeof a.name === 'string' && a.name.length <= 80);
  FILES = FILES.filter(f => FILE_ID_OK.test(String(f.id)));
  SHARES = safeRows(SHARES);
  TRASH = TRASH.filter(t => Number.isFinite(t.id));

  rebuildAccounts();
  CURR = USERS.find(u => u.uid === AUTH_UID) || null;   // point CURR at the fresh copy of me
  snapshotAll();
  applyTheme();
  markDelivered();
  return !!CURR;
}

/* ---- Keeping every device up to date (a quiet check every 20 seconds) ---- */

let POLL_TIMER = null, POLL_COUNT = 0;

const dataHash = () => JSON.stringify([COMPANIES, CONTRIBUTIONS, JOURNALS, TASKS, NOTIFICATIONS, MESSAGES, DOCSUBS, CUSTOM_ACCOUNTS, FILES, SHARES, TRASH.length,
                                       AUDIT.length, USERS.map(u => isOnline(u))]);

function startPolling(){
  clearInterval(POLL_TIMER);
  POLL_TIMER = setInterval(async () => {
    if(!CURR || SYNC_BUSY || SYNC_PENDING || document.hidden) return;
    try{
      POLL_COUNT++;
      const before = dataHash();
      await loadAll(POLL_COUNT % 6 !== 0);        // every 6th check also reloads members and settings
      await beat();                               // tell others I am online
      await refreshSeen();                        // and learn who else is online
      if(!CURR){ logout(); return; }               // my profile was removed
      if(dataHash() !== before) refreshAfterPoll();
    }catch(e){ console.error(e); }
  }, 20000);
}


/** Tells everyone I am online (and when I was last seen), unless I chose to hide it. */
async function beat(){
  if(!CURR || !sb) return;
  try{ await sb.from('profiles').update({ last_seen: CURR.hideSeen ? null : new Date().toISOString() }).eq('id', AUTH_UID); }
  catch(e){ /* presence is optional: ignore errors */ }
}

/** Reads the "last seen" time of every member (a very small query). */
async function refreshSeen(){
  try{
    const { data } = await sb.from('profiles').select('id,last_seen');
    (data || []).forEach(r => {
      const u = USERS.find(x => x.uid === r.id);
      if(u && u.uid !== AUTH_UID) u.lastSeen = r.last_seen ? new Date(r.last_seen).getTime() : null;
    });
  }catch(e){ /* optional */ }
}

/**
 * Marks private messages sent to me as "delivered" (two ticks for the sender).
 * Runs after every download of data.
 */
function markDelivered(){
  if(!CURR) return;
  let changed = false;
  MESSAGES.forEach(m => { if(m.to === CURR.regNo && !m.delivered){ m.delivered = true; changed = true; } });
  if(changed) saveAll();
  if(MISSING.length && isAdmin() && !window.__missingShown){
    window.__missingShown = true;
    notice('Some new database tables are missing (' + MISSING.join(', ') + '). Run the newest SQL files (04 and 05) in Supabase.');
  }
}

/** Redraws after new data arrived, but never while the person is typing in a form. */
function refreshAfterPoll(){
  updateNotificationBadge();
  updateMessageBadge();
  const modalOpen = document.getElementById('modal').classList.contains('show');
  if(modalOpen) return;
  if(window.tab === 'msg'){                         // keep what is being typed in the chat box
    const old = document.getElementById('chatText');
    const text = old ? old.value : '';
    render();
    const box = document.getElementById('chatText');
    if(box && text){ box.value = text; box.focus(); }
    return;
  }
  if(window.tab === 'journal'){                      // keep the form; refresh only the list of entries
    const box = document.getElementById('journalListBox');
    if(box){ box.innerHTML = renderJournalList(); translateDOM(box); }
    return;
  }
  if(window.tab === 'set') return;                   // forms live here: never wipe them
  const active = document.activeElement ? document.activeElement.tagName : '';
  if(['INPUT','TEXTAREA','SELECT'].includes(active)) return;
  render();
}


/* ========================================================================
   5. GENERAL HELPERS
   ----------------------------------------------------------------------
   WHAT: Small helper functions used everywhere: number formatting, safe text,
         permission checks, the green/red message.
   HOW : They are tiny on purpose so the bigger functions stay readable.
   SEE : The green/red message that slides in at the top of the screen (notice) is
         created here.
   ======================================================================== */

/**
 * Formats a number with thousand separators: 1500000 becomes "1,500,000".
 */
function fmt(n){ return Number(n || 0).toLocaleString('en-US'); }

/**
 * Makes text safe to place inside HTML by replacing < > & and quotes.
 *
 * HOW IT WORKS: Always use it on anything a user typed, otherwise someone could inject
 * code.
 */
function esc(t){
  return String(t ?? '')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;').replace(/'/g,'&#039;');
}

/**
 * Returns the full name for a Reg Number (or the Reg Number itself if not found).
 */
function nameOf(regNo){
  const u = USERS.find(x => x.regNo === regNo);
  return u ? u.name : regNo;
}

/**
 * Shows the green (success) or red (error) message at the top of the screen.
 *
 * HOW IT WORKS: Fills <div id="toast"> and hides it again after a few seconds. Type is
 * guessed from the words in the message unless you pass "ok" or "err".
 *
 * IN THE BROWSER: A coloured bar sliding in at the top.
 */
function notice(msg, type){
  // Decide the colour: green (ok) if the message talks about success, otherwise red (err)
  const t = type || (/success|posted|saved|sent|created|changed|marked/i.test(msg) ? 'ok' : 'err');
  const box = document.getElementById('toast');
  box.className = 'toast ' + t;
  box.innerText = tr(msg);
  box.style.display = 'block';
  clearTimeout(window.__toastTimer);
  // Hide the message by itself: errors stay longer (8s) than successes (4.5s)
  window.__toastTimer = setTimeout(() => { box.style.display = 'none'; }, t === 'err' ? 8000 : 4500);
}

// Pick text by language: L('English', 'Kiswahili')
/**
 * Picks the English or Kiswahili version of a text: L('Save', 'Hifadhi').
 *
 * HOW IT WORKS: It is an arrow function: (inputs) => result. LANG is the current language.
 */
const L = (en, sw) => LANG === 'sw' ? sw : en;

/**
 * Returns the current date and time as readable text.
 */
function nowText(){ return new Date().toLocaleString(); }

/**
 * Permission check: only the Accountant (ACC) may record journals and add accounts.
 */
function canRecordFinance(){ return CURR && CURR.role === 'ACC'; }

/**
 * Permission check: only the Accountant may edit a journal.
 */
function canEditFinance(){ return CURR && CURR.role === 'ACC'; }

/**
 * Permission check: only the Admin may delete a journal (but never edit it).
 */
function canDeleteFinance(){ return CURR && CURR.role === 'CEO'; }

/**
 * Permission check: is the signed-in user the CEO / Admin?
 */
function isAdmin(){ return CURR && CURR.role === 'CEO'; }


/* ========================================================================
   6. SESSION (login, logout, first password)
   ----------------------------------------------------------------------
   WHAT: Signing in and out, remembering who is signed in, and forcing a new password on
         first login.
   HOW : login() searches USERS for a matching Reg Number + password and stores it in
         CURR (the current user).
   SEE : The green login page, and the 'Set Your New Password' window that cannot be
         closed.
   ======================================================================== */

/**
 * Hides the login page and shows the main app.
 *
 * HOW IT WORKS: Switches CSS classes on #loginPage and #appPage.
 *
 * IN THE BROWSER: The screen changes from login to the app.
 */
function showApp(){
  document.getElementById('loginPage').style.display = 'none';
  document.getElementById('appPage').classList.add('active');
  applyMode();
}

/**
 * Checks the Reg Number and password typed on the login page.
 *
 * HOW IT WORKS: Sends them to Supabase Auth (the Reg Number is turned into an e-mail).
 * Supabase checks the password; the app never sees or stores any password. On success we
 * download the data (loadAll) and open the app.
 *
 * IN THE BROWSER: Wrong details: red text under the button. Correct details: the dashboard.
 */
async function login(){
  const err = document.getElementById('err');
  const showErr = msg => { err.style.display = 'block'; err.innerText = msg; };

  // STEP 1: read what the user typed
  const reg  = document.getElementById('uReg').value.trim().toUpperCase();
  const pass = document.getElementById('uPass').value;
  if(!sb) return showErr('Cannot reach the server. Check your internet connection and refresh.');
  if(!reg || !pass) return showErr('Enter your Reg Number and password.');

  err.style.display = 'none';
  setLoginStatus('Signing in...');

  // STEP 2: ask Supabase to check the password
  const { data, error } = await sb.auth.signInWithPassword({ email: regToEmail(reg), password: pass });
  if(error || !data || !data.user){
    setLoginStatus('');
    return showErr('Reg Number or Password is incorrect');
  }

  // STEP 3: download the data this person may see. No profile = no access.
  AUTH_UID = data.user.id;
  AUTH_LAST = data.user.last_sign_in_at || null;
  let ok = false;
  try{ ok = await loadAll(false); }catch(e){ console.error(e); }
  if(!ok){
    await sb.auth.signOut();
    AUTH_UID = null;
    setLoginStatus('');
    return showErr('This account has no access to the system. Ask the Admin.');
  }

  // STEP 4: open the app
  setLoginStatus('');
  showApp();
  render();
  enforcePasswordChange();   // a temporary password must be changed
  checkBooksAndNotify();
  startPolling();
  beat();
}

/** The small grey text on the login card ("Signing in...", "Loading..."). */
function setLoginStatus(text){
  const el = document.getElementById('loginStatus');
  if(el) el.innerText = text;
}

/**
 * Signs the user out.
 *
 * HOW IT WORKS: Makes sure everything is saved, ends the Supabase session and reloads.
 *
 * IN THE BROWSER: Back to the login page.
 */
async function logout(){
  try{ await flushSync(); if(sb) await sb.auth.signOut(); }catch(e){ console.error(e); }
  location.reload();
}

/**
 * Runs when the page opens: if a Supabase session is still valid, go straight into the app.
 */
async function restoreSession(){
  if(!sb) return;
  setLoginStatus('Loading...');
  try{
    const { data } = await sb.auth.getSession();
    if(!data || !data.session){ setLoginStatus(''); return; }
    AUTH_UID = data.session.user.id;
    AUTH_LAST = data.session.user.last_sign_in_at || null;
    const ok = await loadAll(false);
    if(!ok){ await sb.auth.signOut(); AUTH_UID = null; setLoginStatus(''); return; }
    setLoginStatus('');
    showApp();
    render();
    enforcePasswordChange();
    checkBooksAndNotify();
    startPolling();
    beat();
  }catch(e){
    console.error(e);
    setLoginStatus('');
  }
}

/**
 * Forces users with a temporary password to choose their own before using the app.
 *
 * HOW IT WORKS: Shows a modal and closeModal() refuses to close it until mustChange is
 * false.
 *
 * IN THE BROWSER: A window "Set Your New Password" that cannot be dismissed.
 */
function enforcePasswordChange(){
  if(!CURR || !CURR.mustChange) return;
  showModal(`
    <h3 style="margin-top:0;">Set Your New Password</h3>
    <p class="muted" style="font-size:13px;">
      For security, you must change the password you were given before continuing.
    </p>
    <input id="fpNew" type="password" placeholder="New Password (at least 8 characters)">
    <input id="fpConfirm" type="password" placeholder="Confirm New Password">
    <button class="btn btn-green" onclick="saveForcedPassword()">Save Password</button>
  `);
}

/**
 * Validates and saves the new password from the forced-change window.
 *
 * HOW IT WORKS: Checks length, confirmation and that it differs from the temporary one.
 */
async function saveForcedPassword(){
  const n = document.getElementById('fpNew').value;
  const c = document.getElementById('fpConfirm').value;

  if(n.length < 8)  return notice('Password must have at least 8 characters.');
  if(n !== c)       return notice('Passwords do not match.');

  // Supabase stores the new password (hidden) and refuses the old one if it is the same
  const { error } = await sb.auth.updateUser({ password:n });
  if(error) return notice('Could not change the password: ' + error.message);

  CURR.mustChange = false;
  saveAll();
  await flushSync();
  closeModal();
  render();
  notice('Password changed. Use the new one to sign in from now on.');
}


/* ========================================================================
   7. JOURNAL CALCULATIONS
   ----------------------------------------------------------------------
   WHAT: The accounting arithmetic. Every journal line is a debit or a credit on an
         account; here we add them up.
   HOW : allLines() flattens all journals into one list; the other functions filter and
         sum that list.
   SEE : Nothing directly; the numbers appear on the dashboard and in the reports.
   ======================================================================== */

/**
 * Flattens all journals into one list of {journal, account, debit, credit}.
 *
 * HOW IT WORKS: Every calculation starts from this list.
 */
function allLines(){
  let lines = [];
  scopedJournals().forEach(j => {
    (j.entries || []).forEach(e => {
      lines.push({ journal:j, account:e.account, debit:Number(e.debit || 0), credit:Number(e.credit || 0) });
    });
  });
  return lines;
}

/**
 * Total debit, total credit and the difference for one account.
 *
 * HOW IT WORKS: Filters allLines() by account name and adds the amounts.
 */
function accountTotals(account){
  let debit = 0, credit = 0;
  allLines().filter(x => x.account === account).forEach(x => { debit += x.debit; credit += x.credit; });
  return { debit, credit, balance:debit-credit };
}

/**
 * The balance of an account on its normal side.
 *
 * HOW IT WORKS: Assets and Expenses: debit minus credit. Everything else: credit minus
 * debit. So a normal balance is a positive number.
 */
function naturalBalance(account){
  const t = accountTotals(account);
  const cat = accountCategory(account);
  return (cat === 'ASSETS' || cat === 'EXPENSES') ? t.debit - t.credit : t.credit - t.debit;
}

/**
 * List of every account that has activity with its total debit and credit.
 *
 * HOW IT WORKS: Loops over the whole chart of accounts and skips accounts with no movement.
 */
function trialBalance(){
  const accounts = [];
  Object.keys(ACCOUNTS).forEach(cat => {
    Object.keys(ACCOUNTS[cat]).forEach(group => {
      ACCOUNTS[cat][group].forEach(account => {
        const t = accountTotals(account);
        if(t.debit !== 0 || t.credit !== 0){
          accounts.push({ account, debit:t.debit, credit:t.credit });
        }
      });
    });
  });
  return accounts;
}

/**
 * Sum of all debit amounts in all journals.
 */
function totalDebits(){  return allLines().reduce((sum,x) => sum + x.debit, 0); }

/**
 * Sum of all credit amounts in all journals.
 */
function totalCredits(){ return allLines().reduce((sum,x) => sum + x.credit, 0); }


/* ========================================================================
   8. ACCOUNTING EQUATION
   Assets = Capital + Liabilities
   ----------------------------------------------------------------------
   WHAT: The accounting equation Assets = Liabilities + Capital (+ profit). It is
         checked silently in the background.
   HOW : getFinancialPosition() adds up each type. diagnoseBooks() finds WHY the books
         do not balance and checkBooksAndNotify() tells the accountant.
   SEE : Nothing, until the books are out of balance. Then the Accountant sees a warning
         with what to fix.
   ======================================================================== */

/**
 * Calculates assets, liabilities, capital, income, expenses, profit and whether the books
 * balance.
 *
 * HOW IT WORKS: Adds each account to its type. Profit (income - expenses) is added to
 * equity before comparing with assets.
 *
 * IN THE BROWSER: Feeds the dashboard cards and the reports.
 */
function getFinancialPosition(){
  let assets = 0, liabilities = 0, capital = 0, income = 0, expenses = 0;

  // Add every account to its type. Assets and expenses grow with debits;
  // liabilities, capital and income grow with credits (that is why the minus sign).
  trialBalance().forEach(x => {
    const cat = accountCategory(x.account);
    const net = x.debit - x.credit;

    if(cat === 'ASSETS')           assets += net;
    else if(cat === 'LIABILITIES') liabilities += -net;
    else if(cat === 'EQUITY')      capital += -net;
    else if(cat === 'INCOME')      income += -net;
    else if(cat === 'EXPENSES')    expenses += net;
  });

  // Profit increases equity. Drawings reduce equity.
  const profit = income - expenses;
  const equityIncludingProfit = capital + profit;
  // The check that runs silently: Assets must equal Liabilities + Capital (+ profit)
  const difference = assets - (liabilities + equityIncludingProfit);

  return {
    assets, liabilities, capital, income, expenses, profit,
    equityIncludingProfit, difference,
    balanced: Math.abs(difference) < 0.01
  };
}

/**
 * Finds the cause when the books do not balance and returns a list of tips for the
 * Accountant.
 *
 * HOW IT WORKS: Checks unbalanced journals first, then accounts with an unusual side (for
 * example a negative asset), then the overall difference.
 */
function diagnoseBooks(){
  const pos = getFinancialPosition();
  const tips = [];

  // 1. Journals where Debit does not equal Credit
  companyJournals().forEach(j => {
    const v = validateJournal(j.entries || []);
    if(!v.balanced){
      tips.push(L(`${j.journalNo}: Debit (TZS ${fmt(v.debit)}) does not equal Credit (TZS ${fmt(v.credit)}). Click Edit on that journal and balance it.`, `${j.journalNo}: Debit (TZS ${fmt(v.debit)}) si sawa na Credit (TZS ${fmt(v.credit)}). Bonyeza Edit kwenye journal hiyo na uisawazishe.`));
    }
  });

  // 2. Accounts with an unusual balance
  trialBalance().forEach(x => {
    const cat = accountCategory(x.account);
    const net = x.debit - x.credit;
    if((cat === 'ASSETS' || cat === 'EXPENSES') && net < 0){
      tips.push(L(`${x.account} has a Credit balance (TZS ${fmt(-net)}). Check whether Debit and Credit were swapped, or whether you forgot to record the money or asset that came in first.`, `${x.account} ina salio la Credit (TZS ${fmt(-net)}). Hakiki kama Debit na Credit zilibadilishwa, au umesahau kurekodi pesa au mali iliyoingia kwanza.`));
    }
    if((cat === 'LIABILITIES' || cat === 'INCOME') && net > 0){
      tips.push(L(`${x.account} has a Debit balance (TZS ${fmt(net)}). Check whether Debit and Credit were swapped.`, `${x.account} ina salio la Debit (TZS ${fmt(net)}). Hakiki kama Debit na Credit zilibadilishwa.`));
    }
    if(cat === 'EQUITY' && x.account !== 'Drawings' && net > 0){
      tips.push(L(`${x.account} has a Debit balance (TZS ${fmt(net)}). Check whether Debit and Credit were swapped.`, `${x.account} ina salio la Debit (TZS ${fmt(net)}). Hakiki kama Debit na Credit zilibadilishwa.`));
    }
  });

  // 3. A = C + L difference with no visible cause
  if(!pos.balanced){
    tips.unshift(L(
      `Assets = TZS ${fmt(pos.assets)}, but Capital + Liabilities = TZS ${fmt(pos.equityIncludingProfit + pos.liabilities)}. The difference is TZS ${fmt(Math.abs(pos.difference))}.` +
        (pos.difference > 0 ? ' Assets are too high: you may have forgotten a Credit (Capital, Liability or Income).'
                            : ' Capital + Liabilities are too high: you may have forgotten a Debit (Asset or Expense).'),
      `Assets = TZS ${fmt(pos.assets)}, lakini Capital + Liabilities = TZS ${fmt(pos.equityIncludingProfit + pos.liabilities)}. Tofauti ni TZS ${fmt(Math.abs(pos.difference))}.` +
        (pos.difference > 0 ? ' Assets zimezidi: huenda umesahau Credit (Capital, Liability au Income).'
                            : ' Capital + Liabilities zimezidi: huenda umesahau Debit (Asset au Expense).')));
    if(tips.length === 1){
      tips.push(L('Open Reports > Trial Balance and Audit Trail to see edited journals (EDITED), then check them one by one.', 'Fungua Reports > Trial Balance na Audit Trail kuona journal zilizohaririwa (EDITED), kisha zikague moja moja.'));
    }
  }

  return { pos, tips };
}

/**
 * Sends the Accountant a notification when the books go out of balance (and when they are
 * fixed).
 *
 * HOW IT WORKS: Remembers the last state in SET.balanceSig so the same warning is not sent
 * twice.
 *
 * IN THE BROWSER: A red notification with what to fix.
 */
function checkBooksAndNotify(){
  if(!CURR || !(CURR.role === 'ACC' || CURR.role === 'CEO')) return;   // only they may store the warning flag

  // check the books of EVERY company, not only the one on screen
  const real = ACTIVE_COMPANY, problems = [];
  COMPANIES.forEach(c => {
    ACTIVE_COMPANY = c.id;
    const d = diagnoseBooks();
    if(!d.pos.balanced) problems.push({ c, d });
  });
  ACTIVE_COMPANY = real;

  const sig = problems.length ? problems.map(p => p.c.id + ':' + Math.round(p.d.pos.difference) + '|' + p.d.tips.join('|')).join('||') : 'OK';
  if(SET.balanceSig === sig) return;                     // nothing new
  const wasBad = SET.balanceSig && SET.balanceSig !== 'OK';
  SET.balanceSig = sig;

  USERS.filter(u => u.role === 'ACC').forEach(u => {
    if(problems.length){
      const text = problems.map(p => (COMPANIES.length > 1 ? p.c.name + ': ' : '') + L('Difference is TZS ', 'Tofauti ni TZS ') +
        fmt(Math.abs(p.d.pos.difference)) + L('. What to do: ', '. Cha kufanya: ') + p.d.tips.join(' ')).join('  ');
      addNotification(u.regNo, L('BOOKS DO NOT BALANCE', 'HESABU HAZILINGANI'), text, 'danger');
    }else if(wasBad){
      addNotification(u.regNo, L('Books are balanced again', 'Hesabu zimelingana tena'), L('Your books balance again. Good work!', 'Hesabu zimelingana tena. Kazi nzuri!'), 'success');
    }
  });
  saveAll();
  updateNotificationBadge();
}


/* ========================================================================
   9. JOURNAL VALIDATION
   ----------------------------------------------------------------------
   WHAT: Checks one journal entry: total debit must equal total credit.
   HOW : Adds both columns and compares them (allowing a tiny rounding difference).
   SEE : The 'Balanced / Difference' badge under the journal form and the error when you
         post an unbalanced entry.
   ======================================================================== */

/**
 * Adds the debit and credit columns of a list of lines and says if they match.
 *
 * HOW IT WORKS: Returns {debit, credit, balanced}.
 */
function validateJournal(entries){
  const debit  = entries.reduce((s,e) => s + Number(e.debit || 0), 0);
  const credit = entries.reduce((s,e) => s + Number(e.credit || 0), 0);
  return { debit, credit, balanced: Math.abs(debit-credit) < 0.01 };
}


/* ========================================================================
   10. NOTIFICATIONS
   ----------------------------------------------------------------------
   WHAT: The notification bell: messages from the system to a user (new task, journal
         deleted, books out of balance...).
   HOW : Each notification is an object stored in NOTIFICATIONS with the Reg Number of
         who must see it.
   SEE : The red counter on the Notifications button and the list inside the window that
         opens.
   ======================================================================== */

/**
 * Creates a notification for one user.
 *
 * HOW IT WORKS: Pushes an object into NOTIFICATIONS and saves.
 */
function addNotification(regNo, title, message, type='info'){
  NOTIFICATIONS.push({
    id: 'N-' + Date.now() + '-' + Math.random().toString(36).slice(2),
    regNo, title, message, type, read:false, date:Date.now()
  });
  saveAll();
}

/**
 * How many unread notifications the current user has.
 */
function unreadCount(){
  if(!CURR) return 0;
  return NOTIFICATIONS.filter(n => n.regNo === CURR.regNo && !n.read).length;
}

/**
 * Shows or hides the red counter on the Notifications button.
 */
function updateNotificationBadge(){
  const count = unreadCount();
  const el = document.getElementById('notificationCount');
  if(!el) return;
  if(count){ el.style.display = 'grid'; el.innerText = count; }
  else { el.style.display = 'none'; }
}

/**
 * Opens the notifications list in a pop-up.
 *
 * HOW IT WORKS: New ones are highlighted until "Mark All as Read" is pressed.
 */
function openNotifications(){
  const list = NOTIFICATIONS.filter(n => n.regNo === CURR.regNo).slice().reverse();

  showModal(`
    <button class="close" onclick="closeModal()">Close</button>
    <h3 style="margin-top:0"> Notifications</h3>

    ${list.length ? list.map(n => `
      <div class="notification ${n.type === 'danger' ? 'danger' : ''} ${!n.read ? 'unread' : ''}">
        <b>${esc(n.title)}</b>
        <p style="margin:5px 0;font-size:13px;">${esc(n.message)}</p>
        <small class="muted">${new Date(n.date).toLocaleString()}</small>
      </div>`).join('') : `<div class="empty">No notifications</div>`}

    <button class="btn btn-green" onclick="markNotificationsRead();closeModal()">Mark All as Read</button>
  `);
}

/**
 * Marks all of the current user's notifications as read.
 */
function markNotificationsRead(){
  NOTIFICATIONS.forEach(n => { if(n.regNo === CURR.regNo) n.read = true; });
  saveAll();
  updateNotificationBadge();
}


/* ========================================================================
   11. RENDER MAIN
   ----------------------------------------------------------------------
   WHAT: THE HEART OF THE APP. render() redraws the whole screen for the current tab.
   HOW : It builds the bottom menu, then calls one view function (viewHome,
         viewAccounts, ...) which returns HTML text. That text is put into <div
         id="main">. Whenever data changes we call render() again.
   SEE : Every tab you click. Nothing is 'updated in place': the page is rebuilt from
         the data each time.
   ======================================================================== */

/**
 * Redraws the whole screen. Call it after ANY change to the data.
 *
 * HOW IT WORKS: 1) builds the bottom menu for the role, 2) calls the view function for the
 * open tab, 3) puts the result in #main, 4) updates badges and translates the text.
 *
 * IN THE BROWSER: The visible screen is replaced by the new version.
 */
function render(){
  if(!CURR) return;

  document.getElementById('cName').innerText = coName();
  document.getElementById('rTxt').innerText = roleShort(CURR.role) + ' • ' + CURR.name;

  // STEP 1: the side menu has the same entries for everyone (each page checks the role itself)
  const admin = CURR.role === 'CEO';
  const pendingTasks = TASKS.filter(t => t.assignedTo === CURR.regNo && !t.done).length;
  const menus = [
    ['home','Dashboard',0], ['fin','Accounts',0], ['journal','Journal',0], ['rep','Reports',0],
    ['task', admin ? 'Tasks' : 'My Tasks', pendingTasks], ['lib','Library',0], ['contrib','Contributions',0],
    ['msg','Messages', unreadDirect() + groupUnread()], ['org','Organization',0],
    ['set','Settings',0], ['sec','Security & Privacy',0]
  ];
  if(!menus.find(m => m[0] === window.tab)) window.tab = 'home';

  // STEP 2: draw the side menu: a header with the user, then one button per page
  document.getElementById('drawer').innerHTML = `
    <div class="dr-head">
      <b class="dr-brand">PLANNERS</b><br><small class="muted">ADMINISTRATION SYSTEM</small>
      <div class="dr-user">${avatarHtml(CURR, 40)}<div><b>${esc(CURR.name)}</b><br><small class="muted">${esc(roleShort(CURR.role))}</small></div></div>
      ${COMPANIES.length > 1 ? `<select class="co-select no-tr" onchange="switchCompany(this.value)" aria-label="Company">${COMPANIES.map(c => `<option value="${c.id}" ${c.id === ACTIVE_COMPANY ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>` : ''}
    </div>
    ${menus.map(([k, label, n]) => `
      <button class="dr-item ${window.tab === k ? 'active' : ''}" onclick="go('${k}')">
        <span>${label}</span>${n ? `<em class="nb">${n}</em>` : ''}
      </button>`).join('')}`;

  // STEP 4: ask the correct view function for the HTML of the open tab and put it in #main
  const main = document.getElementById('main');

  if(window.tab === 'home')         main.innerHTML = viewHome();
  else if(window.tab === 'fin')     main.innerHTML = viewAccounts();
  else if(window.tab === 'journal') main.innerHTML = viewJournal();
  else if(window.tab === 'rep')     main.innerHTML = viewReports();
  else if(window.tab === 'task')    main.innerHTML = viewTasks();
  else if(window.tab === 'org')     main.innerHTML = viewOrg();
  else if(window.tab === 'set')     main.innerHTML = viewSettings();
  else if(window.tab === 'msg')     main.innerHTML = viewMessages();
  else if(window.tab === 'lib')     main.innerHTML = viewLibrary();
  else if(window.tab === 'sec')     main.innerHTML = viewSecurity();
  else if(window.tab === 'contrib') main.innerHTML = viewContributions();

  // STEP 5: small updates after drawing (counters, avatar, language)
  updateNotificationBadge();
  updateMessageBadge();
  const av = document.getElementById('topAvatar');
  av.innerHTML = CURR.photo ? `<img src="${CURR.photo}" style="width:100%;height:100%;object-fit:cover">` : 'P';
  translateDOM(document.body);
  const chatBox = document.getElementById('chatBox');
  if(chatBox) chatBox.scrollTop = chatBox.scrollHeight;   // newest message in view
  if(window.tab === 'org') centerOrgChart();
  if(window.tab === 'msg') loadChatImages();
}


/** Opens or closes the side menu. */
function toggleDrawer(){
  document.getElementById('drawer').classList.toggle('open');
  document.getElementById('drawerBg').classList.toggle('show');
}

/** Closes the side menu. */
function closeDrawer(){
  const d = document.getElementById('drawer'), bg = document.getElementById('drawerBg');
  if(d) d.classList.remove('open');
  if(bg) bg.classList.remove('show');
}

/** Goes to a page from the side menu. */
function go(tab){
  window.tab = tab;
  SETTINGS_PAGE = '';
  CHAT_WITH = null;
  closeDrawer();
  render();
  window.scrollTo(0, 0);
}


/* ========================================================================
   12. HOME / DASHBOARD
   (no transaction list here)
   ----------------------------------------------------------------------
   WHAT: The dashboard (Home tab).
   HOW : viewHome() reads the current numbers and returns an HTML string made with a
         template literal (the text between backticks).
   SEE : Financial position, performance, current assets and a task summary. Warnings
         show only when needed.
   ======================================================================== */

/**
 * Builds the dashboard HTML.
 *
 * HOW IT WORKS: Calls getFinancialPosition(), then returns one long template literal.
 * ${...} inside the backticks inserts values.
 *
 * IN THE BROWSER: Financial position, performance, current assets, work summary and (only
 * if needed) a warning.
 */
function viewHome(){
  const b = getFinancialPosition();
  const d = diagnoseBooks();
  const currentAssets = [
    ['Cash',        naturalBalance('Cash')],
    ['Bank',        naturalBalance('Bank')],
    ['Inventory',   naturalBalance('Inventory')],
    ['Debtors',     groupTotal('ASSETS','Debtors')],
    ['Prepaid',     naturalBalance('Prepaid Expenses')],
    ['Investments', naturalBalance('Short-term Investments')]
  ];
  const currentTotal = currentAssets.reduce((s,a) => s + a[1], 0);

  return `
${myMoneyCardHtml()}

<div class="card">
  <h4 style="margin:0 0 12px;">Financial Position</h4>
  <div class="tiles">
    <div class="kpi-card"><small>Assets</small><b>TZS ${fmt(b.assets)}</b></div>
    <div class="kpi-card"><small>Liabilities</small><b>TZS ${fmt(b.liabilities)}</b></div>
    <div class="kpi-card"><small>Capital</small><b>TZS ${fmt(b.equityIncludingProfit)}</b></div>
  </div>
</div>

${CURR.role === 'ACC' && !b.balanced ? `
<div class="alert alert-danger">
  <b>Your books do not balance</b>
  <p style="margin:7px 0;">Difference: <b>TZS ${fmt(Math.abs(b.difference))}</b></p>
  <p style="margin:0 0 5px;"><b>What to do:</b></p>
  <ul style="margin:0;padding-left:18px;font-size:12px;">${d.tips.map(t => `<li style="margin-bottom:5px;">${esc(t)}</li>`).join('')}</ul>
</div>` : ''}

<div class="card">
  <h4 style="margin:0 0 12px;">Performance</h4>
  <div class="tiles">
    <div class="kpi-card"><small>Income</small><b>TZS ${fmt(b.income)}</b></div>
    <div class="kpi-card"><small>Expenses</small><b>TZS ${fmt(b.expenses)}</b></div>
    <div class="kpi-card"><small>${b.profit >= 0 ? 'Net Profit' : 'Net Loss'}</small><b>TZS ${fmt(Math.abs(b.profit))}</b></div>
  </div>
</div>

<div class="card">
  <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;">
    <h4 style="margin:0;">Current Assets</h4>
    <b>TZS ${fmt(currentTotal)}</b>
  </div>
  <div class="tiles">
    ${currentAssets.map(a => `<div class="kpi-card"><small>${a[0]}</small><b style="font-size:15px;">TZS ${fmt(a[1])}</b></div>`).join('')}
  </div>
</div>
`;
}


/* ========================================================================
   13. CHART OF ACCOUNTS
   One button per category shows every account in it.
   The Accountant can add accounts (debtors, creditors and others).
   ----------------------------------------------------------------------
   WHAT: The Accounts tab: every account and its balance, grouped, plus adding new
         accounts such as a debtor or a creditor.
   HOW : ACCOUNT_GROUP_STATE remembers which groups are open. Custom accounts are saved
         in CUSTOM_ACCOUNTS and merged into ACCOUNTS.
   SEE : Big cards per type with a View button, group totals, and an Add Account window
         (Accountant only).
   ======================================================================== */

const groupTotal = (cat, group) => ACCOUNTS[cat][group].reduce((s,a) => s + naturalBalance(a), 0);
const allAccountNames = () => Object.values(ACCOUNTS).flatMap(groups => Object.values(groups).flat());
const customAccount = name => companyAccounts().find(a => a.name === name);

/**
 * Adds the accounts saved by the Accountant (debtors, creditors...) back into ACCOUNTS when
 * the page loads.
 */
function applyCustomAccounts(){
  companyAccounts().forEach(a => {
    const list = ACCOUNTS[a.cat] && ACCOUNTS[a.cat][a.group];
    if(list && !list.includes(a.name)) list.push(a.name);
  });
}

/**
 * Builds the Accounts tab: one card per account type with a total and a View button.
 *
 * HOW IT WORKS: Uses renderAccountCategory for each type.
 */
function viewAccounts(){
  return `
<div class="card">
  <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
    <div>
      <h3 style="margin:0;">Chart of Accounts</h3>
    </div>
    ${canRecordFinance() ? `<button class="small-btn btn-green" onclick="openAddAccount()">Add Account</button>` : ''}
  </div>
</div>

${renderAccountCategory('ASSETS','Assets')}
${renderAccountCategory('LIABILITIES','Liabilities')}
${renderAccountCategory('EQUITY','Capital / Equity')}
${renderAccountCategory('INCOME','Income')}
${renderAccountCategory('EXPENSES','Expenses')}
`;
}

/**
 * Builds one card (for example Assets) with its groups and accounts.
 *
 * HOW IT WORKS: Shows the groups only when the category is switched on in
 * ACCOUNT_GROUP_STATE.
 *
 * IN THE BROWSER: Debtors and Creditors appear as their own groups with every person
 * listed.
 */
function renderAccountCategory(cat, title){
  const groups = ACCOUNTS[cat];
  const open = ACCOUNT_GROUP_STATE[cat];
  const total = Object.values(groups).flat().reduce((s,a) => s + naturalBalance(a), 0);

  return `
<div class="card">
  <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
    <h3 style="margin:0;">${title}</h3>
    <b>TZS ${fmt(total)}</b>
  </div>

  <button class="small-btn" style="margin-top:12px;width:100%;" onclick="toggleCategory('${cat}')">
    ${open ? 'Hide' : 'View'} ${title}
  </button>

  ${open ? Object.keys(groups).map(group => `
    <div class="gt"><span>${group}</span><span>TZS ${fmt(groupTotal(cat, group))}</span></div>
    ${groups[group].length ? groups[group].map(account => {
      const c = customAccount(account);
      return `
      <div class="account-item" onclick="openAccount('${encodeURIComponent(account)}')">
        <div>
          <b style="font-size:13px;">${esc(account)}</b>
          ${c && c.note ? `<br><small class="muted">${esc(c.note)}</small>` : ''}
        </div>
        <div class="text-right"><b>TZS ${fmt(naturalBalance(account))}</b></div>
      </div>`;
    }).join('') : `<div class="muted" style="font-size:12px;padding:8px 4px;">No accounts yet.</div>`}
  `).join('') : ''}
</div>`;
}

/**
 * Opens or closes one category card on the Accounts tab.
 *
 * HOW IT WORKS: Flips a true/false value in ACCOUNT_GROUP_STATE and calls render().
 */
function toggleCategory(cat){
  ACCOUNT_GROUP_STATE[cat] = !ACCOUNT_GROUP_STATE[cat];
  render();
}

/**
 * Opens the ledger of one account in a pop-up.
 *
 * HOW IT WORKS: Lists every journal line that touched this account, with its totals.
 */
function openAccount(encoded){
  const account = decodeURIComponent(encoded);
  const lines = allLines().filter(x => x.account === account);
  const t = accountTotals(account);
  const c = customAccount(account);

  showModal(`
<button class="close" onclick="closeModal()">Close</button>
<h3 style="margin-top:0;">${esc(account)}</h3>
<p class="muted" style="font-size:12px;">${accountCategory(account)} • ${accountGroup(account)}${c && c.note ? ' • ' + esc(c.note) : ''}</p>

<div class="grid-2">
  <div class="kpi-card"><small>Total Debit</small><b>TZS ${fmt(t.debit)}</b></div>
  <div class="kpi-card"><small>Total Credit</small><b>TZS ${fmt(t.credit)}</b></div>
</div>

<div class="table-wrap" style="margin-top:15px;">
<table>
<thead>
<tr><th>Date</th><th>Journal</th><th>Description</th><th class="text-right">Debit</th><th class="text-right">Credit</th></tr>
</thead>
<tbody>
${lines.length ? lines.map(x => `
<tr>
  <td>${new Date(x.journal.date).toLocaleDateString()}</td>
  <td>${esc(x.journal.journalNo)}</td>
  <td>${esc(x.journal.description)}</td>
  <td class="text-right">${x.debit ? fmt(x.debit) : '-'}</td>
  <td class="text-right">${x.credit ? fmt(x.credit) : '-'}</td>
</tr>`).join('') : `<tr><td colspan="5" class="text-center">No transactions for this account.</td></tr>`}
</tbody>
</table>
</div>

${c && !lines.length && (canRecordFinance() || isAdmin()) ? `<button class="btn btn-red" onclick="removeAccount('${encodeURIComponent(account)}')">Remove Account</button>` : ''}
`);
}

/* ---------- Add / remove accounts (Accountant only) ---------- */

/**
 * Opens the Add Account window (Accountant only).
 *
 * HOW IT WORKS: The type dropdown decides which fields are needed: for a debtor or creditor
 * the group is chosen automatically.
 *
 * IN THE BROWSER: A pop-up with Account Type, Name, Note.
 */
function openAddAccount(){
  if(!canRecordFinance()){
    notice('Only the Accountant can add accounts.');
    return;
  }

  showModal(`
<button class="close" onclick="closeModal()">Close</button>
<h3 style="margin-top:0;">Add Account</h3>

<label style="font-size:11px;">Account Type</label>
<select id="acType" onchange="refreshAccountGroups()">
  <option value="DEBTOR">Debtor - a person or company that owes us</option>
  <option value="CREDITOR">Creditor - a person or company we owe</option>
  <option value="ASSETS">Other Asset</option>
  <option value="LIABILITIES">Other Liability</option>
  <option value="EQUITY">Capital / Equity</option>
  <option value="INCOME">Income</option>
  <option value="EXPENSES">Expense</option>
</select>

<div id="acGroupWrap"></div>

<input id="acName" class="caps" oninput="this.value=this.value.toUpperCase()" placeholder="ACCOUNT NAME - e.g. JOHN MWITA">
<input id="acNote" placeholder="Phone or note (optional)">

<button class="btn btn-green" onclick="saveAccount()">Save Account</button>
`);
  refreshAccountGroups();
}

/**
 * Redraws the Group dropdown after the account type changes.
 *
 * HOW IT WORKS: Debtor and Creditor need no group; the other types list the groups of that
 * type.
 */
function refreshAccountGroups(){
  const type = document.getElementById('acType').value;
  const wrap = document.getElementById('acGroupWrap');
  if(type === 'DEBTOR' || type === 'CREDITOR'){ wrap.innerHTML = ''; return; }

  wrap.innerHTML = `<select id="acGroup">${Object.keys(ACCOUNTS[type]).map(g => `<option>${g}</option>`).join('')}</select>`;
  translateDOM(wrap);
}

/**
 * Saves a new account.
 *
 * HOW IT WORKS: Checks the name is not empty and not already used, stores it in
 * CUSTOM_ACCOUNTS and in ACCOUNTS, then renders.
 */
function saveAccount(){
  if(!canRecordFinance()) return;

  const type = document.getElementById('acType').value;
  const name = document.getElementById('acName').value.trim().toUpperCase();
  const note = document.getElementById('acNote').value.trim();

  if(!name){
    notice('Enter the account name.');
    document.getElementById('acName').focus();
    return;
  }
  if(allAccountNames().some(n => n.toLowerCase() === name.toLowerCase())){
    notice('An account with this name already exists.');
    return;
  }

  const cat   = type === 'DEBTOR' ? 'ASSETS' : type === 'CREDITOR' ? 'LIABILITIES' : type;
  const group = type === 'DEBTOR' ? 'Debtors' : type === 'CREDITOR' ? 'Creditors' : document.getElementById('acGroup').value;

  CUSTOM_ACCOUNTS.push({ name, cat, group, note, companyId:ACTIVE_COMPANY, by:CURR.regNo, date:Date.now() });
  ACCOUNTS[cat][group].push(name);

  AUDIT.push({
    id: 'A-' + Date.now(), action: 'ADD ACCOUNT', journalNo: '-',
    by: CURR.regNo, byName: CURR.name, date: Date.now(), details: name + ' (' + group + ')'
  });

  ACCOUNT_GROUP_STATE[cat] = true;   // show the new account straight away
  saveAll();
  closeModal();
  render();
  notice('Account created successfully.');
}

/**
 * Deletes an account that has never been used in a journal.
 *
 * HOW IT WORKS: Refuses if the account has transactions, so the books stay correct.
 */
function removeAccount(encoded){
  if(!(canRecordFinance() || isAdmin())) return;
  const name = decodeURIComponent(encoded);
  const c = customAccount(name);
  if(!c || allLines().some(l => l.account === name)) return;

  CUSTOM_ACCOUNTS = CUSTOM_ACCOUNTS.filter(a => !(a.name === name && companyOf(a) === ACTIVE_COMPANY));
  ACCOUNTS[c.cat][c.group] = ACCOUNTS[c.cat][c.group].filter(n => n !== name);

  AUDIT.push({
    id: 'A-' + Date.now(), action: 'REMOVE ACCOUNT', journalNo: '-',
    by: CURR.regNo, byName: CURR.name, date: Date.now(), details: name
  });
  saveAll();
  closeModal();
  render();
}


/* ========================================================================
   14. JOURNAL ENTRY
   ----------------------------------------------------------------------
   WHAT: The journal form where the Accountant records a transaction with debit and
         credit lines.
   HOW : Each line is a row with an account dropdown, a debit box and a credit box.
         postJournal() reads all rows, validates, and saves.
   SEE : Date, reference, description (forced to CAPITAL LETTERS), journal lines and
         live totals.
   ======================================================================== */

/**
 * Builds the Journal tab: the form (Accountant only) and the list of entries.
 */
function viewJournal(){
  return `
<div class="card">
  <h3 style="margin:0;"> General Journal</h3>

  ${canRecordFinance() ? journalForm() : `
    <div class="alert alert-warning">
      <b>View Only</b>
      <p style="margin:5px 0 0;font-size:12px;">Only the Accountant (ACC) can record and edit financial journal entries.</p>
    </div>`}
</div>

<div class="card">
  <h4 style="margin:0 0 10px;">Journal Entries</h4>
  <div id="journalListBox">${renderJournalList()}</div>
</div>
`;
}

/**
 * Builds the journal form HTML.
 *
 * HOW IT WORKS: Starts with two lines. The Add Line button inserts more.
 */
function journalForm(){
  return `
<div style="border-top:1px solid var(--border);padding-top:15px;margin-top:15px;">
  <div class="alert alert-success" style="padding:8px 12px;margin:0 0 12px;font-size:12px;">Recording in: <b class="no-tr">${esc(coName())}</b></div>

  <div class="form-grid">
    <div>
      <label style="font-size:11px;">Date <a href="#" style="margin-left:6px;" onclick="resetJournalDate();return false;">Today</a></label>
      <input id="jDate" type="date" value="${ymd(new Date())}" data-auto="1" onchange="this.dataset.auto='0'">
    </div>
    <div>
      <label style="font-size:11px;">Reference</label>
      <input id="jRef" placeholder="e.g. INV-001">
    </div>
  </div>

  <input id="jDesc" class="caps" oninput="this.value=this.value.toUpperCase()" placeholder="DESCRIPTION - e.g. PURCHASE OF COMPUTER FOR OFFICE">

  <h4 style="font-size:13px;margin:15px 0 8px;">Journal Lines</h4>
  <div id="journalLines">${journalLineHTML()}${journalLineHTML()}</div>

  <button class="small-btn" onclick="addJournalLine()">+ Add Line</button>

  <div id="journalTotals" style="margin-top:15px;padding:12px;border-radius:10px;background:var(--soft);"></div>

  <button class="btn btn-green" onclick="postJournal()">Post Journal Entry</button>
</div>
`;
}

/**
 * HTML for ONE journal line: account dropdown, debit box, credit box and a remove button.
 *
 * HOW IT WORKS: Used for the first two lines and every time Add Line is pressed.
 */
function journalLineHTML(){
  return `
<div class="journal-line">
  <select class="jAccount">
    <option value="">Select Account</option>
    ${allAccountOptions()}
  </select>
  <input class="jDebit" type="number" min="0" placeholder="Debit" oninput="calculateJournalTotals()">
  <input class="jCredit" type="number" min="0" placeholder="Credit" oninput="calculateJournalTotals()">
  <button type="button" class="small-btn btn-red" onclick="this.parentElement.remove();calculateJournalTotals()">×</button>
</div>`;
}

/**
 * Builds the <option> list of all accounts for the dropdowns, grouped with <optgroup>.
 */
function allAccountOptions(){
  let html = '';
  Object.keys(ACCOUNTS).forEach(cat => {
    Object.keys(ACCOUNTS[cat]).forEach(group => {
      if(!ACCOUNTS[cat][group].length) return;
      html += `<optgroup label="${group}">`;
      ACCOUNTS[cat][group].forEach(account => {
        html += `<option value="${esc(account)}">${esc(account)}</option>`;
      });
      html += `</optgroup>`;
    });
  });
  return html;
}

/**
 * Adds one more empty line to the journal form.
 *
 * HOW IT WORKS: insertAdjacentHTML adds new HTML at the end of the container.
 */
function addJournalLine(){
  const container = document.getElementById('journalLines');
  if(!container) return;
  container.insertAdjacentHTML('beforeend', journalLineHTML());
  calculateJournalTotals();
}

/**
 * Live totals under the form while the Accountant types.
 *
 * HOW IT WORKS: Runs on every keystroke in a debit or credit box (the oninput attribute).
 *
 * IN THE BROWSER: Total Debit, Total Credit and a Balanced / Difference badge.
 */
function calculateJournalTotals(){
  const debits  = [...document.querySelectorAll('.jDebit')].reduce((s,e) => s + Number(e.value || 0), 0);
  const credits = [...document.querySelectorAll('.jCredit')].reduce((s,e) => s + Number(e.value || 0), 0);

  const box = document.getElementById('journalTotals');
  if(!box) return;

  const balanced = Math.abs(debits - credits) < 0.01;

  box.innerHTML = `
    <div style="display:flex;justify-content:space-between;gap:10px;">
      <span>Total Debit: <b>TZS ${fmt(debits)}</b></span>
      <span>Total Credit: <b>TZS ${fmt(credits)}</b></span>
    </div>
    <div style="margin-top:8px;">
      ${balanced ? `<span class="badge badge-green"> Balanced</span>`
                 : `<span class="badge badge-red"> Difference: TZS ${fmt(Math.abs(debits - credits))}</span>`}
    </div>`;
}

/**
 * Reads the typed lines from the form and returns them as a clean list.
 *
 * HOW IT WORKS: Matches the three columns by position; rejects a line with an amount but no
 * account, or with both debit and credit.
 */
function readJournalLines(accClass, debClass, credClass){
  const accounts = [...document.querySelectorAll('.' + accClass)];
  const debits   = [...document.querySelectorAll('.' + debClass)];
  const credits  = [...document.querySelectorAll('.' + credClass)];
  const entries = [];

  for(let i = 0; i < accounts.length; i++){
    const account = accounts[i].value;
    const debit   = Number(debits[i].value || 0);
    const credit  = Number(credits[i].value || 0);

    if(!account){
      if(debit || credit){ notice('Every amount must have an account.'); return null; }
      continue;
    }
    if(debit > 0 && credit > 0){ notice('One journal line cannot have both Debit and Credit.'); return null; }
    if(debit === 0 && credit === 0) continue;

    entries.push({ account, debit, credit });
  }
  return entries;
}

/**
 * Keeps the journal date on "today" until the Accountant picks another date.
 *
 * HOW IT WORKS: The date box starts with today's date in the local time zone (not UTC, which is
 * the wrong day at night in East Africa). While data-auto is "1" the box follows the calendar:
 * if the page stays open past midnight, the date moves to the new day by itself.
 */
function syncJournalDate(){
  ['jDate', 'cPaid'].forEach(id => {              // the journal date and the "paid on" date of a contribution
    const box = document.getElementById(id);
    if(box && box.dataset.auto === '1') box.value = ymd(new Date());
  });
}

/** The "Today" link next to the date: back to automatic. */
function resetJournalDate(){
  const box = document.getElementById('jDate');
  if(!box) return;
  box.dataset.auto = '1';
  syncJournalDate();
}

// Check the date again whenever the page comes back to the front
window.addEventListener('focus', syncJournalDate);
document.addEventListener('visibilitychange', () => { if(!document.hidden) syncJournalDate(); });

/**
 * Saves a new journal entry.
 *
 * HOW IT WORKS: Validates date, description and balance, gives the next number
 * (JE-00001...), pushes into JOURNALS, writes an AUDIT record, saves and re-checks the
 * books.
 *
 * IN THE BROWSER: A green message "JE-00001 posted successfully" and the new row in the
 * table.
 */
async function postJournal(){
  if(!canRecordFinance()){
    notice('Only the Accountant can record journal entries.');
    return;
  }

  // STEP 1: read the form
  syncJournalDate();                                      // an untouched date is always today
  const date = document.getElementById('jDate').value || ymd(new Date());   // an empty date means today
  const reference = document.getElementById('jRef').value.trim();
  const description = document.getElementById('jDesc').value.trim().toUpperCase();

  if(!date || !description){
    notice('Date and Description are required. Write the transaction description in capital letters.');
    document.getElementById(!date ? 'jDate' : 'jDesc').focus();
    return;
  }

  // STEP 2: read the debit/credit lines and make sure there are at least two
  const entries = readJournalLines('jAccount','jDebit','jCredit');
  if(entries === null) return;

  if(entries.length < 2){
    notice('A journal entry requires at least two lines.');
    return;
  }

  // STEP 3: the golden rule of bookkeeping: total debit must equal total credit
  const validation = validateJournal(entries);

  if(!validation.balanced){
    notice(
      'JOURNAL ENTRY NOT BALANCED.\n\n' +
      'Total Debit: TZS ' + fmt(validation.debit) + '\n' +
      'Total Credit: TZS ' + fmt(validation.credit) + '\n\n' +
      'Please check which account is missing or has the wrong amount.'
    );
    return;
  }

  // STEP 4: create the journal object and add it to the JOURNALS list
  // The database hands out the next number (JE-00001, JE-00002 ...). It is never reused.
  const { data: journalNo, error: noError } = await sb.rpc('next_journal_no');
  if(noError || !journalNo){
    notice('Could not get a journal number: ' + (noError ? noError.message : 'please try again.'));
    return;
  }

  JOURNALS.push({
    id: 'J-' + Date.now(),
    journalNo, date, reference, description, entries,
    companyId: ACTIVE_COMPANY,
    totalDebit: validation.debit,
    totalCredit: validation.credit,
    status: 'POSTED',
    recordedBy: CURR.regNo,
    recordedByName: CURR.name,
    created: Date.now(),
    edited: false,
    editHistory: []
  });

  // STEP 5: write an audit record (who did what, and when)
  AUDIT.push({
    id: 'A-' + Date.now(),
    action: 'CREATE JOURNAL',
    journalNo,
    by: CURR.regNo,
    byName: CURR.name,
    date: Date.now(),
    details: description
  });

  // STEP 6: save to localStorage, notify, re-check the books and redraw the screen
  saveAll();

  addNotification(CURR.regNo, 'Journal Entry Posted',
    `${journalNo} has been posted successfully. Debit and Credit are balanced.`, 'success');

  checkBooksAndNotify();   // the books are recalculated and checked
  render();

  notice(`${journalNo} posted successfully.`);
}

/* ========================================================================
   15. JOURNAL LIST
   ----------------------------------------------------------------------
   WHAT: The table of all posted journal entries.
   HOW : One table row per journal. Buttons depend on the role: Accountant sees Edit,
         Admin sees Delete, everyone sees View.
   SEE : The 'Journal Entries' table at the bottom of the Journal tab.
   ======================================================================== */

/**
 * Builds the table of journal entries.
 */
function renderJournalList(){
  if(!companyJournals().length){
    return `<div class="empty">No journal entries yet.</div>`;
  }

  return `
<div class="table-wrap">
<table>
<thead>
<tr><th>Date</th><th>Journal</th><th>Description</th><th>Debit</th><th>Credit</th><th>Status</th><th>Action</th></tr>
</thead>
<tbody>
${companyJournals().slice().reverse().map(j => `
<tr>
  <td>${esc(j.date)}</td>
  <td><b>${esc(j.journalNo)}</b></td>
  <td>
    ${esc(j.description)}
    ${j.edited ? `<br><span class="edited-label">EDITED</span>` : ''}
  </td>
  <td>${fmt(j.totalDebit)}</td>
  <td>${fmt(j.totalCredit)}</td>
  <td><span class="badge badge-green">${esc(j.status)}</span></td>
  <td>
    <button class="small-btn" onclick="viewJournalEntry('${j.id}')">View</button>
    ${canEditFinance() ? `<button class="small-btn" style="margin-top:5px;" onclick="editJournalEntry('${j.id}')">Edit</button>` : ''}
    ${canDeleteFinance() ? `<button class="small-btn btn-red" style="margin-top:5px;" onclick="deleteJournalEntry('${j.id}')">Delete</button>` : ''}
  </td>
</tr>`).join('')}
</tbody>
</table>
</div>`;
}


/* ========================================================================
   16. VIEW JOURNAL
   ----------------------------------------------------------------------
   WHAT: The read-only window that shows one journal entry in detail.
   HOW : Finds the journal by id and builds a small table of its lines.
   SEE : A pop-up with the lines, totals, who recorded it and whether it was edited.
   ======================================================================== */

/**
 * Shows one journal entry in a read-only pop-up.
 */
function viewJournalEntry(id){
  const j = JOURNALS.find(x => x.id === id);
  if(!j) return;

  showModal(`
<button class="close" onclick="closeModal()">Close</button>
<h3 style="margin-top:0;">${esc(j.journalNo)}</h3>

<p style="font-size:13px;"><b>Description:</b> ${esc(j.description)}</p>
<p class="muted" style="font-size:12px;">
  Date: ${esc(j.date)} ${j.reference ? ' • Ref: ' + esc(j.reference) : ''}
</p>

<div class="table-wrap">
<table>
<thead><tr><th>Account</th><th>Debit</th><th>Credit</th></tr></thead>
<tbody>
${j.entries.map(e => `
<tr>
  <td>${esc(e.account)}</td>
  <td>${e.debit ? fmt(e.debit) : '-'}</td>
  <td>${e.credit ? fmt(e.credit) : '-'}</td>
</tr>`).join('')}
</tbody>
<tfoot>
<tr><th>TOTAL</th><th>${fmt(j.totalDebit)}</th><th>${fmt(j.totalCredit)}</th></tr>
</tfoot>
</table>
</div>

<div style="margin-top:15px;padding:12px;background:var(--soft);border-radius:10px;font-size:12px;">
  <b>Recorded by:</b> ${esc(j.recordedByName)} (${esc(j.recordedBy)})
  ${j.edited ? `
    <br><br>
    <span class="edited-label">EDITED</span><br>
    Last edited by: ${esc(j.lastEditedByName)} (${esc(j.lastEditedBy)})<br>
    Last edited: ${new Date(j.lastEdited).toLocaleString()}
  ` : ''}
</div>
`);
}


/* ========================================================================
   17. EDIT JOURNAL (Accountant only)
   ----------------------------------------------------------------------
   WHAT: Editing a journal (Accountant only). A reason is required and the old version
         is kept.
   HOW : The old entry is copied into editHistory before the new lines overwrite it, so
         nothing is lost.
   SEE : An 'Edit' pop-up with the same line layout as the journal form.
   ======================================================================== */

/**
 * Opens the edit window (Accountant only).
 *
 * HOW IT WORKS: Pre-fills the same line layout with the saved values.
 */
function editJournalEntry(id){
  if(!canEditFinance()){
    notice('Only the Accountant can edit journal entries.');
    return;
  }

  const j = JOURNALS.find(x => x.id === id);
  if(!j) return;

  showModal(`
<button class="close" onclick="closeModal()">Close</button>
<h3 style="margin-top:0;">Edit ${esc(j.journalNo)}</h3>

<div class="alert alert-warning">
  <b>Important</b>
  <p style="margin:5px 0 0;">Any change will be recorded in the audit trail and the journal will be marked as <b>EDITED</b>.</p>
</div>

<input id="editDesc" class="caps" oninput="this.value=this.value.toUpperCase()" value="${esc(j.description)}" placeholder="Description">

<div id="editLines" style="margin-top:10px;">
${j.entries.map(e => `
<div class="journal-line">
  <select class="editAccount">${allAccountOptionsSelected(e.account)}</select>
  <input class="editDebit" type="number" value="${e.debit || ''}" placeholder="Debit">
  <input class="editCredit" type="number" value="${e.credit || ''}" placeholder="Credit">
  <button class="small-btn btn-red" onclick="this.parentElement.remove()">×</button>
</div>`).join('')}
</div>

<button class="small-btn" onclick="addEditJournalLine()">+ Add Line</button>

<textarea id="editReason" placeholder="Reason for editing" style="margin-top:12px;"></textarea>

<button class="btn btn-green" onclick="saveJournalEdit('${j.id}')">Save Edited Journal</button>
`);
}

/**
 * Same as allAccountOptions but with one account pre-selected (used when editing).
 */
function allAccountOptionsSelected(selected){
  let html = `<option value="">Select Account</option>`;
  Object.keys(ACCOUNTS).forEach(cat => {
    Object.keys(ACCOUNTS[cat]).forEach(group => {
      if(!ACCOUNTS[cat][group].length) return;
      html += `<optgroup label="${group}">`;
      ACCOUNTS[cat][group].forEach(account => {
        html += `<option value="${esc(account)}" ${account === selected ? 'selected' : ''}>${esc(account)}</option>`;
      });
      html += `</optgroup>`;
    });
  });
  return html;
}

/**
 * Adds an empty line inside the edit window.
 */
function addEditJournalLine(){
  document.getElementById('editLines').insertAdjacentHTML('beforeend', `
<div class="journal-line">
  <select class="editAccount">${allAccountOptionsSelected('')}</select>
  <input class="editDebit" type="number" placeholder="Debit">
  <input class="editCredit" type="number" placeholder="Credit">
  <button class="small-btn btn-red" onclick="this.parentElement.remove()">×</button>
</div>`);
}

/**
 * Saves an edited journal.
 *
 * HOW IT WORKS: Requires a reason, re-validates the balance, keeps a copy of the old
 * version in editHistory and marks the entry EDITED.
 */
function saveJournalEdit(id){
  if(!canEditFinance()) return;

  const j = JOURNALS.find(x => x.id === id);
  if(!j) return;

  const reason = document.getElementById('editReason').value.trim();
  if(!reason){
    notice('Please enter the reason for editing.');
    return;
  }

  const oldData = JSON.parse(JSON.stringify(j));   // copy of the old data for the audit trail

  const entries = readJournalLines('editAccount','editDebit','editCredit');
  if(entries === null) return;

  if(entries.length < 2){
    notice('At least two journal lines are required.');
    return;
  }

  const validation = validateJournal(entries);

  if(!validation.balanced){
    notice(
      'EDIT FAILED.\n\nJournal is not balanced.\n' +
      'Debit: TZS ' + fmt(validation.debit) + '\n' +
      'Credit: TZS ' + fmt(validation.credit)
    );
    return;
  }

  j.description = document.getElementById('editDesc').value.trim().toUpperCase();
  j.entries = entries;
  j.totalDebit = validation.debit;
  j.totalCredit = validation.credit;
  j.edited = true;
  j.lastEdited = Date.now();
  j.lastEditedBy = CURR.regNo;
  j.lastEditedByName = CURR.name;
  j.editHistory = j.editHistory || [];

  j.editHistory.push({
    date: Date.now(), by: CURR.regNo, byName: CURR.name, reason, oldData
  });

  AUDIT.push({
    id: 'A-' + Date.now(),
    action: 'EDIT JOURNAL',
    journalNo: j.journalNo,
    by: CURR.regNo,
    byName: CURR.name,
    date: Date.now(),
    details: reason
  });

  saveAll();
  closeModal();

  addNotification(CURR.regNo, 'Journal Edited',
    `${j.journalNo} was edited successfully. Reason: ${reason}`, 'warning');

  checkBooksAndNotify();
  render();

  notice(`${j.journalNo} has been marked as EDITED.`);
}


/* ========================================================================
   17B. DELETE JOURNAL (Admin only, a reason is required)
   ----------------------------------------------------------------------
   WHAT: Deleting a journal (Admin only). A reason is required and the Accountant is
         notified.
   HOW : The journal is removed from JOURNALS but a full copy is kept in the AUDIT list.
   SEE : A confirmation pop-up with a reason box.
   ======================================================================== */

/**
 * Opens the delete confirmation (Admin only) with a reason box.
 */
function deleteJournalEntry(id){
  if(!canDeleteFinance()){
    notice('Only the Admin can delete journal entries.');
    return;
  }

  const j = JOURNALS.find(x => x.id === id);
  if(!j) return;

  showModal(`
<button class="close" onclick="closeModal()">Close</button>
<h3 style="margin-top:0;">Delete ${esc(j.journalNo)}</h3>

<div class="alert alert-warning">
  This will remove the entry permanently. The deletion is recorded in the Audit Trail and the Accountant is notified.
</div>

<p style="font-size:13px;">${esc(j.description)} - TZS ${fmt(j.totalDebit)}</p>
<textarea id="delReason" placeholder="Reason for deleting"></textarea>
<button class="btn btn-red" onclick="confirmDeleteJournal('${j.id}')">Delete Journal Entry</button>
`);
}

/**
 * Deletes the journal after the Admin typed a reason.
 *
 * HOW IT WORKS: Keeps a full copy in AUDIT and notifies every Accountant.
 */
function confirmDeleteJournal(id){
  if(!canDeleteFinance()) return;

  const j = JOURNALS.find(x => x.id === id);
  if(!j) return;

  const reason = document.getElementById('delReason').value.trim();
  if(!reason){
    notice('Please enter the reason for deleting.');
    return;
  }

  JOURNALS = JOURNALS.filter(x => x.id !== id);

  AUDIT.push({
    id: 'A-' + Date.now(),
    action: 'DELETE JOURNAL',
    journalNo: j.journalNo,
    by: CURR.regNo,
    byName: CURR.name,
    date: Date.now(),
    details: reason + ' | ' + j.description + ' (TZS ' + fmt(j.totalDebit) + ')',
    oldData: j          // copy of the deleted transaction
  });

  USERS.filter(u => u.role === 'ACC').forEach(u => {
    addNotification(u.regNo, 'Journal Deleted',
      `${j.journalNo} (${j.description}) was deleted by ${CURR.name}. Reason: ${reason}`, 'warning');
  });

  saveAll();
  closeModal();
  checkBooksAndNotify();
  render();
  notice(j.journalNo + ' deleted.', 'ok');
}


/* ========================================================================
   18. REPORTS
   ----------------------------------------------------------------------
   WHAT: The Reports tab. Each report is a function that builds a table and shows it in
         a pop-up.
   HOW : Reports read the same journal lines as the dashboard, so the numbers always
         agree.
   SEE : A grid of report cards. Clicking one opens it with Download PDF and Download
         Excel buttons.
   ======================================================================== */

/**
 * Builds the Reports tab: a grid of report cards.
 */
function viewReports(){

  return `
<div class="card">
  <h3 style="margin:0;"> Accounting Reports</h3>
</div>

${reportPeriodCardHtml()}

<div class="grid-2">
  ${reportButton('','Journal Entries','View all double-entry journal entries','journalReport')}
  ${reportButton('','General Ledger','View account-by-account ledger','ledgerReport')}
  ${reportButton('','Trial Balance','Debit and credit balances','trialReport')}
  ${reportButton('','Income Statement','Income, expenses and profit','incomeReport')}
  ${reportButton('','Statement of Financial Position','Assets, liabilities and equity','balanceReport')}
  ${reportButton('','Cash Statement','Cash and bank movement','cashReport')}
  ${reportButton('','Cash Flow Statement','Operating, investing and financing','cashFlowReport')}
  ${reportButton('','Accounts Receivable','Debtors / receivables','receivableReport')}
  ${reportButton('','Accounts Payable','Creditors / payables','payableReport')}
  ${reportButton('','Capital Statement','Capital, drawings and profit','capitalReport')}
  ${reportButton('','Contributions','Monthly contributions, shares and collection rate','contributionsReport')}
  ${reportButton('','Audit Trail','Created and edited journal history','auditReport')}
  ${reportButton('','My Report','Your own tasks' + (CURR.role === 'ACC' ? ' and journals you recorded' : ''),'myReport')}
</div>
`;
}

/**
 * HTML for one report card. Clicking it calls the report function named in fn.
 */
function reportButton(icon, title, desc, fn){
  return `
<div class="card report-card" onclick="${fn}()">
  <b>${title}</b>
</div>`;
}


/* ---------- REPORT: JOURNAL ---------- */

/**
 * Report: all journal lines in one table.
 */
function journalReport(){
  showReportModal(' Journal Entries', `
<div class="table-wrap">
<table>
<thead><tr><th>Date</th><th>Journal</th><th>Account</th><th>Debit</th><th>Credit</th><th>Status</th></tr></thead>
<tbody>
${reportJournals().length ? reportJournals().slice().reverse().flatMap(j => j.entries.map(e => `
<tr>
  <td>${esc(j.date)}</td>
  <td>${esc(j.journalNo)}</td>
  <td>${esc(e.account)}</td>
  <td>${e.debit ? fmt(e.debit) : '-'}</td>
  <td>${e.credit ? fmt(e.credit) : '-'}</td>
  <td>${j.edited ? `<span class="edited-label">EDITED</span>` : `<span class="badge badge-green">POSTED</span>`}</td>
</tr>`)).join('') : `<tr><td colspan="6" class="text-center">No journal entries.</td></tr>`}
</tbody>
</table>
</div>`);
}


/* ---------- REPORT: GENERAL LEDGER ---------- */

/**
 * Report: one small table per account showing its transactions.
 */
function ledgerReport(){
  // accounts with movement in the period, plus accounts that only have a balance brought forward
  const names = new Set(trialBalance().map(x => x.account));
  const opening = {};
  withScope('before', () => trialBalance().forEach(x => { names.add(x.account); opening[x.account] = naturalBalance(x.account); }));
  const accounts = [...names].map(account => ({ account }));

  showReportModal(' General Ledger', accounts.length ? accounts.map(x => `
<h4>${esc(x.account)}</h4>
<div class="table-wrap">
<table>
<thead><tr><th>Date</th><th>Journal</th><th>Description</th><th>Debit</th><th>Credit</th></tr></thead>
<tbody>
${opening[x.account] ? `<tr><td colspan="3"><i>Balance brought forward</i></td><td colspan="2" class="text-right">${fmt(opening[x.account])}</td></tr>` : ''}
${allLines().filter(l => l.account === x.account).map(l => `
<tr>
  <td>${esc(l.journal.date)}</td>
  <td>${esc(l.journal.journalNo)}</td>
  <td>${esc(l.journal.description)}</td>
  <td>${l.debit ? fmt(l.debit) : '-'}</td>
  <td>${l.credit ? fmt(l.credit) : '-'}</td>
</tr>`).join('')}
</tbody>
</table>
</div>`).join('') : `<div class="empty">No ledger data.</div>`);
}


/* ---------- REPORT: TRIAL BALANCE ---------- */

/**
 * Report: trial balance with total debits and credits.
 */
function trialReport(){
  const rows = trialBalance();
  const debitTotal  = rows.reduce((s,x) => s + x.debit, 0);
  const creditTotal = rows.reduce((s,x) => s + x.credit, 0);

  showReportModal(' Trial Balance', `
<div class="table-wrap">
<table>
<thead><tr><th>Account</th><th>Debit</th><th>Credit</th></tr></thead>
<tbody>
${rows.map(x => `
<tr><td>${esc(x.account)}</td><td>${x.debit ? fmt(x.debit) : '-'}</td><td>${x.credit ? fmt(x.credit) : '-'}</td></tr>`).join('')}
</tbody>
<tfoot><tr><th>TOTAL</th><th>${fmt(debitTotal)}</th><th>${fmt(creditTotal)}</th></tr></tfoot>
</table>
</div>

<div style="margin-top:12px;">
${Math.abs(debitTotal - creditTotal) < 0.01
  ? `<div class="alert alert-success"> Trial Balance is balanced.</div>`
  : `<div class="alert alert-danger"> Trial Balance is not balanced. Difference: TZS ${fmt(Math.abs(debitTotal - creditTotal))}</div>`}
</div>`);
}


/* ---------- REPORT: INCOME STATEMENT ---------- */

/**
 * Report: income, expenses and profit or loss.
 */
function incomeReport(){
  const b = getFinancialPosition();
  const incomeAccounts  = trialBalance().filter(x => accountCategory(x.account) === 'INCOME');
  const expenseAccounts = trialBalance().filter(x => accountCategory(x.account) === 'EXPENSES');

  showReportModal(' Income Statement', `
<h4>INCOME</h4>
<div class="table-wrap">
<table>
<tbody>
${incomeAccounts.map(x => `<tr><td>${esc(x.account)}</td><td class="text-right">${fmt(x.credit - x.debit)}</td></tr>`).join('')}
<tr><th>Total Income</th><th class="text-right">${fmt(b.income)}</th></tr>
</tbody>
</table>
</div>

<h4 style="margin-top:20px;">EXPENSES</h4>
<div class="table-wrap">
<table>
<tbody>
${expenseAccounts.map(x => `<tr><td>${esc(x.account)}</td><td class="text-right">${fmt(x.debit - x.credit)}</td></tr>`).join('')}
<tr><th>Total Expenses</th><th class="text-right">${fmt(b.expenses)}</th></tr>
</tbody>
</table>
</div>

<div class="balance-box" style="margin-top:20px;">
  <div style="display:flex;justify-content:space-between;">
    <b>${b.profit >= 0 ? 'NET PROFIT' : 'NET LOSS'}</b>
    <b>TZS ${fmt(Math.abs(b.profit))}</b>
  </div>
</div>`);
}


/* ---------- REPORT: BALANCE SHEET ---------- */

/**
 * Report: statement of financial position (assets, liabilities, equity).
 */
function balanceReport(){
  const b = getFinancialPosition();
  const rows = trialBalance();

  const assets      = rows.filter(x => accountCategory(x.account) === 'ASSETS');
  const liabilities = rows.filter(x => accountCategory(x.account) === 'LIABILITIES');
  const equity      = rows.filter(x => accountCategory(x.account) === 'EQUITY');

  showReportModal(' Statement of Financial Position', `
<h4>ASSETS</h4>
<table><tbody>
${assets.map(x => `<tr><td>${esc(x.account)}</td><td class="text-right">${fmt(x.debit - x.credit)}</td></tr>`).join('')}
<tr><th>Total Assets</th><th class="text-right">${fmt(b.assets)}</th></tr>
</tbody></table>

<h4 style="margin-top:20px;">LIABILITIES</h4>
<table><tbody>
${liabilities.map(x => `<tr><td>${esc(x.account)}</td><td class="text-right">${fmt(x.credit - x.debit)}</td></tr>`).join('')}
<tr><th>Total Liabilities</th><th class="text-right">${fmt(b.liabilities)}</th></tr>
</tbody></table>

<h4 style="margin-top:20px;">CAPITAL / EQUITY</h4>
<table><tbody>
${equity.map(x => `<tr><td>${esc(x.account)}</td><td class="text-right">${fmt(x.credit - x.debit)}</td></tr>`).join('')}
<tr><td>Current Profit / (Loss)</td><td class="text-right">${fmt(b.profit)}</td></tr>
<tr><th>Total Equity</th><th class="text-right">${fmt(b.equityIncludingProfit)}</th></tr>
</tbody></table>

<table style="margin-top:12px;"><tbody>
<tr><th>Total Liabilities & Equity</th><th class="text-right">${fmt(b.liabilities + b.equityIncludingProfit)}</th></tr>
</tbody></table>`);
}


/* ---------- REPORT: CASH STATEMENT ---------- */

/**
 * Report: cash and bank balances with their transactions.
 */
function cashReport(){
  const cash = accountTotals('Cash');
  const bank = accountTotals('Bank');

  showReportModal(' Cash Statement', `
<div class="grid-2">
  <div class="kpi-card"><small>Cash Balance</small><b>TZS ${fmt(cash.balance)}</b></div>
  <div class="kpi-card"><small>Bank Balance</small><b>TZS ${fmt(bank.balance)}</b></div>
</div>

<h4 style="margin-top:20px;">Cash Transactions</h4>
${cashAccountRows('Cash')}

<h4 style="margin-top:20px;">Bank Transactions</h4>
${cashAccountRows('Bank')}`);
}

/**
 * Builds the transaction table for one cash or bank account.
 */
function cashAccountRows(account){
  const rows = withScope('period', () => allLines().filter(x => x.account === account));

  if(!rows.length){
    return `<div class="empty">No ${account.toLowerCase()} transactions.</div>`;
  }

  return `
<div class="table-wrap">
<table>
<thead><tr><th>Date</th><th>Journal</th><th>Description</th><th>Debit</th><th>Credit</th></tr></thead>
<tbody>
${rows.map(x => `
<tr>
  <td>${esc(x.journal.date)}</td>
  <td>${esc(x.journal.journalNo)}</td>
  <td>${esc(x.journal.description)}</td>
  <td>${x.debit ? fmt(x.debit) : '-'}</td>
  <td>${x.credit ? fmt(x.credit) : '-'}</td>
</tr>`).join('')}
</tbody>
</table>
</div>`;
}


/* ---------- REPORT: CASH FLOW ---------- */

/**
 * Decides if a cash movement is Operating, Investing or Financing.
 *
 * HOW IT WORKS: Looks at the account on the OTHER side of the cash line.
 */
function cashFlowActivity(account){
  const cat = accountCategory(account);
  if(cat === 'INCOME' || cat === 'EXPENSES') return 'operating';
  if(cat === 'ASSETS') return accountGroup(account) === 'Non-Current Assets' ? 'investing' : 'operating';
  if(cat === 'LIABILITIES') return /Loan|Mortgage/.test(account) ? 'financing' : 'operating';
  return 'financing';   // Equity (capital, drawings)
}

/**
 * Report: cash flow statement.
 *
 * HOW IT WORKS: For each journal line on Cash or Bank, the other line tells us the
 * activity.
 */
function cashFlowReport(){
  let operating = 0, investing = 0, financing = 0;

  reportJournals().forEach(j => {
    j.entries.forEach(e => {
      if(e.account !== 'Cash' && e.account !== 'Bank') return;

      const amount = e.debit - e.credit;   // money coming in (+) or going out (-)
      const other = j.entries.find(x => x.account !== 'Cash' && x.account !== 'Bank' && (x.debit > 0 || x.credit > 0));
      if(!other) return;

      const activity = cashFlowActivity(other.account);
      if(activity === 'operating') operating += amount;
      else if(activity === 'investing') investing += amount;
      else financing += amount;
    });
  });

  const cashNow  = withScope('upto',   () => accountTotals('Cash').balance + accountTotals('Bank').balance);   // at the end of the period
  const cashOpen = withScope('before', () => accountTotals('Cash').balance + accountTotals('Bank').balance);   // before it started

  showReportModal(' Cash Flow Statement', `
<div class="table-wrap">
<table>
<tbody>
<tr><td>Opening Cash + Bank</td><td class="text-right">TZS ${fmt(cashOpen)}</td></tr>
<tr><td>Operating Activities</td><td class="text-right">TZS ${fmt(operating)}</td></tr>
<tr><td>Investing Activities</td><td class="text-right">TZS ${fmt(investing)}</td></tr>
<tr><td>Financing Activities</td><td class="text-right">TZS ${fmt(financing)}</td></tr>
<tr><th>Net Cash Flow</th><th class="text-right">TZS ${fmt(operating + investing + financing)}</th></tr>
<tr><td>Closing Cash + Bank</td><td class="text-right">TZS ${fmt(cashNow)}</td></tr>
</tbody>
</table>
</div>
<p class="muted" style="font-size:11px;">
  Classification comes from the accounts used in the journal: Income/Expenses = Operating,
  Non-Current Assets = Investing, Loans and Capital = Financing.
</p>`);
}


/* ---------- REPORT: RECEIVABLES / PAYABLES (every debtor / creditor account) ---------- */

/**
 * Shared builder for the Debtors and Creditors reports.
 *
 * HOW IT WORKS: Takes the account group, lists every person with debit, credit and balance,
 * then their transactions.
 *
 * IN THE BROWSER: A list of all people who owe us (or whom we owe).
 */
function partyReport(title, cat, group, label){
  const names = ACCOUNTS[cat][group];
  const rows = names.map(n => ({ name:n, ...accountTotals(n), natural:naturalBalance(n) }));
  const total = rows.reduce((s,x) => s + x.natural, 0);
  const lines = allLines().filter(l => names.includes(l.account));

  showReportModal(title, `
<div class="kpi-card"><small>Total ${label}</small><b>TZS ${fmt(total)}</b></div>

<h4 style="margin-top:20px;">Balances by Account</h4>
<div class="table-wrap"><table>
<thead><tr><th>Account</th><th class="text-right">Debit</th><th class="text-right">Credit</th><th class="text-right">Balance</th></tr></thead>
<tbody>
${rows.map(x => `<tr><td>${esc(x.name)}</td><td class="text-right">${fmt(x.debit)}</td><td class="text-right">${fmt(x.credit)}</td><td class="text-right">${fmt(x.natural)}</td></tr>`).join('')}
<tr><th>Total</th><th></th><th></th><th class="text-right">${fmt(total)}</th></tr>
</tbody></table></div>

<h4 style="margin-top:20px;">Transactions</h4>
${lines.length ? `<div class="table-wrap"><table>
<thead><tr><th>Date</th><th>Journal</th><th>Account</th><th>Description</th><th>Debit</th><th>Credit</th></tr></thead>
<tbody>
${lines.map(l => `<tr>
  <td>${esc(l.journal.date)}</td><td>${esc(l.journal.journalNo)}</td><td>${esc(l.account)}</td><td>${esc(l.journal.description)}</td>
  <td>${l.debit ? fmt(l.debit) : '-'}</td><td>${l.credit ? fmt(l.credit) : '-'}</td>
</tr>`).join('')}
</tbody></table></div>` : `<div class="empty">No transactions yet.</div>`}`);
}

/**
 * Report: all debtors (people who owe us).
 */
function receivableReport(){ partyReport('Accounts Receivable', 'ASSETS', 'Debtors', 'Receivables'); }

/**
 * Report: all creditors (people we owe).
 */
function payableReport(){    partyReport('Accounts Payable', 'LIABILITIES', 'Creditors', 'Payables'); }


/* ---------- REPORT: CAPITAL ---------- */

/**
 * Report: capital, drawings and retained earnings.
 */
function capitalReport(){
  const b = getFinancialPosition();

  showReportModal(' Capital Statement', `
<table>
<tbody>
<tr><td>Owner Capital</td><td class="text-right">TZS ${fmt(naturalBalance('Owner Capital'))}</td></tr>
<tr><td>Drawings</td><td class="text-right">TZS ${fmt(naturalBalance('Drawings'))}</td></tr>
<tr><td>Retained Earnings</td><td class="text-right">TZS ${fmt(naturalBalance('Retained Earnings'))}</td></tr>
<tr><td>Current Profit / Loss</td><td class="text-right">TZS ${fmt(b.profit)}</td></tr>
<tr><th>Total Equity</th><th class="text-right">TZS ${fmt(b.equityIncludingProfit)}</th></tr>
</tbody>
</table>`);
}


/* ---------- REPORT: AUDIT TRAIL ---------- */

/**
 * Report: who created, edited or deleted what, and when.
 */
function auditReport(){
  showReportModal(' Audit Trail', AUDIT.filter(a => tsInPeriod(a.date)).length ? `
<div class="table-wrap">
<table>
<thead><tr><th>Date</th><th>Action</th><th>Journal</th><th>User</th><th>Details</th></tr></thead>
<tbody>
${AUDIT.filter(a => tsInPeriod(a.date)).slice().reverse().map(a => `
<tr>
  <td>${new Date(a.date).toLocaleString()}</td>
  <td>${esc(a.action)}</td>
  <td>${esc(a.journalNo || '-')}</td>
  <td>${esc(a.byName)} (${esc(a.by)})</td>
  <td>${esc(a.details || '')}</td>
</tr>`).join('')}
</tbody>
</table>
</div>` : `<div class="empty">No audit records.</div>`);
}


/* ---------- REPORT: MY REPORT (each user's own) ---------- */

/**
 * Report: the signed-in user's own tasks (and journals, if Accountant).
 */
function myReport(){
  const mine = TASKS.filter(t => t.assignedTo === CURR.regNo);
  const now = new Date();
  const done = mine.filter(t => t.done).length;
  const overdue = mine.filter(t => !t.done && new Date(t.dueDate) < now).length;
  const recorded = companyJournals().filter(j => j.recordedBy === CURR.regNo);

  showReportModal(' My Report', `
<p class="muted" style="font-size:12px;">${esc(CURR.name)} • ${CURR.regNo} • ${CURR.role}</p>

<h4>Tasks Summary</h4>
<table><tbody>
<tr><td>Assigned</td><td class="text-right">${mine.length}</td></tr>
<tr><td>Done</td><td class="text-right">${done}</td></tr>
<tr><td>Pending</td><td class="text-right">${mine.length - done}</td></tr>
<tr><td>Overdue</td><td class="text-right">${overdue}</td></tr>
</tbody></table>

<h4 style="margin-top:20px;">My Tasks</h4>
<table>
<thead><tr><th>Task</th><th>Due</th><th>Status</th></tr></thead>
<tbody>
${mine.length ? mine.map(t => `<tr><td>${esc(t.title)}</td><td>${esc(t.dueDate)}</td><td>${t.done ? 'Done' : 'Pending'}</td></tr>`).join('') : `<tr><td colspan="3">No tasks</td></tr>`}
</tbody>
</table>

${recorded.length ? `
<h4 style="margin-top:20px;">Journals I Recorded</h4>
<table>
<thead><tr><th>Journal</th><th>Date</th><th>Description</th><th>Amount</th></tr></thead>
<tbody>
${recorded.map(j => `<tr><td>${esc(j.journalNo)}</td><td>${esc(j.date)}</td><td>${esc(j.description)}</td><td>${fmt(j.totalDebit)}</td></tr>`).join('')}
</tbody>
</table>` : ''}`);
}


/* ========================================================================
   19. TASKS
   ----------------------------------------------------------------------
   WHAT: Tasks. The Admin assigns tasks; a member must upload a document before they can
         complete it.
   HOW : Each task has a files list. Real files are stored in IndexedDB (section 22E);
         the task only keeps their names and ids.
   SEE : A task list with Upload Document and Mark as Completed, plus the role
         responsibilities and required documents.
   ======================================================================== */

/**
 * Builds the Tasks tab.
 *
 * HOW IT WORKS: Admin: assignment form + all tasks + team submissions. Others: only their
 * own tasks and their role documents.
 */
function viewTasks(){
  const admin = isAdmin();
  const list = admin ? TASKS : TASKS.filter(t => t.assignedTo === CURR.regNo);

  return `
${admin ? `
<div class="card">
  <h3 style="margin:0;">New Task</h3>
  <input id="tTitle" placeholder="Task title">
  <select id="tUser">
    ${USERS.map(u => `<option value="${u.regNo}">${esc(u.name)} (${esc(u.regNo)})</option>`).join('')}
  </select>
  <input id="tDue" type="date">
  <textarea id="tDescription" placeholder="Task instructions"></textarea>
  <button class="btn btn-green" onclick="addTask()">Assign Task</button>
</div>` : ''}

<div class="card">
  <h3 style="margin:0 0 10px;">${admin ? 'All Tasks' : 'My Tasks'}</h3>
  ${list.length ? list.slice().reverse().map(taskCardHtml).join('') : `<div class="empty">No tasks.</div>`}
</div>

${roleSectionHtml(CURR)}
${admin ? teamSubmissionsHtml() : ''}`;
}

/**
 * One task card: details, uploaded documents, upload and complete buttons.
 */
function taskCardHtml(t){
  const overdue = new Date(t.dueDate) < new Date() && !t.done;
  const mine = t.assignedTo === CURR.regNo;
  const files = t.files || [];

  return `
<div style="padding:12px 0;border-bottom:1px solid var(--border);">
  <div class="row" style="border:0;padding:0;align-items:flex-start;">
    <div style="flex:1;">
      <b style="font-size:13px;">${esc(t.title)}</b>
      <p style="margin:4px 0;color:var(--muted);font-size:11px;">${esc(t.description || '')}</p>
      <small class="muted">To: ${esc(nameOf(t.assignedTo))} (${esc(t.assignedTo)}) • Due: ${esc(t.dueDate)}</small>
    </div>
    <span class="badge ${t.done ? 'badge-green' : overdue ? 'badge-red' : 'badge-gray'}">${t.done ? 'Done' : overdue ? 'Overdue' : 'Pending'}</span>
  </div>

  <div style="margin-top:8px;font-size:12px;">
    ${files.length ? files.map((f,i) => `
      <div style="display:flex;justify-content:space-between;gap:8px;padding:4px 0;">
        <a href="#" onclick="downloadTaskFile('${t.id}',${i});return false;">${esc(f.name)}</a>
        <span class="muted">${fmtSize(f.size)}
          ${mine && !t.done ? `<a href="#" style="margin-left:8px;color:var(--red);" onclick="removeTaskFile('${t.id}',${i});return false;">Remove</a>` : ''}
        </span>
      </div>`).join('') : `<span class="muted">No document uploaded yet.</span>`}
  </div>

  ${isAdmin() ? `<div style="margin-top:8px;"><button class="small-btn btn-red" onclick="askDelete('task','${t.id}')">Delete</button></div>` : ''}

  ${mine ? `
  <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;">
    ${!t.done ? `
      <label class="small-btn" style="cursor:pointer;">Upload Document
        <input type="file" multiple style="display:none" onchange="uploadTaskFile('${t.id}', this)">
      </label>
      <button class="small-btn btn-green" onclick="completeTask('${t.id}')">Mark as Completed</button>
    ` : `<button class="small-btn" onclick="reopenTask('${t.id}')">Reopen Task</button>`}
  </div>` : ''}
</div>`;
}

/**
 * Admin assigns a task to a member and a notification is sent.
 */
function addTask(){
  if(!isAdmin()){
    notice('Only Admin can assign tasks.');
    return;
  }

  const title = document.getElementById('tTitle').value.trim();
  const user = document.getElementById('tUser').value;
  const due = document.getElementById('tDue').value;
  const description = document.getElementById('tDescription').value.trim();

  if(!title || !due){
    notice('Enter a Task title and choose a Due date, then press Assign Task.');
    document.getElementById(!title ? 'tTitle' : 'tDue').focus();
    return;
  }

  TASKS.push({
    id: 'T-' + Date.now(),
    title, description,
    assignedTo: user,
    dueDate: due,
    done: false,
    files: [],
    by: CURR.regNo,
    byName: CURR.name,
    created: Date.now()
  });

  // The assignee is notified immediately
  addNotification(user, 'New Task Assigned',
    `${title} was assigned to you by ${CURR.name}. Due date: ${due}`, 'task');

  saveAll();
  render();
  notice('Task assigned and notification sent.');
}

/**
 * Marks a task done. Only allowed when at least one document has been uploaded.
 */
function completeTask(id){
  const t = TASKS.find(x => x.id === id);
  if(!t || t.assignedTo !== CURR.regNo){
    notice('You can only update your own tasks.');
    return;
  }
  if(!(t.files && t.files.length)){
    notice('Upload at least one document before completing this task.');
    return;
  }
  t.done = true;
  t.doneAt = Date.now();
  saveAll();
  addNotification(t.by, 'Task Updated', `${CURR.name} marked "${t.title}" as completed.`, 'task');
  render();
  notice('Task marked as completed.');
}

/**
 * Sets a completed task back to pending.
 */
function reopenTask(id){
  const t = TASKS.find(x => x.id === id);
  if(!t || t.assignedTo !== CURR.regNo) return;
  t.done = false;
  saveAll();
  render();
}

/**
 * Stores the chosen files for a task.
 *
 * HOW IT WORKS: async: waits (await) for each file to be saved in IndexedDB, then records
 * its name and size on the task.
 */
async function uploadTaskFile(taskId, input){
  const t = TASKS.find(x => x.id === taskId);
  if(!t || t.assignedTo !== CURR.regNo){
    notice('You can only upload to your own tasks.');
    return;
  }
  const files = [...input.files];
  input.value = '';
  t.files = t.files || [];

  for(const f of files){
    const err = checkUpload(f);
    if(err) return notice(err);
    const id = 'F-' + Date.now() + '-' + Math.random().toString(36).slice(2);
    let path;
    try{ path = await filePut(id, f, 'task'); }
    catch(e){ return notice('Could not upload the file: ' + (e.message || e)); }
    t.files.push({ id: path, name:f.name, size:f.size, date:Date.now(), by:CURR.regNo });
  }

  saveAll();
  addNotification(t.by, 'Document Uploaded', `${CURR.name} uploaded a document for task "${t.title}".`, 'task');
  render();
  notice('Document uploaded.', 'ok');
}

/**
 * Removes an uploaded file from a task that is not completed yet.
 */
async function removeTaskFile(taskId, i){
  const t = TASKS.find(x => x.id === taskId);
  if(!t || t.assignedTo !== CURR.regNo || t.done) return;
  const f = t.files[i];
  if(!f) return;
  try{ await fileDel(f.id); }catch(e){}
  t.files.splice(i, 1);
  saveAll();
  render();
}

/**
 * Downloads a file attached to a task.
 */
function downloadTaskFile(taskId, i){
  const t = TASKS.find(x => x.id === taskId);
  const f = t && t.files ? t.files[i] : null;
  if(f) downloadStored(f.id, f.name);
}

/* ---------- Role responsibilities and the documents to prepare ---------- */

/**
 * The "My Role" card: main responsibility, key responsibilities and required documents.
 *
 * HOW IT WORKS: Reads from ROLE_INFO.
 */
function roleSectionHtml(u){
  const info = ROLE_INFO[u.role];
  if(!info) return '';

  return `
<div class="card">
  <h3 style="margin:0 0 6px;">My Role: ${esc(info.title)}</h3>
  <p style="font-size:13px;margin:0 0 10px;"><b>Main responsibility:</b> ${esc(info.main)}</p>

  <details>
    <summary style="cursor:pointer;font-size:13px;font-weight:600;">Key Responsibilities</summary>
    <ul style="font-size:12px;padding-left:18px;">${info.duties.map(d => `<li style="margin-bottom:4px;">${esc(d)}</li>`).join('')}</ul>
  </details>

  <h4 style="margin:16px 0 4px;">Documents / Reports to Prepare</h4>
  ${info.docs.map((name,i) => roleDocRowHtml(u, name, i)).join('')}
</div>`;
}

/**
 * One required document row with its Submitted/Pending status and an Upload button.
 */
function roleDocRowHtml(u, docName, i){
  const subs = DOCSUBS.filter(x => x.regNo === u.regNo && x.docName === docName);
  const last = subs[subs.length - 1];

  return `
<div class="row" style="align-items:flex-start;">
  <div style="flex:1;">
    <b style="font-size:13px;">${esc(docName)}</b><br>
    <small class="muted">${last ? 'Last upload: ' + new Date(last.date).toLocaleDateString() : 'Not submitted yet'}</small>
    ${subs.map(x => `
      <div style="font-size:12px;margin-top:3px;">
        <a href="#" onclick="downloadSub('${x.id}');return false;">${esc(x.name)}</a>
        <span class="muted">(${fmtSize(x.size)})</span>
        ${x.regNo === CURR.regNo ? `<a href="#" style="margin-left:6px;color:var(--red);" onclick="removeRoleDoc('${x.id}');return false;">Remove</a>` : ''}
      </div>`).join('')}
  </div>
  <div style="text-align:right;">
    <span class="badge ${subs.length ? 'badge-green' : 'badge-gray'}">${subs.length ? 'Submitted' : 'Pending'}</span>
    ${u.regNo === CURR.regNo ? `<br><label class="small-btn" style="cursor:pointer;display:inline-block;margin-top:8px;">Upload
      <input type="file" style="display:none" onchange="uploadRoleDoc(${i}, this)"></label>` : ''}
  </div>
</div>`;
}

/**
 * Saves a document the member prepared for their role and notifies the Admin.
 */
async function uploadRoleDoc(index, input){
  const info = ROLE_INFO[CURR.role];
  const f = input.files[0];
  input.value = '';
  if(!info || !f) return;

  const err = checkUpload(f);
  if(err) return notice(err);

  const id = 'F-' + Date.now() + '-' + Math.random().toString(36).slice(2);
  let path;
  try{ path = await filePut(id, f, 'role'); }
  catch(e){ return notice('Could not upload the file: ' + (e.message || e)); }

  DOCSUBS.push({
    id: 'D-' + Date.now(), regNo: CURR.regNo, docName: info.docs[index],
    fileId: path, name: f.name, size: f.size, date: Date.now()
  });
  saveAll();

  USERS.filter(u => u.role === 'CEO' && u.regNo !== CURR.regNo).forEach(u => {
    addNotification(u.regNo, 'Document Submitted', `${CURR.name} submitted "${info.docs[index]}".`, 'task');
  });

  render();
  notice('Document uploaded.', 'ok');
}

/**
 * Removes a role document the member uploaded.
 */
async function removeRoleDoc(subId){
  const i = DOCSUBS.findIndex(x => x.id === subId && x.regNo === CURR.regNo);
  if(i < 0) return;
  try{ await fileDel(DOCSUBS[i].fileId); }catch(e){}
  DOCSUBS.splice(i, 1);
  saveAll();
  render();
}

/**
 * Downloads a submitted role document.
 */
function downloadSub(subId){
  const x = DOCSUBS.find(d => d.id === subId);
  if(x) downloadStored(x.fileId, x.name);
}

/**
 * Admin view: every document submitted by the team.
 */
function teamSubmissionsHtml(){
  const rows = DOCSUBS.slice().reverse();
  return `
<div class="card">
  <h4 style="margin:0 0 10px;">Team Document Submissions</h4>
  ${rows.length ? `
  <div class="table-wrap"><table>
    <thead><tr><th>Member</th><th>Document</th><th>File</th><th>Date</th><th></th></tr></thead>
    <tbody>
    ${rows.map(x => `<tr>
      <td>${esc(nameOf(x.regNo))}<br><small class="muted">${esc(x.regNo)}</small></td>
      <td>${esc(x.docName)}</td>
      <td><a href="#" onclick="downloadSub('${x.id}');return false;">${esc(x.name)}</a></td>
      <td>${new Date(x.date).toLocaleDateString()}</td>
      <td><button class="small-btn btn-red" onclick="askDelete('docsub','${x.id}')">Delete</button></td>
    </tr>`).join('')}
    </tbody></table></div>` : `<div class="empty">No documents submitted yet.</div>`}
</div>`;
}


/* ========================================================================
   20. USERS (Admin only)
   ----------------------------------------------------------------------
   WHAT: Managing users (Admin only): create accounts, approve photos, delete users.
   HOW : New users get a temporary password and mustChange = true so they must choose
         their own at first login.
   SEE : Inside Settings > Manage Users.
   ======================================================================== */

/**
 * Builds the Manage Users page: pending photos, user list, create-user form.
 */
function viewUsers(){
  if(!isAdmin()){
    return `<div class="card"><div class="alert alert-warning">Only Admin can manage users.</div></div>`;
  }

  const pending = USERS.filter(u => u.photo && u.photoStatus === 'pending');

  return `
${pending.length ? `
<div class="card">
  <h4 style="margin:0 0 4px;">Profile Photo Approvals</h4>
  <p class="muted" style="font-size:12px;margin:0 0 8px;">Approve only real photos wearing official clothes.</p>
  ${pending.map(u => `
  <div class="row">
    <div style="display:flex;gap:10px;align-items:center;">
      ${avatarHtml(u, 64)}
      <div><b style="font-size:13px;">${esc(u.name)}</b><br><small class="muted">${esc(u.regNo)} • ${esc(roleTitle(u.role))}</small></div>
    </div>
    <div>
      <button class="small-btn btn-green" onclick="reviewPhoto('${u.regNo}','approved')">Approve</button>
      <button class="small-btn btn-red" onclick="reviewPhoto('${u.regNo}','rejected')">Reject</button>
    </div>
  </div>`).join('')}
</div>` : ''}

<div class="card">
  
  ${USERS.map((u,i) => `
  <div class="row">
    <div style="display:flex;gap:10px;align-items:center;">
      ${avatarHtml(u, 40)}
      <div>
        <b style="font-size:13px;">${esc(u.name)}</b><br>
        <small class="muted">${esc(u.regNo)} • ${esc(roleShort(u.role))} ${u.mustChange ? '• password not changed yet' : ''}</small>
      </div>
    </div>
    <div>
      <span class="badge badge-gray">${esc(roleShort(u.role))}</span>
      <button class="small-btn" style="margin-left:5px;" onclick="openEditMember('${u.regNo}')">Edit</button>
    </div>
  </div>`).join('')}
</div>

<div class="card">
  <h4 style="margin:0 0 8px;">Create New User</h4>
  <input id="nu" class="caps" value="${nextRegNo()}" placeholder="Reg Number">
  <input id="np" placeholder="Temporary Password (the user will change it on first login)">
  <input id="nn" placeholder="Full Name">
  <select id="nr">
    <optgroup label="Department Heads">${ROLE_ORDER.filter(r => r !== 'CEO').concat('CEO').map(r => `<option value="${r}">${ROLE_INFO[r].title}</option>`).join('')}</optgroup>
    <optgroup label="Assistants">${Object.values(ASSISTANT_OF).map(r => `<option value="${r}">${ROLE_INFO[r].title}</option>`).join('')}</optgroup>
  </select>
  <button class="btn btn-green" onclick="addUser()">Create User Account</button>
</div>`;
}

/**
 * Suggests the next free Reg Number, for example PMN-004.
 */
function nextRegNo(){
  let max = SET.regCounter || 0;       // numbers are never reused, even after a member is removed
  USERS.forEach(u => {
    const m = /^PMN-(\d+)$/.exec(u.regNo || '');
    if(m) max = Math.max(max, Number(m[1]));
  });
  return 'PMN-' + String(max + 1).padStart(3, '0');
}

/**
 * Creates a user with a temporary password (the user must change it at first login).
 */
async function addUser(){
  if(!isAdmin()) return;

  const reg  = document.getElementById('nu').value.trim().toUpperCase();
  const pass = document.getElementById('np').value;
  const name = document.getElementById('nn').value.trim();
  const role = document.getElementById('nr').value;

  if(!reg || !pass || !name){
    notice('Reg Number, Password and Name are required.');
    return;
  }
  if(!/^PMN-\d{3}$/.test(reg)){
    notice('Reg Number must look like PMN-001.');
    return;
  }
  if(pass.length < 8){
    notice('The temporary password must have at least 8 characters.');
    return;
  }
  if(USERS.some(u => u.regNo === reg)){
    notice('This Reg Number already exists.');
    return;
  }

  // STEP 1: create the login. A second, temporary connection is used so the Admin stays signed in.
  const temp = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY,
    { auth:{ persistSession:false, autoRefreshToken:false, detectSessionInUrl:false } });
  const { data, error } = await temp.auth.signUp({ email: regToEmail(reg), password: pass });
  if(error || !data.user || (data.user.identities && data.user.identities.length === 0)){
    notice(error ? 'Could not create the login: ' + error.message
                 : 'This Reg Number was used before. Choose a different number.');
    return;
  }

  // STEP 2: create the member profile (only the Admin is allowed to do this)
  const nu = { uid:data.user.id, regNo:reg, role, name, mustChange:true, photoStatus:'none' };
  ensureProfile(nu);
  const { error: e2 } = await sb.from('profiles').insert(
    Object.assign({ id:nu.uid, reg_no:reg, role }, profileRow(nu)));
  if(e2){
    notice('The login was created but the member could not be saved: ' + e2.message);
    return;
  }

  USERS.push(nu);
  LAST.users[nu.uid] = JSON.stringify(profileRow(nu));
  SET.regCounter = Math.max(SET.regCounter || 0, Number(reg.slice(4)));
  saveAll();
  render();

  const warn = data.session ? '' : '\n\nNote: Supabase still asks for e-mail confirmation. Turn off "Confirm email" in Authentication > Providers > Email, otherwise this member cannot sign in.';
  notice(`User created successfully.\n\nReg Number: ${reg}\nGive the user the Reg Number and the temporary password. They must set their own on first login.` + warn);
}

/**
 * Opens the confirmation window for deleting a user.
 */
function deleteUser(index){
  if(!isAdmin()) return;

  const u = USERS[index];
  if(!u || u.regNo === 'PMN-001') return;

  showModal(`
    <h3 style="margin-top:0;">Delete user?</h3>
    <p style="font-size:13px;">${esc(u.name)} (${esc(u.regNo)})</p>
    <button class="btn btn-red" onclick="confirmDeleteUser('${esc(u.regNo)}')">Yes, delete</button>
    <button class="btn" onclick="closeModal()">Cancel</button>
  `);
}

/**
 * Deletes the user after confirmation. PMN-001 (Admin) can never be deleted.
 */
function confirmDeleteUser(regNo){
  if(!isAdmin() || regNo === 'PMN-001') return;
  USERS = USERS.filter(u => u.regNo !== regNo);
  saveAll();
  closeModal();
  render();
}


/* ========================================================================
   21. SETTINGS / PROFILE
   (there is no national ID field here)
   ----------------------------------------------------------------------
   WHAT: The Settings tab, built like a phone settings screen: a list of rows, each
         opening its own page.
   HOW : SETTINGS_PAGE remembers which page is open. An empty value means the main list.
   SEE : A profile card at the top, then rows: My Profile, Appearance, Security, Manage
         Users, System, Log out.
   ======================================================================== */

let SETTINGS_PAGE = '';   // '' = main settings list, otherwise the open sub-page

/**
 * Opens one Settings page (profile, appearance...) and redraws.
 *
 * HOW IT WORKS: Stores the page name in SETTINGS_PAGE.
 */
function openSettingsPage(page){
  SETTINGS_PAGE = page;
  window.scrollTo(0, 0);
  render();
  if(page === 'bin') loadTrash();          // always show the newest list of deleted items
}

/**
 * HTML for one row of the settings list with a title, a hint and an arrow.
 */
function settingsRow(page, title, hint){
  return `<button class="set-row" onclick="openSettingsPage('${page}')">
    <span><b>${title}</b><small>${hint}</small></span><span class="chev">›</span>
  </button>`;
}

/**
 * Builds the Settings tab: the main list or the page chosen in SETTINGS_PAGE.
 */
function viewSettings(){
  const admin = isAdmin();
  if(!admin && (SETTINGS_PAGE === 'users' || SETTINGS_PAGE === 'companies' || SETTINGS_PAGE === 'bin')) SETTINGS_PAGE = '';

  if(!SETTINGS_PAGE){
    return `
<div class="card set-hero">
  ${avatarHtml(CURR, 64)}
  <div>
    <b style="font-size:15px;">${esc(CURR.name)}</b><br>
    <small class="muted">${esc(roleTitle(CURR.role))}</small><br>
    <small class="muted">${esc(CURR.regNo)}</small>
  </div>
</div>

<div class="set-group">
  ${settingsRow('profile', 'My Profile', 'Name, contact details, photo')}
  ${settingsRow('appearance', 'Appearance', admin ? 'Dark mode, language, system color' : 'Dark mode, language')}
</div>

${admin ? `
<div class="set-group">
  ${settingsRow('users', 'Manage Users', USERS.length + ' members')}
  ${settingsRow('companies', 'Companies', COMPANIES.length + ' companies')}
  ${settingsRow('bin', 'Recycle Bin', TRASH.length + ' items')}
</div>` : ''}

<div class="set-group">
  <button class="set-row danger" onclick="logout()">Log out</button>
</div>`;
  }

  const titles = { profile:'My Profile', appearance:'Appearance', security:'Security', users:'Manage Users', companies:'Companies', bin:'Recycle Bin' };
  let body = '';

  if(SETTINGS_PAGE === 'profile') body = profilePageHtml();
  else if(SETTINGS_PAGE === 'appearance') body = appearancePageHtml();
  else if(SETTINGS_PAGE === 'security') body = securityPageHtml();
  else if(SETTINGS_PAGE === 'users') body = viewUsers();
  else if(SETTINGS_PAGE === 'companies') body = companiesPageHtml();
  else if(SETTINGS_PAGE === 'bin') body = binPageHtml();

  return `
<button class="set-back" onclick="openSettingsPage('')">‹ Settings</button>
<h3 style="margin:0 0 14px;">${titles[SETTINGS_PAGE]}</h3>
${body}`;
}

/**
 * Settings > Appearance: dark mode switch, language buttons and (Admin only) system colour.
 */
function appearancePageHtml(){
  const dark = document.documentElement.getAttribute('data-mode') === 'dark';

  return `
<div class="set-group">
  <div class="set-row">
    <span><b>Dark mode</b></span>
    <button class="switch ${dark ? 'on' : ''}" onclick="toggleMode()" aria-label="Dark mode"></button>
  </div>
</div>

<div class="set-group" style="padding:16px;">
  <b style="font-size:14px;">Language</b>
  <div class="seg" style="margin-top:10px;">
    <button class="${LANG === 'en' ? 'on' : ''}" onclick="setLang('en')">English</button>
    <button class="${LANG === 'sw' ? 'on' : ''}" onclick="setLang('sw')">Kiswahili</button>
  </div>
</div>

${isAdmin() ? `
<div class="set-group" style="padding:16px;">
  <b style="font-size:14px;">System Color</b>
  <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:12px;">
    ${THEMES.map(t => `<button title="${t.name}" onclick="setTheme('${t.name}')" style="width:44px;height:44px;border-radius:10px;background:${t.main};border:3px solid ${(SET.theme || 'Green') === t.name ? 'var(--text)' : 'transparent'};"></button>`).join('')}
  </div>
</div>` : ''}`;
}

/**
 * Settings > Security: change password form.
 */
function securityPageHtml(){
  return `
<div class="card">
  <label class="lbl">Current Password</label>
  <input id="oldPass" type="password">
  <label class="lbl">New Password</label>
  <input id="newPass" type="password" placeholder="At least 8 characters">
  <button class="btn btn-green" onclick="changePassword()">Change Password</button>
</div>`;
}

/**
 * Changes the signed-in user's password after checking the current one.
 */
async function changePassword(){
  const oldPass = document.getElementById('oldPass').value;
  const newPass = document.getElementById('newPass').value;

  if(newPass.length < 8){
    notice('New password must have at least 8 characters.');
    return;
  }

  // Check the current password by signing in again with it, then set the new one
  const check = await sb.auth.signInWithPassword({ email: regToEmail(CURR.regNo), password: oldPass });
  if(check.error){
    notice('Current password is incorrect.');
    return;
  }
  const { error } = await sb.auth.updateUser({ password:newPass });
  if(error){
    notice('Could not change the password: ' + error.message);
    return;
  }
  notice('Password changed successfully.');
}


/* ========================================================================
   22. MODAL + REPORT DOWNLOADS (PDF and Excel)
   ----------------------------------------------------------------------
   WHAT: The pop-up window (modal), and downloading reports as PDF or Excel.
   HOW : showModal(html) fills the modal box and shows it. PDF = open a print window
         (choose 'Save as PDF'); Excel = build a CSV text file and download it.
   SEE : Every pop-up in the app. All PDFs carry a PLANNERS watermark.
   ======================================================================== */

let LAST_REPORT_TITLE = '';

/**
 * Puts HTML into the pop-up box and shows it.
 *
 * HOW IT WORKS: Every pop-up in the app goes through this function.
 */
function showModal(html){
  document.getElementById('modalBox').innerHTML = html;
  document.getElementById('modal').classList.add('show');
  translateDOM(document.getElementById('modalBox'));
}

/**
 * Hides the pop-up (unless a forced password change is pending).
 */
function closeModal(){
  if(CURR && CURR.mustChange) return;
  document.getElementById('modal').classList.remove('show');
}

/**
 * A pop-up with a title, Download PDF / Excel buttons and the report content.
 */
function showReportModal(title, content){
  LAST_REPORT_TITLE = tr(title);
  showModal(`
<button class="close" onclick="closeModal()">Close</button>
<h3 style="margin-top:0;">${title}</h3>

<div style="display:flex;gap:8px;margin-bottom:12px;">
  <button class="small-btn btn-green" onclick="printReport()">Download PDF</button>
  <button class="small-btn btn-green" onclick="downloadReportCsv()">Download Excel (CSV)</button>
</div>

<div id="reportBody"><p class="rp-line muted" style="font-size:12px;margin:0 0 10px;"><span class="no-tr">${esc(coName())}</span>${REPORT_KIND !== 'none' ? ' | ' + periodText(REPORT_KIND) : ''}</p>${content}</div>
`);
}

/**
 * Opens a clean print window with the PLANNERS watermark and a footer.
 *
 * HOW IT WORKS: Writes a complete mini web page into the new window and calls print(). In
 * the print dialog choose "Save as PDF".
 *
 * IN THE BROWSER: The browser print screen.
 */
function printDocument(title, html, extraCss, opts){
  opts = opts || {};
  const w = window.open('', '_blank');
  if(!w) return notice('Allow pop-ups to download the PDF.');

  const head = `<div class="doc-head">
    <div class="doc-brand">${esc((coName()).toUpperCase())}</div>
    ${opts.brandOnly ? '' : `<div class="doc-title">${esc(title.toUpperCase())}</div>`}
  </div>`;

  w.document.write(`<html><head><title>${esc(title)}</title>
<style>
:root{--line:#888;--card:#fff;--text:#111;--muted:#666;--border:#ddd;--soft:#f2f2f7}
body{font-family:Arial,sans-serif;padding:24px;color:#111}
.wm{position:fixed;top:40%;left:50%;transform:translate(-50%,-50%) rotate(-30deg);font-size:120px;font-weight:800;letter-spacing:10px;color:rgba(0,0,0,.07);pointer-events:none;z-index:0;white-space:nowrap}
.doc-head{text-align:center;margin-bottom:22px;padding-bottom:14px;border-bottom:2px solid #111}
.doc-brand{font-size:34px;font-weight:800;letter-spacing:10px}
.doc-title{font-size:13px;letter-spacing:3px;color:#444;margin-top:8px}
table{width:100%;border-collapse:collapse;font-size:12px;margin-bottom:10px}
th,td{border-bottom:1px solid #ccc;padding:6px;text-align:left}
.text-right{text-align:right}
.kpi-card,.alert{border:1px solid #ccc;padding:8px;margin:6px 0}
.balance-box{border:2px solid #111;padding:10px}
.foot{font-size:10px;color:#888;margin-top:28px;padding-top:8px;border-top:1px solid #ddd;text-align:center}
${EXTRA_CSS}
${extraCss || ''}
</style></head><body>
<div class="wm">PLANNERS</div>
${head}
${html}
<p class="foot">Created: ${nowText()}${opts.hideBy ? '' : ' by ' + esc(CURR.name) + ' (' + esc(CURR.regNo) + ')'} &nbsp;•&nbsp; PLANNERS - confidential document</p>
</body></html>`);

  w.document.close();
  setTimeout(() => w.print(), 500);
}

/**
 * Downloads the report that is open as a PDF.
 */
function printReport(){
  const body = document.getElementById('reportBody');
  if(!body) return;
  printDocument(LAST_REPORT_TITLE, body.innerHTML);
}

/**
 * Downloads the open report as an Excel-readable CSV file.
 *
 * HOW IT WORKS: Reads the headings and tables from the screen and writes them as comma
 * separated text.
 */
function downloadReportCsv(){
  const body = document.getElementById('reportBody');
  if(!body) return;

  const rows = [['PLANNERS - CONFIDENTIAL'], [coName()], [LAST_REPORT_TITLE], []];

  body.querySelectorAll('.rp-line, h4, table, .kpi-card').forEach(el => {
    if(el.tagName === 'H4'){
      rows.push([el.innerText.trim()]);
    }else if(el.tagName === 'TABLE'){
      el.querySelectorAll('tr').forEach(tr => {
        rows.push([...tr.children].map(c => c.innerText.trim()));
      });
      rows.push([]);
    }else{
      rows.push([el.innerText.replace(/\s+/g,' ').trim()]);
    }
  });

  rows.push([], ['Created', nowText()], ['PLANNERS - CONFIDENTIAL']);   // CSV watermark
  const text = '\ufeff' + rows.map(r => r.map(c => '"' + String(c).replace(/"/g,'""') + '"').join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type:'text/csv;charset=utf-8' }));
  a.download = LAST_REPORT_TITLE.replace(/[^\w]+/g,'-') + '.csv';
  a.click();
}


/* ========================================================================
   22D. ROLES: responsibilities and documents of each position
   ----------------------------------------------------------------------
   WHAT: The list of positions (roles) with their responsibilities and the documents
         each one must prepare.
   HOW : ROLE_INFO is a big object keyed by role code (CEO, ACC, CTO...). The task
         screen reads from it.
   SEE : The 'My Role' card on the Tasks tab and the position names in the Org Chart.
   ======================================================================== */

const ROLE_ORDER = ['CEO','ACC','CTO','OPS','MKT','RES'];

const ROLE_INFO = {
  CTO: {
    title: 'CTO (CHIEF TECHNOLOGY OFFICER)',
    main: "The CTO is responsible for all technology related activities.",
    duties: [
      "Develop the company's technology strategy.",
      "Identify the technology needed to achieve company goals.",
      "Supervise website, system, software, or application development.",
      "Manage developers and other technical team members.",
      "Ensure systems are functional, secure, and reliable.",
      "Manage cybersecurity and data protection.",
      "Identify and solve technical problems.",
      "Prepare technical requirements for projects.",
      "Evaluate new technologies that could benefit the company.",
      "Work with Research & Innovation to develop new technology based solutions."
    ],
    docs: ["Technology Strategy/Plan","Technical Requirements Document","Technology Progress Report","Technology Budget/Cost Estimate","Technical Risk & Security Report","Technical Recommendation Report"]
  },
  ACC: {
    title: 'CFO (CHIEF FINANCIAL OFFICER)',
    main: "The CFO manages the company's financial activities and financial control.",
    duties: [
      "Prepare and manage the company budget.",
      "Record and monitor income and expenses.",
      "Monitor cash flow.",
      "Control company expenditure.",
      "Prepare financial forecasts.",
      "Analyze the company's financial performance.",
      "Monitor the financial performance of each department.",
      "Advise the CEO on financial decisions.",
      "Monitor profitability.",
      "Maintain accurate financial records.",
      "Ensure spending follows the company's financial procedures."
    ],
    docs: ["Company Budget","Cash Flow Statement","Income & Expense Report","Financial Analysis Report","Financial Forecast/Projection","Expense Report","Monthly Financial Report"]
  },
  OPS: {
    title: 'COO (CHIEF OPERATING OFFICER)',
    main: "The COO is responsible for making sure the company's plans and daily operations are actually executed. The CEO may say 'We need to launch this project'; the COO makes sure the project is properly planned, assigned, executed, and completed.",
    duties: [
      "Prepare operational plans.",
      "Coordinate daily company activities.",
      "Assign tasks to team members.",
      "Monitor deadlines.",
      "Monitor departmental performance.",
      "Ensure tasks are completed on time.",
      "Identify operational problems.",
      "Develop Standard Operating Procedures (SOPs).",
      "Coordinate internal meetings.",
      "Monitor workflow.",
      "Report operational progress to the CEO."
    ],
    docs: ["Operations Plan","Work Plan","Task Allocation Sheet","Standard Operating Procedures (SOPs)","Weekly Operations Report","Monthly Operations Report","Performance Report","Operational Risk/Challenge Report"]
  },
  MKT: {
    title: 'MARKETING & BRANDING',
    main: "Marketing & Branding is responsible for building the company's image, attracting customers, and increasing awareness of the company and its products/services.",
    duties: [
      "Develop the company's marketing strategy.",
      "Identify target customers.",
      "Conduct customer and market research.",
      "Manage social media platforms.",
      "Create marketing content.",
      "Develop promotional campaigns.",
      "Maintain the company's brand identity.",
      "Monitor competitors.",
      "Identify customer needs and preferences.",
      "Track marketing performance.",
      "Develop strategies to attract and retain customers."
    ],
    docs: ["Marketing Strategy","Marketing Plan","Content Calendar","Brand Guidelines","Competitor Analysis Report","Market Research Report","Marketing Performance Report","Campaign Report"]
  },
  RES: {
    title: 'RESEARCH & INNOVATION',
    main: "Research & Innovation is responsible for finding new opportunities, identifying problems, researching solutions, and developing new ideas for the company.",
    duties: [
      "Identify new business opportunities.",
      "Research customer problems and needs.",
      "Study competitors.",
      "Research market trends.",
      "Investigate new technologies.",
      "Conduct feasibility studies.",
      "Test new business ideas.",
      "Propose new products or services.",
      "Identify opportunities for innovation.",
      "Provide evidence based recommendations to management.",
      "Work with the CTO when innovation involves technology.",
      "Work with Marketing when research involves customers and the market."
    ],
    docs: ["Research Report","Market Research Report","Feasibility Study","Competitor Analysis","Innovation Proposal","Opportunity Analysis Report","Recommendation Report"]
  },
  CEO: {
    title: 'CEO (CHIEF EXECUTIVE OFFICER)',
    main: "The CEO is responsible for the overall leadership, strategic direction, management, and success of the entire company. The CEO is the final decision maker. The CTO, CFO, COO, Marketing & Branding, and Research & Innovation all report to the CEO. The CEO is accountable for the company's growth, profitability, sustainability, and vision.",
    duties: [
      "Develop and communicate the company's overall vision, mission, and long-term strategic goals.",
      "Develop the company's overall business strategy and ensure all departments align with it.",
      "Make final strategic and operational decisions for the company.",
      "Lead and manage the entire executive team (CTO, CFO, COO, Marketing & Branding, Research & Innovation).",
      "Assign roles, responsibilities, and tasks to all department heads.",
      "Monitor and evaluate the performance of all departments and department heads.",
      "Approve company budgets, financial plans, and major expenditures prepared by the CFO.",
      "Approve technology strategies and plans prepared by the CTO.",
      "Approve operations plans and work plans prepared by the COO.",
      "Approve marketing strategies, campaigns, and brand guidelines prepared by Marketing & Branding.",
      "Approve research proposals, innovation ideas, and feasibility studies prepared by Research & Innovation.",
      "Ensure the company complies with all legal, regulatory, and ethical standards.",
      "Identify and manage major business risks.",
      "Represent the company to external stakeholders, including investors, partners, customers, government, and the public.",
      "Build and maintain strategic partnerships and business relationships.",
      "Lead fundraising, investment, and capital raising activities.",
      "Ensure profitability, financial health, and sustainable growth of the company.",
      "Resolve high level conflicts and make decisions on critical issues escalated by department heads.",
      "Chair executive meetings, board meetings, and management meetings.",
      "Foster a strong company culture, values, and work environment.",
      "Ensure effective communication across all departments.",
      "Monitor market trends, competitors, and industry developments to keep the company competitive.",
      "Ensure the company's products/services meet quality standards and customer needs.",
      "Approve major hires, promotions, and dismissals.",
      "Ensure proper documentation, reporting, and accountability across all departments.",
      "Review and approve all major reports from all departments before final implementation.",
      "Act as the link between the board of directors (if any) and the operational team."
    ],
    docs: ["Company Vision, Mission & Strategic Plan","Overall Business Plan","Annual Company Goals & Objectives Document","Executive Summary Report","Company Performance Report (Overall)","Board Report / Shareholder Report","Company Risk Management Report","Company Growth & Expansion Plan","Stakeholder & Partnership Report","Final Approved Budget (Based on CFO's draft)","Company Policy & Governance Document","CEO's Monthly / Quarterly Report to the Board","Company Annual Report","Decision Log / CEO's Directives Document","Company Culture & Values Statement"]
  }
};

// Every department head (all except the CEO) has an Assistant who reports to that head
const ASSISTANT_OF = { ACC:'ACC_AST', CTO:'CTO_AST', OPS:'OPS_AST', MKT:'MKT_AST', RES:'RES_AST' };
const HEAD_REF = { ACC:'CFO', CTO:'CTO', OPS:'COO', MKT:'Head of Marketing & Branding', RES:'Head of Research & Innovation' };

Object.keys(ASSISTANT_OF).forEach(head => {
  const boss = HEAD_REF[head];
  ROLE_INFO[ASSISTANT_OF[head]] = {
    title: 'ASSISTANT ' + ROLE_INFO[head].title.split(' (')[0],
    main: `The Assistant supports the ${boss} and keeps the department's daily work moving.`,
    duties: [
      `Support the ${boss} in all department activities.`,
      `Prepare drafts of documents and reports for the ${boss} to review.`,
      "Coordinate schedules, meetings and follow-ups for the department.",
      "Keep department records and documents organized.",
      `Step in for the ${boss} on tasks that have been delegated.`
    ],
    docs: ["Weekly Support Report", `Draft Documents Prepared for the ${boss}`]
  };
});

/**
 * Full position name for a role code, for example ACC becomes "CFO (CHIEF FINANCIAL
 * OFFICER)".
 */
function roleTitle(role){ return ROLE_INFO[role] ? ROLE_INFO[role].title : role; }

/**
 * Short label for a role, for example "CFO" or "ASSISTANT CFO".
 */
function roleShort(role){ return ROLE_INFO[role] ? ROLE_INFO[role].title.split(' (')[0] : role; }


/* ========================================================================
   22E. FILES (documents are stored online in Supabase Storage)
   ----------------------------------------------------------------------
   WHAT: Uploading and downloading documents (task files, role documents).
   HOW : Files go into a private bucket called "documents", inside a folder named after
         the owner's Reg Number, for example PMN-002/F-123. Only the owner and the Admin
         can read them (rules in 01_schema.sql). The task or document keeps the path.
   SEE : Nothing, but uploads and downloads of documents depend on it.
   ======================================================================== */

const FILE_BUCKET = 'documents';

/**
 * Uploads a file for the signed-in person and returns its path.
 *
 * HOW IT WORKS: The path is "<Reg Number>/<id>" so the database rule can check the owner.
 */
async function filePut(id, blob, source){
  const path = CURR.regNo + '/' + id;
  const { error } = await sb.storage.from(FILE_BUCKET).upload(path, blob,
    { contentType: blob.type || 'application/octet-stream', upsert:false });
  if(error) throw error;
  // every upload also gets a row in the Library (task and role documents too)
  FILES.push({ id:path, owner:CURR.regNo, name:blob.name || id, size:blob.size || 0, mime:blob.type || '',
               source:source || 'library', date:Date.now() });
  saveAll();
  return path;
}

/** Downloads a file by its path (allowed for the owner and the Admin only). */
async function fileGet(path){
  const { data, error } = await sb.storage.from(FILE_BUCKET).download(path);
  if(error) throw error;
  return data;
}

/** Deletes a file by its path (owner only). */
async function fileDel(path){
  const { error } = await sb.storage.from(FILE_BUCKET).remove([path]);
  if(error) throw error;
  FILES = FILES.filter(f => f.id !== path);        // also leaves the Library (shares go with it)
  SHARES = SHARES.filter(s => s.fileId !== path);
  saveAll();
}

/**
 * Takes a stored file and triggers a browser download.
 *
 * HOW IT WORKS: Creates a temporary link to the file and clicks it.
 */
async function downloadStored(fileId, name){
  try{
    const blob = await fileGet(fileId);
    if(!blob) return notice('File not found.');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
  }catch(e){
    notice('Could not open the file.');
  }
}

/**
 * Checks an upload: allowed type (PDF, Word, Excel, images...) and size up to 15 MB.
 *
 * HOW IT WORKS: Returns an error text, or an empty text when the file is fine.
 */
function checkUpload(f){
  if(!/\.(pdf|docx?|xlsx?|pptx?|csv|txt|png|jpe?g)$/i.test(f.name)) return 'This file type is not allowed. Use PDF, Word, Excel, PowerPoint, CSV, TXT, PNG or JPG.';
  if(f.size > 15 * 1024 * 1024) return 'File is too large (maximum 15 MB).';
  return '';
}

/**
 * Shows a file size as KB or MB.
 */
function fmtSize(n){
  n = Number(n || 0);
  return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
}


/* ========================================================================
   22F. PROFILE (every user, including Admin, edits their own)
   ----------------------------------------------------------------------
   WHAT: Personal profile: names, phone, email, photo, emergency contact.
   HOW : The photo is shrunk with a <canvas> before saving. A non-admin photo has status
         'pending' until the Admin approves it.
   SEE : Settings > My Profile, and the profile PDF.
   ======================================================================== */

/**
 * Makes sure a user has every profile field (older users only had a name).
 */
function ensureProfile(u){
  if(u.firstName === undefined){
    const p = String(u.name || '').trim().split(/\s+/).filter(Boolean);
    u.firstName  = p[0] || '';
    u.lastName   = p.length > 1 ? p[p.length - 1] : '';
    u.middleName = p.length > 2 ? p.slice(1, -1).join(' ') : '';
  }
  ['phone','email','gender','dob','address','emergencyName','emergencyPhone','bio'].forEach(k => { if(u[k] === undefined) u[k] = ''; });
  if(!u.joined) u.joined = Date.now();
  if(!u.photoStatus) u.photoStatus = u.photo ? 'pending' : 'none';
}

/**
 * Joins first, middle and last name in capital letters.
 */
function fullName(u){
  return [u.firstName, u.middleName, u.lastName].filter(Boolean).join(' ').toUpperCase();
}

/**
 * Two initials shown in place of a missing photo.
 */
function initials(u){
  return ((u.firstName || u.name || '?')[0] + (u.lastName || '')[0 ] ).toUpperCase().replace('UNDEFINED','');
}

/**
 * HTML for a person's round photo or their initials.
 *
 * HOW IT WORKS: approvedOnly = show the photo only after the Admin approved it.
 */
function avatarHtml(u, size, approvedOnly){
  const show = u.photo && (!approvedOnly || u.photoStatus === 'approved');
  return show
    ? `<img src="${u.photo}" class="avatar" style="width:${size}px;height:${size}px;">`
    : `<div class="avatar ph" style="width:${size}px;height:${size}px;font-size:${Math.round(size/3)}px;">${esc(initials(u))}</div>`;
}

/**
 * Percentage of profile fields that are filled.
 */
function profileCompleteness(u){
  const fields = ['firstName','middleName','lastName','phone','email','gender','dob','address','emergencyName','emergencyPhone','bio','photo'];
  return Math.round(fields.filter(k => u[k]).length / fields.length * 100);
}

const PHOTO_STATUS_TEXT = {
  none: 'No photo yet',
  pending: 'Waiting for Admin approval',
  approved: 'Approved',
  rejected: 'Rejected - upload a new photo'
};

/**
 * Settings > My Profile: photo, names, contact details and the save / download buttons.
 */
function profilePageHtml(){
  const u = CURR;
  const pct = profileCompleteness(u);
  const badge = u.photoStatus === 'approved' ? 'badge-green' : u.photoStatus === 'rejected' ? 'badge-red' : 'badge-gray';
  const field = (label, html) => `<label class="lbl">${label}</label>${html}`;

  return `
<div class="card" style="text-align:center;">
  ${avatarHtml(u, 110)}
  <div style="margin-top:10px;"><span class="badge ${badge}">${PHOTO_STATUS_TEXT[u.photoStatus] || ''}</span></div>
  <label class="small-btn" style="cursor:pointer;display:inline-block;margin-top:10px;">Upload Photo
    <input type="file" accept="image/jpeg,image/png,image/webp" style="display:none" onchange="handlePhoto(this)">
  </label>
  <p class="muted" style="font-size:12px;margin:10px 0 0;">Real photo, official clothes. Needs Admin approval.</p>
  <div style="margin:14px 0 6px;font-size:12px;">Profile completeness: <b>${pct}%</b></div>
  <div class="bar"><i style="width:${pct}%"></i></div>
</div>

<div class="set-title">Personal</div>
<div class="card">
  ${field('First Name *', `<input id="pfFirst" class="caps" value="${esc(u.firstName)}">`)}
  ${field('Middle Name *', `<input id="pfMiddle" class="caps" value="${esc(u.middleName)}">`)}
  ${field('Last Name *', `<input id="pfLast" class="caps" value="${esc(u.lastName)}">`)}
  ${field('Gender', `<select id="pfGender">
      <option value="" ${!u.gender ? 'selected' : ''}>Select</option>
      <option value="Male" ${u.gender === 'Male' ? 'selected' : ''}>Male</option>
      <option value="Female" ${u.gender === 'Female' ? 'selected' : ''}>Female</option>
    </select>`)}
  ${field('Date of Birth', `<input id="pfDob" type="date" value="${esc(u.dob)}">`)}
</div>

<div class="set-title">Contact</div>
<div class="card">
  ${field('Phone Number *', `<input id="pfPhone" type="tel" placeholder="+255 7XX XXX XXX" value="${esc(u.phone)}">`)}
  ${field('Email *', `<input id="pfEmail" type="email" value="${esc(u.email)}">`)}
  ${field('Address / City', `<input id="pfAddress" value="${esc(u.address)}">`)}
</div>

<div class="set-title">Emergency Contact</div>
<div class="card">
  ${field('Name', `<input id="pfEmName" class="caps" value="${esc(u.emergencyName)}">`)}
  ${field('Phone Number', `<input id="pfEmPhone" type="tel" value="${esc(u.emergencyPhone)}">`)}
</div>

<div class="set-title">About</div>
<div class="card">
  ${field('Short Bio', `<textarea id="pfBio">${esc(u.bio)}</textarea>`)}
</div>

<div class="set-title">Account</div>
<div class="card">
  ${field('Reg Number', `<input value="${esc(u.regNo)}" disabled>`)}
  ${field('Position', `<input value="${esc(roleTitle(u.role))}" disabled>`)}
  <p class="muted" style="font-size:12px;margin:12px 0 0;">Member since ${new Date(u.joined).toLocaleDateString()}</p>
</div>

<button class="btn btn-green" onclick="saveProfile()">Save Profile</button>
<button class="btn btn-outline" onclick="downloadProfile()">Download Profile (PDF)</button>`;
}

/**
 * Validates and saves the profile (three names, phone, email).
 */
function saveProfile(){
  const v = id => document.getElementById(id).value.trim();
  const first = v('pfFirst'), middle = v('pfMiddle'), last = v('pfLast');
  const phone = v('pfPhone'), email = v('pfEmail').toLowerCase();

  if(!first || !middle || !last){
    notice('Enter all three names: First, Middle and Last.');
    return;
  }
  if(!/^\+?[0-9\s-]{9,15}$/.test(phone)){
    notice('Enter a valid phone number, for example +255 7XX XXX XXX.');
    document.getElementById('pfPhone').focus();
    return;
  }
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){
    notice('Enter a valid email address.');
    document.getElementById('pfEmail').focus();
    return;
  }

  Object.assign(CURR, {
    firstName: first.toUpperCase(), middleName: middle.toUpperCase(), lastName: last.toUpperCase(),
    phone, email,
    gender: v('pfGender'), dob: v('pfDob'), address: v('pfAddress'),
    emergencyName: v('pfEmName').toUpperCase(), emergencyPhone: v('pfEmPhone'),
    bio: v('pfBio')
  });
  CURR.name = fullName(CURR);

  saveAll();
  render();
  notice('Profile saved.');
}

/**
 * Takes the chosen photo, crops and shrinks it with a <canvas>, and saves it as text.
 *
 * HOW IT WORKS: The result is a small JPEG, so it fits in localStorage. Non-admin photos
 * wait for approval.
 */
function handlePhoto(input){
  const f = input.files[0];
  input.value = '';
  if(!f) return;
  if(!/^image\/(jpeg|png|webp)$/.test(f.type)) return notice('Use a JPG, PNG or WEBP photo.');
  if(f.size > 8 * 1024 * 1024) return notice('Photo is too large (maximum 8 MB).');

  const img = new Image();
  img.onload = () => {
    const W = 360, H = 440;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    const r = Math.max(W / img.width, H / img.height);
    const w = img.width * r, h = img.height * r;
    ctx.drawImage(img, (W - w) / 2, (H - h) * 0.15, w, h);   // keeps the face slightly higher in the frame

    CURR.photo = c.toDataURL('image/jpeg', 0.85);
    CURR.photoStatus = isAdmin() ? 'approved' : 'pending';
    saveAll();

    if(!isAdmin()){
      USERS.filter(u => u.role === 'CEO').forEach(u => {
        addNotification(u.regNo, 'Photo Approval Needed', `${CURR.name} uploaded a profile photo for approval.`, 'task');
      });
    }
    render();
    notice(isAdmin() ? 'Profile photo saved.' : 'Photo uploaded and sent to Admin for approval.', 'ok');
  };
  img.onerror = () => notice('Could not read this image.');
  img.src = URL.createObjectURL(f);
}

/**
 * Admin approves or rejects a photo and the member is notified.
 */
function reviewPhoto(regNo, status){
  if(!isAdmin()) return;
  const u = USERS.find(x => x.regNo === regNo);
  if(!u) return;
  u.photoStatus = status;
  saveAll();
  addNotification(regNo, status === 'approved' ? 'Photo Approved' : 'Photo Rejected',
    status === 'approved' ? 'Your profile photo was approved and now appears in the Organization Structure.'
                          : 'Your profile photo was rejected. Upload a clear, real photo wearing official clothes.',
    status === 'approved' ? 'success' : 'warning');
  render();
}

const PROFILE_PDF_CSS = `
.p-top{text-align:center;margin:6px 0 10px}
.p-photo{display:flex;justify-content:center}
.p-name{font-size:26px;font-weight:800;margin-top:16px;letter-spacing:1px}
.p-role{font-size:13px;color:#555;margin-top:6px;letter-spacing:2px}
.p-meta{font-size:11px;color:#888;margin-top:8px}
.p-sec{font-size:11px;letter-spacing:2px;color:#666;text-transform:uppercase;margin:26px 0 6px;border-bottom:1px solid #ddd;padding-bottom:5px}
.p-tab td{border:0;padding:5px 6px;font-size:13px}
.p-tab td.k{width:30%;color:#666}
.p-bio{font-size:13px;line-height:1.6}
`;

/**
 * Downloads the profile as a PDF: PLANNERS heading, photo, name, position and details.
 */
function downloadProfile(){
  const u = CURR;
  const row = (k, v) => v ? `<tr><td class="k">${k}</td><td>${esc(v)}</td></tr>` : '';
  const section = (title, rows) => rows ? `<div class="p-sec">${title}</div><table class="p-tab">${rows}</table>` : '';

  printDocument(u.name, `
<div class="p-top">
  <div class="p-photo">${avatarHtml(u, 140)}</div>
  <div class="p-name">${esc(u.name)}</div>
  <div class="p-role">${esc(roleTitle(u.role))}</div>
  <div class="p-meta">${esc(u.regNo)} &nbsp;•&nbsp; Member since ${new Date(u.joined).toLocaleDateString()}</div>
</div>
${section('Personal', row('Gender', u.gender) + row('Date of Birth', u.dob))}
${section('Contact', row('Phone', u.phone) + row('Email', u.email) + row('Address', u.address))}
${section('Emergency Contact', row('Name', u.emergencyName) + row('Phone', u.emergencyPhone))}
${u.bio ? `<div class="p-sec">About</div><div class="p-bio">${esc(u.bio)}</div>` : ''}`,
  PROFILE_PDF_CSS, { brandOnly:true, hideBy:true });
}


/* ========================================================================
   22G. ORGANIZATION STRUCTURE
   ----------------------------------------------------------------------
   WHAT: The organization chart.
   HOW : Drawn with HTML + CSS only (flexbox and pseudo-elements for the connector
         lines). Download is allowed only when everyone has an approved photo.
   SEE : The CEO on top, department heads below, each with an assistant.
   ======================================================================== */

/*
 * EXTRA_CSS: styles for avatars, the progress bar and the org chart. They live here (in JS)
 * and not in styles.css because the PDF print window is a separate mini page that needs
 * its own copy of these rules. PROFILE_PDF_CSS above does the same for the profile PDF.
 */
const EXTRA_CSS = `
.avatar{border-radius:50%;object-fit:cover;display:inline-grid;place-items:center;background:var(--soft);color:var(--muted);font-weight:700;overflow:hidden;flex-shrink:0}
.avatar.ph{border:1px dashed var(--border)}
.bar{height:8px;background:var(--soft);border-radius:8px;overflow:hidden}
.bar i{display:block;height:100%;background:var(--green)}
.org-wrap{overflow-x:auto}
.org-center{display:flex;flex-direction:column;align-items:center;min-width:max-content;padding:6px}
.org-level{display:flex;gap:14px;justify-content:center}
.org-stem{width:2px;height:24px;background:var(--line,#999)}
.org-row{display:flex;gap:14px}
.org-node{position:relative;padding-top:24px;display:flex;flex-direction:column;align-items:center}
.org-node::before{content:'';position:absolute;top:0;left:-7px;right:-7px;height:2px;background:var(--line,#999)}
.org-node:first-child::before{left:50%}
.org-node:last-child::before{right:50%}
.org-node:only-child::before{display:none}
.org-node::after{content:'';position:absolute;top:0;left:50%;width:2px;height:24px;background:var(--line,#999);transform:translateX(-1px)}
.org-level .org-node{padding-top:0}
.org-level .org-node::before,.org-level .org-node::after{display:none}
.org-card{width:156px;text-align:center;border:1px solid var(--border);background:var(--card);border-radius:14px;padding:12px 8px;display:flex;flex-direction:column;align-items:center;gap:4px}
.org-card b{font-size:12px;text-transform:uppercase}
.org-card span{font-size:10px;color:var(--muted);text-transform:uppercase}
.org-card small{font-size:10px;color:var(--muted);word-break:break-all}
.org-card.vacant{border-style:dashed;opacity:.7}
.gt{font-size:12px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.5px;margin:16px 0 4px;display:flex;justify-content:space-between}
.nav button{position:relative}
.nav .nb{position:absolute;top:2px;right:10px;background:var(--red);color:#fff;font-style:normal;font-size:9px;min-width:15px;height:15px;border-radius:8px;display:grid;place-items:center;padding:0 4px}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}
.nav{justify-content:stretch;overflow-x:hidden}
.nav button{flex:1;min-width:0;padding:6px 2px;font-size:9px;letter-spacing:0}
.nav .nb{right:6px}
.org-stem.short{height:16px}
.org-card.assistant{width:140px;padding:10px 6px;background:var(--soft)}
.chat{display:flex;flex-direction:column;gap:6px;max-height:52vh;overflow-y:auto;padding:4px 2px;margin-bottom:10px}
.bub{max-width:80%;padding:9px 12px;border-radius:14px;font-size:13px;line-height:1.4;word-wrap:break-word}
.bub small{display:block;font-size:10px;opacity:.7;margin-top:3px}
.bub.me{align-self:flex-end;background:var(--green);color:#fff;border-bottom-right-radius:4px}
.bub.them{align-self:flex-start;background:var(--soft);color:var(--text);border-bottom-left-radius:4px}
.chat-input{display:flex;gap:8px;align-items:center}
.chat-input input{margin-top:0;flex:1}
`;
document.head.insertAdjacentHTML('beforeend', '<style>' + EXTRA_CSS + '</style>');

/**
 * HTML for one person card in the org chart.
 */
function orgCardHtml(u, cls){
  return `<div class="org-card ${cls || ''}">
    ${avatarHtml(u, cls === 'assistant' ? 64 : 84, true)}
    <b>${esc(u.name)}</b>
    <span>${esc(roleTitle(u.role))}</span>
    <small>${esc(u.phone || '')}</small>
    <small>${esc(u.email || '')}</small>
  </div>`;
}

/**
 * A dashed "VACANT" card for a position nobody holds yet.
 */
function orgVacantCardHtml(role, cls){
  const size = cls === 'assistant' ? 64 : 84;
  return `<div class="org-card vacant ${cls || ''}">
    <div class="avatar ph" style="width:${size}px;height:${size}px;font-size:${Math.round(size / 3)}px;">?</div>
    <b>VACANT</b><span>${esc(roleTitle(role))}</span>
  </div>`;
}

/**
 * One node of the chart (a card plus its connector lines).
 */
function orgNodeHtml(u){ return `<div class="org-node">${orgCardHtml(u)}</div>`; }

/**
 * A vacant node.
 */
function orgVacantHtml(role){ return `<div class="org-node">${orgVacantCardHtml(role)}</div>`; }

/**
 * One column per department: the head on top and the assistant below.
 */
function orgHeadColumnHtml(role){
  const heads = USERS.filter(u => u.role === role);
  const assistants = USERS.filter(u => u.role === ASSISTANT_OF[role]);
  return `<div class="org-node">
    ${heads.length ? heads.map(h => orgCardHtml(h)).join('') : orgVacantCardHtml(role)}
    <div class="org-stem short"></div>
    ${assistants.length ? assistants.map(a => orgCardHtml(a, 'assistant')).join('') : orgVacantCardHtml(ASSISTANT_OF[role], 'assistant')}
  </div>`;
}

/**
 * The whole chart: CEO at the top, then the five department columns.
 */
function orgChartHtml(){
  const top = USERS.filter(u => u.role === 'CEO');
  const heads = ROLE_ORDER.filter(r => r !== 'CEO');

  return `<div class="org-center">
    <div class="org-level">${top.map(orgNodeHtml).join('') || orgVacantHtml('CEO')}</div>
    <div class="org-stem"></div>
    <div class="org-row">${heads.map(orgHeadColumnHtml).join('')}</div>
  </div>`;
}

/**
 * On a narrow phone screen the chart scrolls sideways; start in the middle so the CEO is
 * visible.
 */
function centerOrgChart(){
  const wrap = document.querySelector('.org-wrap');
  if(wrap) wrap.scrollLeft = Math.max(0, (wrap.scrollWidth - wrap.clientWidth) / 2);
}

/**
 * Builds the Org Chart tab.
 */
function viewOrg(){
  return `
<div class="card">
  <h3 style="margin:0 0 6px;">Organization Structure</h3>
  <button class="btn btn-green" onclick="downloadOrg()">Download Organization Structure (PDF)</button>
</div>
<div class="card org-wrap">${orgChartHtml()}</div>`;
}

/**
 * Downloads the chart as a PDF, but only when every member has an approved photo.
 */
function downloadOrg(){
  const missing = USERS.filter(u => !(u.photo && u.photoStatus === 'approved'));
  if(missing.length){
    notice('Every member needs an approved profile photo (real photo, official clothes) before the Organization Structure can be downloaded.\n\nMissing: ' + missing.map(u => u.name).join(', ') + '.');
    return;
  }
  printDocument('Organization Structure', orgChartHtml());
}


/* ========================================================================
   22H. MESSAGES (private chats, the Everyone channel, file attachments)
   ----------------------------------------------------------------------
   WHAT: Chat between members, plus one channel that every member can write in.
   HOW : MESSAGES holds every message I may see: {from, to, text, date, read, delivered, file}.
         to = a Reg Number (private chat) or 'ALL' (the Everyone channel).
         Ticks: one = sent, two = delivered (the receiver's app downloaded it),
         blue two = read. The receiver's app sets these flags by itself.
   SEE : Messages page: Everyone on top, then people with their last message, time and
         unread count. Inside a chat: bubbles with time and ticks, "Online / Last seen",
         and an Attach button for pictures and documents.
   ======================================================================== */

const GROUP = 'ALL';           // the Everyone channel
let CHAT_WITH = null;          // open chat: a Reg Number, 'ALL', or null for the list
const IMG_CACHE = {};          // pictures already downloaded (message id -> temporary address)
const gSeenKey = () => 'pl_gseen_' + (CURR ? CURR.regNo : '');   // when I last opened Everyone

/** Opens the Messages page. */
function openMessages(){ go('msg'); }

/** Opens one chat ('ALL' = Everyone). */
function openChat(regNo){ CHAT_WITH = regNo; render(); }

/** All messages of one chat, oldest first. */
const chatThread = (a, b) => b === GROUP
  ? MESSAGES.filter(m => m.to === GROUP)
  : MESSAGES.filter(m => (m.from === a && m.to === b) || (m.from === b && m.to === a));

/** Private messages to me that I have not opened yet. */
const unreadDirect = () => CURR ? MESSAGES.filter(m => m.to === CURR.regNo && !m.read).length : 0;

/** Messages from others in Everyone that are newer than the last time I opened it. */
function groupUnread(){
  if(!CURR) return 0;
  const seen = Number(localStorage.getItem(gSeenKey()) || 0);
  return MESSAGES.filter(m => m.to === GROUP && m.from !== CURR.regNo && m.date > seen).length;
}

/** Shows the little red dot on the menu button when something is unread. */
function updateMessageBadge(){
  const dot = document.getElementById('menuDot');
  if(dot) dot.style.display = (unreadDirect() + groupUnread()) > 0 ? 'block' : 'none';
}

const clock = ts => new Date(ts).toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' });

/** Time today, otherwise the date. */
function shortTime(ts){
  const d = new Date(ts);
  return d.toDateString() === new Date().toDateString() ? clock(ts) : d.toLocaleDateString();
}

/** Heading above the messages of one day. */
function dayLabel(ts){
  const d = new Date(ts), t = new Date(), y = new Date(); y.setDate(t.getDate() - 1);
  return d.toDateString() === t.toDateString() ? 'Today' : d.toDateString() === y.toDateString() ? 'Yesterday' : d.toLocaleDateString();
}

/** Is this member online? (seen in the last 2.5 minutes and not hiding it) */
const isOnline = u => !!u && !u.hideSeen && !!u.lastSeen && (Date.now() - u.lastSeen) < 150000;

/** "Online", "Last seen 10:32" ... shown in the chat heading. */
function seenText(u){
  if(!u) return '';
  if(u.hideSeen) return 'Last seen hidden';
  if(!u.lastSeen) return 'Not seen yet';
  return isOnline(u) ? 'Online' : 'Last seen ' + shortTime(u.lastSeen);
}

/** The ticks under my own messages. */
function ticks(m){
  if(m.to === GROUP) return '<span class="tick" title="Sent">✓</span>';
  if(m.read) return '<span class="tick read" title="Read">✓✓</span>';
  if(m.delivered) return '<span class="tick" title="Delivered">✓✓</span>';
  return '<span class="tick" title="Sent">✓</span>';
}

/** A picture or document inside a bubble. Only the message id goes into the HTML (never the file path). */
function attachmentHtml(m){
  const f = m.file;
  if(!f || !FILE_ID_OK.test(String(f.id || ''))) return '';
  if(/^image\//.test(f.mime || '') || /\.(png|jpe?g|webp|gif)$/i.test(f.name || ''))
    return `<img class="chat-img" data-mid="${m.id}" alt="" onclick="downloadMsgFile('${m.id}')"><br>`;
  return `<a href="#" class="chat-file" onclick="downloadMsgFile('${m.id}');return false;">${esc(f.name)} (${fmtSize(f.size)})</a><br>`;
}

/** Fills the picture bubbles: downloads each picture once and shows it. */
function loadChatImages(){
  document.querySelectorAll('img.chat-img[data-mid]').forEach(img => {
    const m = MESSAGES.find(x => x.id === img.dataset.mid);
    if(!m || !m.file || !FILE_ID_OK.test(String(m.file.id))) return;
    if(IMG_CACHE[m.id]){ img.src = IMG_CACHE[m.id]; return; }
    fileGet(m.file.id).then(blob => { IMG_CACHE[m.id] = URL.createObjectURL(blob); img.src = IMG_CACHE[m.id]; }).catch(() => {});
  });
}

/** Downloads the file of a message. */
function downloadMsgFile(mid){
  const m = MESSAGES.find(x => x.id === mid);
  if(m && m.file && FILE_ID_OK.test(String(m.file.id))) downloadStored(m.file.id, m.file.name);
}

/** The short name used to tag a member: @ANNA_KIMARO (first and last name). */
const mentionKey = u => ((u.firstName || '') + '_' + (u.lastName || '')).toUpperCase().replace(/[^A-Z0-9_]/g, '');

/** The members tagged (@NAME) inside a text. */
function mentionedIn(text){
  const found = [];
  String(text || '').replace(/@([A-Za-z0-9_]{2,60})/g, (all, key) => {
    const u = USERS.find(x => mentionKey(x) === key.toUpperCase());
    if(u && !found.includes(u)) found.push(u);
    return all;
  });
  return found;
}

/**
 * Turns message text into safe HTML: line breaks, clickable web links and highlighted @tags.
 *
 * HOW IT WORKS: Everything typed is escaped first, so nothing a person types can become HTML.
 * Only http(s) addresses become links (they open in a new tab). Tags are not looked for inside links.
 */
function messageHtml(text){
  const raw = String(text || '');
  const plain = s => esc(s)
    .replace(/@([A-Za-z0-9_]{2,60})/g, (all, key) => {
      const u = USERS.find(x => mentionKey(x) === key.toUpperCase());
      return u ? `<span class="mention">@${esc(u.name)}</span>` : all;
    })
    .replace(/\n/g, '<br>');

  const urlRe = /(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]])/gi;
  let out = '', last = 0, m;
  while((m = urlRe.exec(raw))){
    out += plain(raw.slice(last, m.index));
    const url = esc(m[0]);
    out += `<a href="${url}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">${url}</a>`;
    last = m.index + m[0].length;
  }
  return out + plain(raw.slice(last));
}

/** Notifies the members who were tagged in an Everyone message. */
function notifyMentioned(text){
  mentionedIn(text).filter(u => u.regNo !== CURR.regNo).forEach(u => {
    addNotification(u.regNo, 'You were mentioned', `${CURR.name} mentioned you in Everyone: ${text.slice(0, 80)}`, 'info');
  });
}

/** While typing "@" in Everyone: shows matching members to tag. */
function onChatInput(box){
  const list = document.getElementById('mentionBox');
  if(!list) return;
  const m = CHAT_WITH === GROUP ? /(?:^|\s)@([A-Za-z0-9_]{0,40})$/.exec(box.value.slice(0, box.selectionStart ?? box.value.length)) : null;
  if(!m){ list.innerHTML = ''; return; }
  const q = m[1].toUpperCase();
  const hits = USERS.filter(u => u.regNo !== CURR.regNo && (mentionKey(u).startsWith(q) || u.name.toUpperCase().includes(q))).slice(0, 5);
  list.innerHTML = hits.map(u => `<button class="mention-item no-tr" onclick="insertMention('${u.regNo}')">${esc(u.name)}</button>`).join('');
}

/** Puts the chosen member's tag into the message box. */
function insertMention(reg){
  const u = USERS.find(x => x.regNo === reg), box = document.getElementById('chatText');
  if(!u || !box) return;
  const pos = box.selectionStart ?? box.value.length;
  const before = box.value.slice(0, pos).replace(/@([A-Za-z0-9_]{0,40})$/, '@' + mentionKey(u) + ' ');
  box.value = before + box.value.slice(pos);
  box.focus();
  document.getElementById('mentionBox').innerHTML = '';
}

/** Tap a bubble: shows or hides its Copy and Forward buttons (without redrawing the chat). */
function toggleBubble(id){
  const old = document.querySelector('.bub-actions');
  const same = old && old.dataset.mid === id;
  if(old) old.remove();
  if(same) return;
  const bub = document.querySelector('.bub[data-mid="' + id + '"]');
  const m = MESSAGES.find(x => x.id === id);
  if(!bub || !m) return;
  bub.insertAdjacentHTML('afterend', `
    <div class="bub-actions ${m.from === CURR.regNo ? 'me' : ''}" data-mid="${id}">
      <button class="small-btn" onclick="copyMessage('${id}')">Copy</button>
      <button class="small-btn" onclick="openForward('${id}')">Forward</button>
    </div>`);
  translateDOM(bub.nextElementSibling);
}

/** Copies text to the clipboard (with a fallback for older browsers). */
async function copyText(text){
  try{ await navigator.clipboard.writeText(text); return true; }
  catch(e){
    const t = document.createElement('textarea');
    t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select();
    let ok = false;
    try{ ok = document.execCommand('copy'); }catch(err){ ok = false; }
    t.remove();
    return ok;
  }
}

/** Copies the text of a message. */
async function copyMessage(id){
  const m = MESSAGES.find(x => x.id === id);
  if(!m) return;
  const ok = await copyText(m.text || (m.file ? m.file.name : ''));
  notice(ok ? 'Copied.' : 'Could not copy.', ok ? 'ok' : 'err');
}

/** Pop-up: choose who gets the forwarded message. */
function openForward(id){
  const m = MESSAGES.find(x => x.id === id);
  if(!m) return;
  showModal(`
<button class="close" onclick="closeModal()">Close</button>
<h3 style="margin-top:0;">Forward to</h3>
<div class="fwd-list">
  <div class="row" onclick="forwardMessage('${id}','${GROUP}')"><b style="font-size:13px;">Everyone</b></div>
  ${USERS.filter(u => u.regNo !== CURR.regNo).map(u => `
  <div class="row no-tr" onclick="forwardMessage('${id}','${u.regNo}')">
    <div style="display:flex;gap:10px;align-items:center;">${avatarHtml(u, 34)}<b style="font-size:13px;">${esc(u.name)}</b></div>
  </div>`).join('')}
</div>`);
}

/**
 * Sends a copy of a message to someone else.
 *
 * HOW IT WORKS: Makes a new message with the same text and picture or document, marked
 * "Forwarded from <name>". A file is shared with the new receiver so they can open it.
 */
function forwardMessage(id, to){
  const m = MESSAGES.find(x => x.id === id);
  if(!m || (to !== GROUP && !USERS.some(u => u.regNo === to))) return;
  if(m.file && FILE_ID_OK.test(String(m.file.id))){
    const f = FILES.find(x => x.id === m.file.id);
    const already = SHARES.some(s => s.fileId === m.file.id && (s.to === to || s.to === GROUP));
    if(f && f.owner !== to && !already) shareFile(m.file.id, to, '');
  }
  MESSAGES.push({ id:newId('M'), from:CURR.regNo, to, text:m.text || '', date:Date.now(), read:false, delivered:false,
                  file:m.file || null, fwd:m.fwd || nameOf(m.from) });
  saveAll();
  closeModal();
  CHAT_WITH = to;
  render();
  notice('Message forwarded.', 'ok');
}

/** The Messages page: the list of chats, or the open chat. */
function viewMessages(){
  if(CHAT_WITH === GROUP || (CHAT_WITH && USERS.some(u => u.regNo === CHAT_WITH))) return chatHtml(CHAT_WITH);
  CHAT_WITH = null;

  // one entry per person: last message and unread count
  const people = USERS.filter(u => u.regNo !== CURR.regNo).map(u => {
    const t = chatThread(CURR.regNo, u.regNo);
    return { u, last:t[t.length - 1], unread:t.filter(m => m.to === CURR.regNo && !m.read).length };
  }).sort((a, b) => (b.last ? b.last.date : 0) - (a.last ? a.last.date : 0));

  const g = chatThread(CURR.regNo, GROUP), gl = g[g.length - 1], gu = groupUnread();
  const preview = m => !m ? 'No messages yet.' : (m.file && !m.text ? (m.file.name || 'File') : m.text);

  return `
<div class="card">
  <h3 style="margin:0 0 6px;">Messages</h3>
  <div class="row" style="cursor:pointer;" onclick="openChat('${GROUP}')">
    <div style="display:flex;gap:12px;align-items:center;min-width:0;">
      <div class="avatar ph" style="width:44px;height:44px;font-size:12px;">ALL</div>
      <div style="min-width:0;"><b style="font-size:13px;">Everyone</b><br>
        <small class="muted no-tr" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:190px;">${gl ? esc(nameOf(gl.from)) + ': ' + esc(preview(gl)) : ''}</small></div>
    </div>
    <div style="text-align:right;">${gl ? `<small class="muted no-tr">${shortTime(gl.date)}</small>` : ''}${gu ? `<br><em class="nb2">${gu}</em>` : ''}</div>
  </div>
  ${people.map(c => `
  <div class="row" style="cursor:pointer;" onclick="openChat('${c.u.regNo}')">
    <div style="display:flex;gap:12px;align-items:center;min-width:0;">
      <div class="avatar-wrap">${avatarHtml(c.u, 44)}${isOnline(c.u) ? '<i class="dot-on"></i>' : ''}</div>
      <div style="min-width:0;"><b style="font-size:13px;">${esc(c.u.name)}</b><br>
        <small class="muted no-tr" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:190px;">${c.last ? esc(preview(c.last)) : esc(roleShort(c.u.role))}</small></div>
    </div>
    <div style="text-align:right;">${c.last ? `<small class="muted no-tr">${shortTime(c.last.date)}</small>` : ''}${c.unread ? `<br><em class="nb2">${c.unread}</em>` : ''}</div>
  </div>`).join('')}
</div>`;
}

/** One open chat: heading, bubbles (with day, time and ticks) and the message box. */
function chatHtml(regNo){
  const group = regNo === GROUP;
  const u = group ? null : USERS.find(x => x.regNo === regNo);
  const msgs = chatThread(CURR.regNo, regNo);

  // opening the chat = reading it
  if(group) localStorage.setItem(gSeenKey(), String(Date.now()));
  else{
    let changed = false;
    msgs.forEach(m => { if(m.to === CURR.regNo && !m.read){ m.read = true; m.delivered = true; changed = true; } });
    if(changed) saveAll();
  }

  let lastDay = '';
  const bubbles = msgs.map(m => {
    const day = new Date(m.date).toDateString();
    const sep = day !== lastDay ? `<div class="day">${dayLabel(m.date)}</div>` : '';
    lastDay = day;
    const mine = m.from === CURR.regNo;
    const who = group && !mine ? `<b class="who">${esc(nameOf(m.from))}</b>` : '';
    const fwd = m.fwd ? `<div class="fwd">${L('Forwarded from ', 'Imetumwa kutoka ')}${esc(m.fwd)}</div>` : '';
    return sep + `<div class="bub ${mine ? 'me' : 'them'} no-tr" data-mid="${m.id}" onclick="toggleBubble('${m.id}')">${fwd}${who}${attachmentHtml(m)}${m.text ? messageHtml(m.text) : ''}<small>${clock(m.date)}${mine ? ' ' + ticks(m) : ''}</small></div>`;
  }).join('');

  return `
<button class="set-back" onclick="CHAT_WITH=null;render()">‹ Messages</button>
<div class="card">
  <div style="display:flex;gap:12px;align-items:center;margin-bottom:12px;">
    ${group ? '<div class="avatar ph" style="width:44px;height:44px;font-size:12px;">ALL</div>'
            : `<div class="avatar-wrap">${avatarHtml(u, 44)}${isOnline(u) ? '<i class="dot-on"></i>' : ''}</div>`}
    <div><b style="font-size:14px;">${group ? 'Everyone' : esc(u.name)}</b><br>
      <small class="muted">${group ? USERS.length + ' members' : seenText(u)}</small></div>
  </div>
  <div class="chat" id="chatBox">${bubbles || '<div class="empty">No messages yet.</div>'}</div>
  <div id="mentionBox" class="mention-box"></div>
  <div class="chat-input">
    <label class="small-btn" style="cursor:pointer;">Attach
      <input type="file" style="display:none" onchange="sendAttachment(this)"></label>
    <input id="chatText" placeholder="Type a message" autocomplete="off" oninput="onChatInput(this)" onkeydown="if(event.key==='Enter'){sendMessage();}">
    <button class="small-btn btn-green" onclick="sendMessage()">Send</button>
  </div>
</div>`;
}

/** Sends the typed text. */
function sendMessage(){
  const box = document.getElementById('chatText');
  if(!box || !CHAT_WITH) return;
  const text = box.value.trim();
  if(!text) return;
  MESSAGES.push({ id:newId('M'), from:CURR.regNo, to:CHAT_WITH, text, date:Date.now(), read:false, delivered:false, file:null });
  if(CHAT_WITH === GROUP) notifyMentioned(text);     // @tags in the Everyone channel notify the person
  saveAll();
  render();
}

/**
 * Sends a picture or a document in the open chat.
 *
 * HOW IT WORKS: Uploads the file, shares it with the receiver (or everyone), then sends a message
 * that points to it. Whatever is typed in the box becomes the caption.
 */
async function sendAttachment(input){
  const f = input.files[0];
  input.value = '';
  if(!f || !CHAT_WITH) return;
  const err = checkUpload(f);
  if(err) return notice(err);

  const caption = (document.getElementById('chatText') || {}).value || '';
  let path;
  try{ path = await filePut(newId('F'), f, 'chat'); }
  catch(e){ return notice('Could not upload the file: ' + (e.message || e)); }

  shareFile(path, CHAT_WITH, '');
  MESSAGES.push({ id:newId('M'), from:CURR.regNo, to:CHAT_WITH, text:caption.trim(), date:Date.now(), read:false, delivered:false,
                  file:{ id:path, name:f.name, size:f.size, mime:f.type || '' } });
  saveAll();
  render();
}


/* ========================================================================
   22I. LIBRARY (every document and picture in one place, and sending them)
   ----------------------------------------------------------------------
   WHAT: A list of all files I can open: my own uploads, task and role documents, files that
         were sent to me, and files from chats. I can upload, preview, download and send them.
   HOW : Every upload is registered in FILES (database table "files"). Sending a file adds a
         row to SHARES (table "file_shares"); the database lets the receiver open it.
   SEE : Library page: filter buttons, then one row per file with Download / Send buttons.
   ======================================================================== */

let LIB_FILTER = 'all';        // all | mine | received | sent

const isImg = f => /^image\//.test(f.mime || '') || /\.(png|jpe?g|webp|gif)$/i.test(f.name || '');
const fileTag = f => isImg(f) ? 'IMG' : (String(f.name).split('.').pop() || 'FILE').slice(0, 4).toUpperCase();
const sourceLabel = s => ({ task:'Task document', role:'Role document', chat:'Chat attachment', library:'Library upload' }[s] || 'File');

/** Names of the people a file was sent to ('Everyone' for all). */
function sharedWithText(f){
  const sh = SHARES.filter(s => s.fileId === f.id);
  if(!sh.length) return '';
  return sh.some(s => s.to === GROUP) ? 'Everyone' : sh.map(s => nameOf(s.to)).join(', ');
}

/** The files to show for the chosen filter, newest first. */
function libraryFiles(){
  const me = CURR.regNo;
  const toMe = f => f.owner !== me && SHARES.some(s => s.fileId === f.id && (s.to === me || s.to === GROUP));
  let list = FILES.slice().sort((a, b) => b.date - a.date);
  if(LIB_FILTER === 'mine') list = list.filter(f => f.owner === me);
  else if(LIB_FILTER === 'received') list = list.filter(toMe);
  else if(LIB_FILTER === 'sent') list = list.filter(f => f.owner === me && SHARES.some(s => s.fileId === f.id));
  return list;
}

/** The Library page. */
function viewLibrary(){
  const chips = [['all','All'], ['mine','My files'], ['received','Received'], ['sent','Sent by me']];
  const list = libraryFiles();
  return `
<div class="card">
  <h3 style="margin:0 0 10px;">Library</h3>
  <label class="small-btn" style="cursor:pointer;display:inline-block;">Upload Files
    <input type="file" multiple style="display:none" onchange="uploadToLibrary(this)"></label>
  <div class="chips">${chips.map(([k, l]) => `<button class="chip ${LIB_FILTER === k ? 'on' : ''}" onclick="LIB_FILTER='${k}';render()">${l}</button>`).join('')}</div>
</div>
<div class="card">
  ${list.length ? list.map(libraryRowHtml).join('') : '<div class="empty">No files here yet.</div>'}
</div>`;
}

/** One file row: type, name, details and the action buttons. */
function libraryRowHtml(f){
  const mine = f.owner === CURR.regNo;
  const sent = sharedWithText(f);
  return `
<div class="row" style="align-items:flex-start;">
  <div style="display:flex;gap:10px;min-width:0;">
    <div class="ftype">${esc(fileTag(f))}</div>
    <div style="min-width:0;">
      <b style="font-size:13px;word-break:break-word;">${esc(f.name)}</b><br>
      <small class="muted">${fmtSize(f.size)} • ${new Date(f.date).toLocaleDateString()} • ${mine ? 'You' : esc(nameOf(f.owner))} • ${sourceLabel(f.source)}</small>
      ${sent ? `<br><small class="muted">Sent to: ${esc(sent)}</small>` : ''}
    </div>
  </div>
  <div class="lib-actions">
    ${isImg(f) ? `<button class="small-btn" onclick="previewFile('${f.id}')">Preview</button>` : ''}
    <button class="small-btn" onclick="downloadLib('${f.id}')">Download</button>
    ${mine ? `<button class="small-btn btn-green" onclick="openSendFile('${f.id}')">Send</button>` : ''}
    ${isAdmin() ? `<button class="small-btn btn-red" onclick="askDeleteFile('${f.id}')">Delete</button>`
      : (mine && f.source === 'library' ? `<button class="small-btn btn-red" onclick="removeLibraryFile('${f.id}')">Remove</button>` : '')}
  </div>
</div>`;
}

/** Uploads files straight into the Library. */
async function uploadToLibrary(input){
  const files = [...input.files];
  input.value = '';
  for(const f of files){
    const err = checkUpload(f);
    if(err) return notice(err);
    try{ await filePut(newId('F'), f, 'library'); }
    catch(e){ return notice('Could not upload the file: ' + (e.message || e)); }
  }
  render();
  notice('Files uploaded.', 'ok');
}

/** Downloads a library file. */
function downloadLib(id){
  const f = FILES.find(x => x.id === id);
  if(f) downloadStored(f.id, f.name);
}

/** Shows a picture in a pop-up. */
async function previewFile(id){
  const f = FILES.find(x => x.id === id);
  if(!f) return;
  try{
    const blob = await fileGet(f.id);
    const url = URL.createObjectURL(blob);
    showModal(`<button class="close" onclick="closeModal()">Close</button><h3 style="margin-top:0;">${esc(f.name)}</h3><img src="${url}" alt="" style="max-width:100%;border-radius:10px;">`);
  }catch(e){ notice('Could not open the file.'); }
}

/** Removes a file I uploaded to the Library. */
async function removeLibraryFile(id){
  const f = FILES.find(x => x.id === id);
  if(!f || f.owner !== CURR.regNo || f.source !== 'library') return;
  try{ await fileDel(id); }catch(e){ return notice('Could not remove the file: ' + (e.message || e)); }
  render();
}

/** Pop-up: the Admin confirms deleting a file for good. */
function askDeleteFile(id){
  const f = FILES.find(x => x.id === id);
  if(!isAdmin() || !f) return;
  showModal(`
<h3 style="margin-top:0;">Delete file?</h3>
<p style="font-size:13px;word-break:break-word;">${esc(f.name)}</p>
<p class="muted" style="font-size:12px;">The file is deleted for everybody it was sent to, and it is removed from tasks and role documents. This cannot be undone.</p>
<button class="btn btn-red" onclick="confirmDeleteFile('${f.id}')">Yes, delete</button>
<button class="btn" onclick="closeModal()">Cancel</button>`);
}

/**
 * Deletes a file for good (Admin only).
 *
 * HOW IT WORKS: Takes the file out of the tasks and role documents that point to it, then deletes
 * the stored file; its Library row and shares go with it. The action is written to the audit trail.
 */
async function confirmDeleteFile(id){
  const f = FILES.find(x => x.id === id);
  if(!isAdmin() || !f) return;
  TASKS.forEach(t => { if(t.files) t.files = t.files.filter(x => x.id !== id); });
  DOCSUBS = DOCSUBS.filter(d => d.fileId !== id);
  try{ await fileDel(id); }
  catch(e){
    await loadAll(false);
    render();
    return notice('Could not delete the file: ' + (e.message || e));
  }
  AUDIT.push({ id:newId('A'), action:'DELETE FILE', journalNo:'-', by:CURR.regNo, byName:CURR.name, date:Date.now(), details:f.name });
  saveAll();
  closeModal();
  render();
  notice('File deleted.', 'ok');
}

/** Pop-up: choose who gets the file. */
function openSendFile(id){
  const f = FILES.find(x => x.id === id);
  if(!f || f.owner !== CURR.regNo) return;
  showModal(`
<button class="close" onclick="closeModal()">Close</button>
<h3 style="margin-top:0;">Send File</h3>
<p style="font-size:13px;word-break:break-word;">${esc(f.name)}</p>
<select id="sendTo">
  <option value="${GROUP}">Everyone</option>
  ${USERS.filter(u => u.regNo !== CURR.regNo).map(u => `<option value="${u.regNo}">${esc(u.name)} (${esc(roleShort(u.role))})</option>`).join('')}
</select>
<input id="sendNote" placeholder="Add a note (optional)" maxlength="200">
<button class="btn btn-green" onclick="sendFile('${f.id}')">Send</button>`);
}

/** Gives a person (or everyone) the right to open a file. Returns nothing; saveAll() stores it. */
function shareFile(fileId, to, note){
  SHARES.push({ id:newId('S'), fileId, from:CURR.regNo, to, note:note || '', date:Date.now() });
}

/** Sends a library file to the chosen person. */
function sendFile(id){
  const f = FILES.find(x => x.id === id);
  if(!f || f.owner !== CURR.regNo) return;
  const to = document.getElementById('sendTo').value;
  const note = document.getElementById('sendNote').value.trim();
  if(SHARES.some(s => s.fileId === id && s.to === to)){
    notice('This file was already sent to that person.');
    return;
  }
  shareFile(id, to, note);
  const receivers = to === GROUP ? USERS.filter(u => u.regNo !== CURR.regNo) : USERS.filter(u => u.regNo === to);
  receivers.forEach(u => addNotification(u.regNo, 'File Received', `${CURR.name} sent you a file: ${f.name}`, 'info'));
  saveAll();
  closeModal();
  render();
  notice('File sent.', 'ok');
}


/* ========================================================================
   22J. SECURITY AND PRIVACY (a page for every member)
   ----------------------------------------------------------------------
   WHAT: Shows who I am signed in as, lets me change my password, hide my "last seen",
         sign out on every device, and explains who can see what.
   HOW : Hiding "last seen" stores hideSeen in my profile and clears my last_seen time.
         "Sign out on all devices" asks Supabase to end every session of this account.
   SEE : Menu > Security & Privacy.
   ======================================================================== */

/** The Security & Privacy page. */
function viewSecurity(){
  return `
<div class="card">
  <h3 style="margin:0 0 8px;">Security &amp; Privacy</h3>
  <div class="kv"><span>Reg Number</span><b>${esc(CURR.regNo)}</b></div>
  <div class="kv"><span>Position</span><b>${esc(roleTitle(CURR.role))}</b></div>
  <div class="kv"><span>Last sign-in</span><b class="no-tr">${AUTH_LAST ? new Date(AUTH_LAST).toLocaleString() : '-'}</b></div>
</div>

<h4 style="margin:18px 0 8px;">Change Password</h4>
${securityPageHtml()}

<div class="set-group">
  <div class="set-row">
    <span><b>Show when I was last online</b></span>
    <button class="switch ${CURR.hideSeen ? '' : 'on'}" onclick="toggleSeen()" aria-label="Show last seen"></button>
  </div>
</div>

<div class="card">
  <h4 style="margin:0 0 6px;">Sessions</h4>
  <p class="muted" style="font-size:12px;margin:0;">Lost a phone or used someone else's device? End every session of your account.</p>
  <button class="btn btn-red" onclick="signOutEverywhere()">Sign out on all devices</button>
</div>

<div class="card">
  <h4 style="margin:0 0 8px;">Who can see what</h4>
  <ul class="priv-list">
    <li>Private messages: only you and the other person. Nobody else, not even the Admin.</li>
    <li>Everyone channel: all members.</li>
    <li>Your files: only you, and the people you send them to. The Admin also sees task and role documents.</li>
    <li>Journals and accounts: every member can read; only the Accountant records.</li>
    <li>Name, phone and e-mail: all members. Birthday, address and emergency contact: you and the Admin.</li>
    <li>Passwords: nobody can read them, not even the Admin. The Admin can only set a temporary one.</li>
    <li>Everything the Admin deletes goes to the Recycle Bin and every action is recorded.</li>
  </ul>
</div>`;
}

/** Turns "last seen" on or off. */
function toggleSeen(){
  CURR.hideSeen = !CURR.hideSeen;
  if(CURR.hideSeen) CURR.lastSeen = null;
  saveAll();
  beat();
  render();
}

/** Ends the session on every device, then reloads. */
async function signOutEverywhere(){
  try{ await flushSync(); await sb.auth.signOut({ scope:'global' }); }catch(e){ console.error(e); }
  location.reload();
}


/* ========================================================================
   22K. ADMIN TOOLS (edit members, reset a password, Recycle Bin)
   ----------------------------------------------------------------------
   WHAT: The Admin can edit any member, set a temporary password, and delete or restore
         journals, tasks, accounts, role documents and members.
   HOW : Deleting removes the row; the database copies it to the "trash" table by itself.
         Restoring puts that copy back. A password cannot be READ by anyone (Supabase keeps
         only a hash); the Admin can only SET a temporary one through the "admin-users"
         Edge Function, and the member must choose a new password at the next sign-in.
   SEE : Settings > Manage Users > Edit, and Settings > Recycle Bin.
   ======================================================================== */

/** <option> list of all positions, with one selected. */
function roleOptions(selected){
  const opt = r => `<option value="${r}" ${r === selected ? 'selected' : ''}>${ROLE_INFO[r].title}</option>`;
  return ROLE_ORDER.filter(r => r !== 'CEO').concat('CEO').map(opt).join('') +
         `<optgroup label="Assistants">${Object.values(ASSISTANT_OF).map(opt).join('')}</optgroup>`;
}

/** Pop-up: edit a member (Admin only). */
function openEditMember(reg){
  if(!isAdmin()) return;
  const u = USERS.find(x => x.regNo === reg);
  if(!u) return;
  const self = u.uid === AUTH_UID;
  showModal(`
<button class="close" onclick="closeModal()">Close</button>
<h3 style="margin-top:0;">Edit Member</h3>
<p class="muted" style="font-size:12px;margin:0;">${esc(u.regNo)}</p>
<input id="emFirst" class="caps" value="${esc(u.firstName)}" placeholder="First Name">
<input id="emMiddle" class="caps" value="${esc(u.middleName)}" placeholder="Middle Name">
<input id="emLast" class="caps" value="${esc(u.lastName)}" placeholder="Last Name">
<input id="emPhone" type="tel" value="${esc(u.phone)}" placeholder="Phone Number">
<input id="emEmail" type="email" value="${esc(u.email)}" placeholder="Email">
<select id="emRole" ${self ? 'disabled' : ''}>${roleOptions(u.role)}</select>
<button class="btn btn-green" onclick="saveMember('${u.regNo}')">Save Changes</button>

<h4 style="margin:20px 0 4px;">Password</h4>
<p class="muted" style="font-size:12px;margin:0;">Nobody can see anyone's password. You can set a temporary one; the member must choose a new password at the next sign-in.</p>
<input id="emPass" type="text" autocomplete="off" placeholder="Temporary password (at least 8 characters)">
<button class="btn" onclick="resetMemberPassword('${u.regNo}')">Reset Password</button>

${self || u.regNo === 'PMN-001' ? '' : `
<h4 style="margin:20px 0 4px;">Remove</h4>
<p class="muted" style="font-size:12px;margin:0;">A removed member loses access at once. You can restore them from the Recycle Bin.</p>
<button class="btn btn-red" onclick="removeMember('${u.regNo}')">Remove Member</button>`}`);
}

/** Saves the Admin's changes to a member. */
function saveMember(reg){
  if(!isAdmin()) return;
  const u = USERS.find(x => x.regNo === reg);
  if(!u) return;
  const v = id => document.getElementById(id).value.trim();
  const first = v('emFirst'), middle = v('emMiddle'), last = v('emLast'), phone = v('emPhone'), email = v('emEmail').toLowerCase();

  if(!first || !last){ notice('Enter at least the first and last name.'); return; }
  if(phone && !/^\+?[0-9\s-]{9,15}$/.test(phone)){ notice('Enter a valid phone number, for example +255 7XX XXX XXX.'); return; }
  if(email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){ notice('Enter a valid email address.'); return; }

  Object.assign(u, { firstName:first.toUpperCase(), middleName:middle.toUpperCase(), lastName:last.toUpperCase(), phone, email });
  u.name = fullName(u);
  if(u.uid !== AUTH_UID) u.role = document.getElementById('emRole').value;

  AUDIT.push({ id:newId('A'), action:'EDIT MEMBER', journalNo:'-', by:CURR.regNo, byName:CURR.name, date:Date.now(), details:u.regNo });
  saveAll();
  closeModal();
  render();
  notice('Member updated.', 'ok');
}

/** Sets a temporary password for a member (through the Edge Function). */
async function resetMemberPassword(reg){
  if(!isAdmin()) return;
  const u = USERS.find(x => x.regNo === reg);
  const password = document.getElementById('emPass').value;
  if(!u) return;
  if(password.length < 8){ notice('The temporary password must have at least 8 characters.'); return; }

  const { data, error } = await sb.functions.invoke('admin-users', { body:{ action:'reset_password', uid:u.uid, password } });
  const problem = error ? error.message : (data && data.error);
  if(problem){
    notice('Could not reset the password: ' + problem + '\nHas the "admin-users" function been deployed in Supabase?');
    return;
  }
  u.mustChange = true;                                   // the member must choose a new password
  AUDIT.push({ id:newId('A'), action:'RESET PASSWORD', journalNo:'-', by:CURR.regNo, byName:CURR.name, date:Date.now(), details:u.regNo });
  saveAll();
  closeModal();
  notice('Password reset. Give the member the temporary password; they must choose a new one when they sign in.', 'ok');
}

/** Removes a member (goes to the Recycle Bin). */
function removeMember(reg){
  const i = USERS.findIndex(x => x.regNo === reg);
  if(i >= 0) deleteUser(i);
}

/** Pop-up: confirm moving a task or a role document to the Recycle Bin. */
function askDelete(kind, id){
  if(!isAdmin()) return;
  showModal(`
<h3 style="margin-top:0;">Move to the Recycle Bin</h3>
<p style="font-size:13px;">You can restore it later from Settings > Recycle Bin.</p>
<button class="btn btn-red" onclick="doDelete('${kind}','${id}')">Yes, move it</button>
<button class="btn" onclick="closeModal()">Cancel</button>`);
}

/** Deletes the chosen task or role document (the database copies it to the bin). */
function doDelete(kind, id){
  if(!isAdmin()) return;
  let label = '';
  if(kind === 'task'){ const t = TASKS.find(x => x.id === id); label = t ? t.title : id; TASKS = TASKS.filter(x => x.id !== id); }
  else if(kind === 'docsub'){ const d = DOCSUBS.find(x => x.id === id); label = d ? d.docName : id; DOCSUBS = DOCSUBS.filter(x => x.id !== id); }
  else return;
  AUDIT.push({ id:newId('A'), action:'DELETE ' + kind.toUpperCase(), journalNo:'-', by:CURR.regNo, byName:CURR.name, date:Date.now(), details:label });
  saveAll();
  closeModal();
  render();
}

const BIN_KIND = { journals:'Journal entry', tasks:'Task', custom_accounts:'Account', docsubs:'Role document', profiles:'Member', contributions:'Contribution' };

/** A readable name for an item in the bin. */
function binLabel(t){
  const d = t.data || {}, dd = d.data || {};
  if(t.kind === 'journals') return (d.journal_no || '') + ' ' + (dd.description || '');
  if(t.kind === 'tasks') return dd.title || t.refId;
  if(t.kind === 'custom_accounts') return d.id || t.refId;
  if(t.kind === 'docsubs') return (dd.docName || '') + ' - ' + (dd.name || '');
  if(t.kind === 'profiles') return (dd.name || '') + ' (' + (d.reg_no || '') + ')';
  if(t.kind === 'contributions') return nameOf(d.reg_no) + ' - ' + (d.month || '') + ' - TZS ' + fmt(d.amount);
  return t.refId;
}

/** Settings > Recycle Bin. */
function binPageHtml(){
  const items = TRASH.slice().sort((a, b) => b.date - a.date);
  if(!items.length) return '<div class="card"><div class="empty">Recycle bin is empty.</div></div>';
  return `<div class="card">${items.map(t => `
  <div class="row" style="align-items:flex-start;">
    <div style="min-width:0;">
      <b style="font-size:13px;word-break:break-word;">${esc(binLabel(t))}</b><br>
      <small class="muted">${BIN_KIND[t.kind] || 'Item'} • ${new Date(t.date).toLocaleString()} • ${esc(nameOf(t.by))}</small>
    </div>
    <div class="lib-actions">
      <button class="small-btn btn-green" onclick="restoreFromTrash(${Number(t.id)})">Restore</button>
      <button class="small-btn btn-red" onclick="purgeTrash(${Number(t.id)})">Delete forever</button>
    </div>
  </div>`).join('')}</div>`;
}

/** Reloads the Recycle Bin list (the database adds an item when something is deleted). */
async function loadTrash(){
  if(!isAdmin() || !sb) return;
  const { data, error } = await sb.from('trash').select('*').order('deleted_at', { ascending:true });
  if(error || !data) return;
  const next = data.map(r => ({ id:Number(r.id), kind:r.kind, refId:r.ref_id, data:r.data || {}, by:r.deleted_by,
                                date:new Date(r.deleted_at).getTime() }));
  const changed = JSON.stringify(next.map(t => t.id)) !== JSON.stringify(TRASH.map(t => t.id));
  TRASH = next;
  if(changed && window.tab === 'set' && SETTINGS_PAGE === 'bin') render();
}

/** Puts a deleted item back. */
async function restoreFromTrash(id){
  if(!isAdmin()) return;
  const t = TRASH.find(x => x.id === id);
  if(!t || !BIN_KIND[t.kind]) return;
  await flushSync();
  const { error } = await sb.from(t.kind).insert(t.data);          // the database allows this only for items in the bin
  if(error){ notice('Could not restore: ' + error.message); return; }
  await sb.from('trash').delete().eq('id', id);
  AUDIT.push({ id:newId('A'), action:'RESTORE', journalNo:t.kind === 'journals' ? (t.data.journal_no || '-') : '-',
               by:CURR.regNo, byName:CURR.name, date:Date.now(), details:binLabel(t) });
  saveAll();
  await flushSync();
  await loadAll(false);
  render();
  notice('Item restored.', 'ok');
}

/** Deletes an item from the bin for good. */
async function purgeTrash(id){
  if(!isAdmin()) return;
  const { error } = await sb.from('trash').delete().eq('id', id);
  if(error){ notice('Could not delete: ' + error.message); return; }
  TRASH = TRASH.filter(x => x.id !== id);
  render();
}


/* ========================================================================
   22L. CONTRIBUTIONS (monthly money given by members, with charts and percentages)
   ----------------------------------------------------------------------
   WHAT: Records what each member contributes every month and shows it as numbers, a bar chart,
         a donut chart and percentages.
   HOW : CONTRIBUTIONS has one row per payment: {regNo, month 'YYYY-MM', amount, paidOn, note}.
         The Admin sets a monthly PLEDGE for each member (SET.pledges) and the first month of the
         scheme (SET.contribStart). The Accountant records the payments.
         Percentages:  share = member total / everybody's total,
                       compliance = member paid / member pledged (months due so far),
                       collection rate = money collected (not above the pledges) / money expected.
         A payment can also be posted to the books: Debit Cash or Bank, Credit CONTRIBUION.
   SEE : Menu > Contributions: summary tiles, a bar chart per month, a donut with each member's
         share, progress bars per member, the pledge settings (Admin) and the form (Accountant).
   ======================================================================== */

let CONTRIBUTIONS = [];            // payments (table contributions)
let CONTRIB_VIEW = 'last12';       // what the page shows: 'last12' or a year such as '2026'

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const MONTH_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const CHART_COLORS = ['#2ca01c','#0077c5','#7c3aed','#ea7a00','#e11d48','#0d9488','#a16207','#4f46e5','#be185d','#15803d'];

const thisMonth = () => ymd(new Date()).slice(0, 7);                                  // 'YYYY-MM' (local time)
const companyContribs = () => CONTRIBUTIONS.filter(c => companyOf(c) === ACTIVE_COMPANY);

/** Ahadi zote: { kampuni: { PMN-002: 20000 } }. Umbo la zamani ({ PMN-002: 20000 }) ni la kampuni kuu. */
function pledgeBook(){
  const p = SET.pledges || {};
  return Object.keys(p).some(k => /^PMN-/.test(k)) ? { main:p } : p;
}
const pledgeOf = reg => Number((pledgeBook()[ACTIVE_COMPANY] || {})[reg]) || 0;           // ahadi ya kila mwezi ya mwanachama
/** Mwezi wa kwanza wa mpango wa kampuni inayotazamwa ('' kama haujawekwa). */
const contribStartOf = () => (SET.contribStarts || {})[ACTIVE_COMPANY] || (ACTIVE_COMPANY === 'main' ? SET.contribStart : '') || '';

const pct = (a, b) => b > 0 ? Math.round(a / b * 1000) / 10 : 0;                      // percentage with one decimal
const colorOf = reg => CHART_COLORS[Math.max(0, USERS.findIndex(u => u.regNo === reg)) % CHART_COLORS.length];

/** 12000000 -> "12M", 2500 -> "2.5k" (short numbers for the chart). */
function shortMoney(n){
  const f = (v, s) => (Math.round(v * 10) / 10) + s;
  return n >= 1e6 ? f(n / 1e6, 'M') : n >= 1e3 ? f(n / 1e3, 'k') : String(Math.round(n));
}

/** A round top value for a chart axis: 4300 -> 5000. */
function niceMax(v){
  const p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

/** Every month from "2026-08" to "2026-10", as a list. */
function monthsBetween(a, b){
  const out = [];
  let [y, m] = a.split('-').map(Number);
  const [y2, m2] = b.split('-').map(Number);
  while((y < y2 || (y === y2 && m <= m2)) && out.length < 240){
    out.push(y + '-' + pad2(m));
    m++; if(m > 12){ m = 1; y++; }
  }
  return out;
}

/** The months shown on the page: the last 12, or all 12 months of a chosen year. */
function viewMonths(){
  if(CONTRIB_VIEW === 'last12'){
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 11);
    const window12 = monthsBetween(ymd(d).slice(0, 7), thisMonth());
    const all = companyContribs();
    const start = contribStartOf() || all.map(c => c.month).sort()[0] || thisMonth();
    const used = window12.filter(m => m >= start);              // months before the scheme started are left out ...
    return used.length >= 6 ? used : window12.slice(-6);        // ... but always show at least 6 months
  }
  return monthsBetween(CONTRIB_VIEW + '-01', CONTRIB_VIEW + '-12');
}

/**
 * All the numbers of the page for a list of months.
 *
 * HOW IT WORKS: A month is "due" when it is between the start month and this month.
 * expected = pledge x due months. Payments are counted in the month they were made FOR.
 */
function contribStats(months){
  const all = companyContribs();
  const start = contribStartOf() || all.map(c => c.month).sort()[0] || thisMonth();
  const now = thisMonth();
  const due = m => m >= start && m <= now;
  const list = all.filter(c => months.includes(c.month));
  const collected = {}, expectedBy = {};
  months.forEach(m => { collected[m] = 0; expectedBy[m] = 0; });
  list.forEach(c => { collected[c.month] += c.amount; });

  const members = USERS.map(u => {
    const mine = list.filter(c => c.regNo === u.regNo);
    const pledge = pledgeOf(u.regNo);
    const dueMonths = months.filter(due).length;
    months.filter(due).forEach(m => { expectedBy[m] += pledge; });
    const paid = mine.reduce((s, c) => s + c.amount, 0), expected = pledge * dueMonths;
    return { u, paid, pledge, expected, dueMonths, monthsPaid:new Set(mine.map(c => c.month)).size,
             compliance: expected ? pct(paid, expected) : null };
  });
  const known = USERS.map(u => u.regNo);
  const others = list.filter(c => !known.includes(c.regNo)).reduce((s, c) => s + c.amount, 0);   // removed members
  const total = list.reduce((s, c) => s + c.amount, 0);
  const expectedTotal = members.reduce((s, x) => s + x.expected, 0);
  const counted = members.reduce((s, x) => s + Math.min(x.paid, x.expected), 0);
  return { months, members, total, others, collected, expectedBy, expectedTotal, rate:pct(counted, expectedTotal), start };
}

/** The bar chart: for each month the money collected (green) and the money expected (dashed outline). */
function monthChartHtml(st){
  const W = 360, H = 210, L = 40, R = 8, T = 16, B = 34, pw = W - L - R, ph = H - T - B;     // sized for a phone screen
  const top = niceMax(Math.max(1, ...st.months.map(m => Math.max(st.collected[m], st.expectedBy[m]))));
  const y = v => T + ph - (v / top) * ph;
  const slot = pw / st.months.length, bw = Math.min(26, slot * 0.62);

  const grid = [0, 0.2, 0.4, 0.6, 0.8, 1].map(f =>
    `<line x1="${L}" x2="${W - R}" y1="${y(top * f)}" y2="${y(top * f)}" class="gl"/>` +
    `<text x="${L - 6}" y="${y(top * f) + 3}" class="ax" text-anchor="end">${shortMoney(top * f)}</text>`).join('');

  const bars = st.months.map((m, i) => {
    const cx = L + slot * i + slot / 2, c = st.collected[m], e = st.expectedBy[m];
    const p = e > 0 ? pct(c, e) : null;
    const label = p !== null ? (st.months.length > 8 ? Math.round(p) : p) + '%' : (c > 0 ? shortMoney(c) : '');   // whole numbers when there are many bars
    const [yy, mm] = m.split('-');
    return `<g class="mbar" data-month="${m}">
      <title>${MONTH_SHORT[+mm - 1]} ${yy}: TZS ${fmt(c)}${e ? ' of TZS ' + fmt(e) + ' (' + p + '%)' : ''}</title>
      ${e ? `<rect x="${cx - bw / 2}" y="${y(e)}" width="${bw}" height="${T + ph - y(e)}" class="exp"/>` : ''}
      <rect x="${cx - bw / 2}" y="${y(c)}" width="${bw}" height="${Math.max(0, T + ph - y(c))}" class="col"/>
      ${label ? `<text x="${cx}" y="${Math.min(y(c), e ? y(e) : y(c)) - 4}" class="pc" text-anchor="middle">${label}</text>` : ''}
      <text x="${cx}" y="${H - 18}" class="ax" text-anchor="middle">${MONTH_SHORT[+mm - 1]}</text>
      ${(i === 0 || +mm === 1) ? `<text x="${cx}" y="${H - 6}" class="ax" text-anchor="middle">${yy}</text>` : ''}
    </g>`;
  }).join('');

  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Monthly contributions">${grid}${bars}</svg>
    <div class="legend"><span><i class="sw col"></i>Collected</span><span><i class="sw exp"></i>Expected (pledges)</span></div>`;
}

/** The donut chart and list: each member's share of everything contributed. */
function shareHtml(st){
  if(!st.total) return '<div class="empty">No contributions in this period.</div>';
  const parts = st.members.filter(x => x.paid > 0).map(x => ({ name:x.u.name, v:x.paid, color:colorOf(x.u.regNo) }));
  if(st.others > 0) parts.push({ name:'Former members', v:st.others, color:'#9ca3af' });
  parts.sort((a, b) => b.v - a.v);

  const R = 40, C = 2 * Math.PI * R;
  let used = 0;
  const arcs = parts.map(p => {                         // one coloured arc per member
    const len = p.v / st.total * C;
    const arc = `<circle class="arc" cx="60" cy="60" r="${R}" fill="none" stroke="${p.color}" stroke-width="22"
      stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-used}" transform="rotate(-90 60 60)"><title>${esc(p.name)}: ${pct(p.v, st.total)}%</title></circle>`;
    used += len;
    return arc;
  }).join('');

  return `<div class="donut-wrap">
    <svg viewBox="0 0 120 120" class="donut" role="img" aria-label="Share of each member">${arcs}
      <text x="60" y="58" text-anchor="middle" class="dn">TZS</text><text x="60" y="71" text-anchor="middle" class="dn">${shortMoney(st.total)}</text></svg>
    <div class="donut-legend">${parts.map(p => `
      <div class="lg"><i style="background:${p.color}"></i><span class="no-tr">${esc(p.name)}</span><b>${pct(p.v, st.total)}%</b><small>TZS ${fmt(p.v)}</small></div>`).join('')}</div>
  </div>`;
}

/** Progress bar per member: how much of the pledge was paid. */
function complianceHtml(st){
  const rows = st.members.filter(x => x.pledge > 0 || x.paid > 0);
  if(!rows.length) return '<div class="empty">No pledges yet. The Admin sets each member\'s monthly pledge.</div>';
  return rows.map(x => {
    const c = x.compliance, width = c === null ? 0 : Math.min(100, c);
    const level = c === null ? '' : c >= 100 ? 'ok' : c >= 50 ? 'mid' : 'low';
    return `<div class="cp">
      <div class="cp-top"><b class="no-tr">${esc(x.u.name)}</b><span>${c === null ? 'No pledge' : c + '%'}</span></div>
      <div class="bar"><i class="${level}" style="width:${width}%"></i></div>
      <small class="muted no-tr">TZS ${fmt(x.paid)} / TZS ${fmt(x.expected)} • ${x.monthsPaid}/${x.dueMonths}</small>
    </div>`;
  }).join('');
}

/** The Contributions page. */
function viewContributions(){
  const st = contribStats(viewMonths());
  const years = [...new Set(companyContribs().map(c => c.month.slice(0, 4)).concat(thisMonth().slice(0, 4)))].sort().reverse();
  const tile = (label, value) => `<div class="kpi-card"><small>${label}</small><b class="no-tr">${value}</b></div>`;
  return `
<div class="card">
  <h3 style="margin:0 0 8px;">Contributions</h3>
  <select onchange="CONTRIB_VIEW=this.value;render()" aria-label="Period">
    <option value="last12" ${CONTRIB_VIEW === 'last12' ? 'selected' : ''}>Last 12 months</option>
    ${years.map(y => `<option value="${y}" ${CONTRIB_VIEW === y ? 'selected' : ''}>${y}</option>`).join('')}
  </select>
  <div class="kpi" style="margin:12px 0 0;">
    ${tile('Total contributed', 'TZS ' + fmt(st.total))}
    ${tile('Expected so far', st.expectedTotal ? 'TZS ' + fmt(st.expectedTotal) : 'Set pledges')}
    ${tile('Collection rate', st.expectedTotal ? st.rate + '%' : 'Set pledges')}
    ${tile('Members paying', st.members.filter(x => x.paid > 0).length + ' / ' + st.members.filter(x => x.pledge > 0 || x.paid > 0).length)}
  </div>
  <p class="muted" style="font-size:12px;margin:12px 0 0;line-height:1.5;">${pledgeHelpText(st)}</p>
</div>

${thisMonthCardHtml()}

<div class="card"><h4 style="margin:0 0 8px;">Monthly collection</h4>${monthChartHtml(st)}</div>
<div class="card"><h4 style="margin:0 0 8px;">Share of each member</h4>${shareHtml(st)}</div>
<div class="card"><h4 style="margin:0 0 6px;">Pledge compliance</h4>${complianceHtml(st)}</div>

${isAdmin() ? pledgeCardHtml() : ''}
${canRecordFinance() ? contributionFormHtml() : ''}
<div class="card"><h4 style="margin:0 0 6px;">Recent contributions</h4>${recentContribHtml()}</div>`;
}

/** Admin: the monthly pledge of every member and the first month of the scheme. */
function pledgeCardHtml(){
  return `
<div class="card">
  <h4 style="margin:0 0 4px;">Monthly Pledges</h4>
  <p class="muted" style="font-size:12px;margin:0;">What each member agreed to give every month. Leave 0 for no pledge. For: <b class="no-tr">${esc(coName())}</b></p>
  <label style="font-size:11px;display:block;margin-top:10px;">First month of the scheme</label>
  <input id="plStart" type="month" value="${esc(contribStartOf() || thisMonth())}">
  <label style="font-size:11px;display:block;margin-top:10px;">Same amount for everyone (TZS)</label>
  <div style="display:flex;gap:8px;">
    <input id="plAll" type="number" min="0" step="1" placeholder="e.g. 20000" style="margin:0;">
    <button class="small-btn" onclick="applySamePledge()">Apply to all</button>
  </div>
  ${USERS.map(u => `
  <div class="row" style="padding:8px 0;">
    <span class="no-tr" style="font-size:13px;">${esc(u.name)}</span>
    <input id="pl_${u.regNo}" type="number" min="0" step="1" value="${pledgeOf(u.regNo)}" style="width:130px;margin:0;text-align:right;">
  </div>`).join('')}
  <button class="btn btn-green" onclick="savePledges()">Save Pledges</button>
</div>`;
}

/** Saves the pledges and the first month (Admin only). */
function savePledges(){
  if(!isAdmin()) return;
  const start = document.getElementById('plStart').value;
  if(!MONTH_RE.test(start)){ notice('Choose the first month of the scheme.'); return; }
  const pledges = {};
  for(const u of USERS){
    const v = Number(document.getElementById('pl_' + u.regNo).value || 0);
    if(!(v >= 0) || v > 1e9){ notice('Enter a valid pledge for ' + u.name + '.'); return; }
    if(v > 0) pledges[u.regNo] = Math.round(v);
  }
  SET.pledges = Object.assign({}, pledgeBook(), { [ACTIVE_COMPANY]: pledges });                 // ahadi za kampuni hii tu
  SET.contribStarts = Object.assign({}, SET.contribStarts, { [ACTIVE_COMPANY]: start });
  if(ACTIVE_COMPANY === 'main') delete SET.contribStart;                                          // umbo la zamani halihitajiki tena
  AUDIT.push({ id:newId('A'), action:'SET PLEDGES', journalNo:'-', by:CURR.regNo, byName:CURR.name, date:Date.now(), details:Object.keys(pledges).length + ' members' });
  saveAll();
  render();
  notice('Pledges saved.', 'ok');
}

/** Accountant: the form to record a payment. */
function contributionFormHtml(){
  return `
<div class="card">
  <h4 style="margin:0 0 4px;">Record a Contribution</h4>
  <p class="muted" style="font-size:12px;margin:0;">Recording in: <b class="no-tr">${esc(coName())}</b></p>
  <select id="cMember" onchange="prefillPledge(this.value)">
    <option value="">Select member</option>
    ${USERS.map(u => `<option value="${u.regNo}">${esc(u.name)}</option>`).join('')}
  </select>
  <div class="form-grid">
    <div><label style="font-size:11px;">For month</label><input id="cMonth" type="month" value="${thisMonth()}"></div>
    <div><label style="font-size:11px;">Amount (TZS)</label><input id="cAmount" type="number" min="0" step="1" placeholder="0"></div>
  </div>
  <label style="font-size:11px;display:block;margin-top:6px;">Paid on <a href="#" style="margin-left:6px;" onclick="resetJournalDate();return false;">Today</a></label>
  <input id="cPaid" type="date" value="${ymd(new Date())}" data-auto="1" onchange="this.dataset.auto='0'">
  <input id="cNote" placeholder="Note (optional)" maxlength="200">
  <label class="check"><input id="cBooks" type="checkbox" checked> Also record in the books: Debit
    <select id="cAccount" style="width:auto;display:inline-block;margin:0 4px;"><option>Cash</option><option>Bank</option></select> / Credit CONTRIBUTION</label>
  <button class="btn btn-green" onclick="saveContribution()">Save Contribution</button>
</div>`;
}

/** Fills the amount with the member's pledge. */
function prefillPledge(reg){
  const box = document.getElementById('cAmount');
  if(box && !box.value && pledgeOf(reg)) box.value = pledgeOf(reg);
}

/** Creates the journal entry for a contribution: Debit Cash or Bank, Credit Owner Capital. */
async function postContributionJournal(c, account){
  const { data: journalNo, error } = await sb.rpc('next_journal_no');
  if(error || !journalNo) throw new Error(error ? error.message : 'no journal number');
  const entries = [{ account, debit:c.amount, credit:0 }, { account:'CONTRIBUTION', debit:0, credit:c.amount }];
  JOURNALS.push({
    id:newId('J'), journalNo, date:c.paidOn, reference:'CONTRIBUTION',
    description:('CONTRIBUTION - ' + nameOf(c.regNo) + ' - ' + c.month).toUpperCase(), entries,
    companyId:ACTIVE_COMPANY, totalDebit:c.amount, totalCredit:c.amount, status:'POSTED',
    recordedBy:CURR.regNo, recordedByName:CURR.name, created:Date.now(), edited:false, editHistory:[]
  });
  AUDIT.push({ id:newId('A'), action:'CREATE JOURNAL', journalNo, by:CURR.regNo, byName:CURR.name, date:Date.now(), details:'CONTRIBUTION ' + c.month });
  return journalNo;
}

/** Saves a payment (Accountant only). */
async function saveContribution(){
  if(!canRecordFinance()){ notice('Only the Accountant can record contributions.'); return; }
  const v = id => document.getElementById(id).value;
  syncJournalDate();
  const reg = v('cMember'), month = v('cMonth'), amount = Math.round(Number(v('cAmount')) * 100) / 100;
  const paidOn = v('cPaid') || ymd(new Date()), note = v('cNote').trim().slice(0, 200);

  if(!USERS.some(u => u.regNo === reg)){ notice('Select the member who paid.'); return; }
  if(!MONTH_RE.test(month)){ notice('Choose the month this payment is for.'); return; }
  if(!(amount > 0)){ notice('Enter the amount paid.'); return; }

  const c = { id:newId('C'), companyId:ACTIVE_COMPANY, regNo:reg, month, amount, paidOn, note, journalNo:'', by:CURR.regNo };
  if(document.getElementById('cBooks').checked){
    try{ c.journalNo = await postContributionJournal(c, v('cAccount') === 'Bank' ? 'Bank' : 'Cash'); }
    catch(e){ notice('Could not record it in the books: ' + (e.message || e)); return; }
  }
  CONTRIBUTIONS.push(c);
  addNotification(reg, 'Contribution Recorded', `Your contribution of TZS ${fmt(amount)} for ${month} was recorded.`, 'success');
  saveAll();
  checkBooksAndNotify();
  render();
  notice('Contribution recorded.', 'ok');
}

/** The latest payments, with Edit / Delete for the people who may use them. */
function recentContribHtml(){
  const list = companyContribs().slice().sort((a, b) => (b.paidOn + b.id).localeCompare(a.paidOn + a.id)).slice(0, 20);
  if(!list.length) return '<div class="empty">No contributions yet.</div>';
  return list.map(c => `
  <div class="row" style="align-items:flex-start;">
    <div style="min-width:0;">
      <b class="no-tr" style="font-size:13px;">${esc(nameOf(c.regNo))}</b><br>
      <small class="muted no-tr">${esc(c.month)} • paid ${c.paidOn ? fmtDay(c.paidOn) : '-'}${c.journalNo ? ' • ' + esc(c.journalNo) : ''}${c.note ? ' • ' + esc(c.note) : ''}</small>
    </div>
    <div style="text-align:right;">
      <b class="no-tr" style="font-size:13px;">TZS ${fmt(c.amount)}</b>
      ${canRecordFinance() || isAdmin() ? `<div class="lib-actions" style="flex-direction:row;justify-content:flex-end;margin-top:6px;">
        ${canRecordFinance() ? `<button class="small-btn" onclick="openEditContribution('${c.id}')">Edit</button>` : ''}
        <button class="small-btn btn-red" onclick="askDeleteContribution('${c.id}')">Delete</button></div>` : ''}
    </div>
  </div>`).join('');
}

/** Pop-up: change a payment (Accountant only). */
function openEditContribution(id){
  const c = CONTRIBUTIONS.find(x => x.id === id);
  if(!canRecordFinance() || !c) return;
  showModal(`
<button class="close" onclick="closeModal()">Close</button>
<h3 style="margin-top:0;">Edit Contribution</h3>
<p class="no-tr" style="font-size:13px;margin:0;">${esc(nameOf(c.regNo))}</p>
<div class="form-grid">
  <div><label style="font-size:11px;">For month</label><input id="ecMonth" type="month" value="${esc(c.month)}"></div>
  <div><label style="font-size:11px;">Amount (TZS)</label><input id="ecAmount" type="number" min="0" step="1" value="${c.amount}"></div>
</div>
<label style="font-size:11px;display:block;margin-top:6px;">Paid on</label>
<input id="ecPaid" type="date" value="${esc(c.paidOn)}">
<input id="ecNote" value="${esc(c.note)}" placeholder="Note (optional)" maxlength="200">
${c.journalNo ? `<p class="muted" style="font-size:12px;">The journal entry ${esc(c.journalNo)} is not changed here. Edit the journal separately if the amount changes.</p>` : ''}
<button class="btn btn-green" onclick="saveContributionEdit('${c.id}')">Save Changes</button>`);
}

function saveContributionEdit(id){
  const c = CONTRIBUTIONS.find(x => x.id === id);
  if(!canRecordFinance() || !c) return;
  const v = k => document.getElementById(k).value;
  const month = v('ecMonth'), amount = Math.round(Number(v('ecAmount')) * 100) / 100;
  if(!MONTH_RE.test(month)){ notice('Choose the month this payment is for.'); return; }
  if(!(amount > 0)){ notice('Enter the amount paid.'); return; }
  Object.assign(c, { month, amount, paidOn:v('ecPaid') || c.paidOn, note:v('ecNote').trim().slice(0, 200) });
  AUDIT.push({ id:newId('A'), action:'EDIT CONTRIBUTION', journalNo:c.journalNo || '-', by:CURR.regNo, byName:CURR.name, date:Date.now(), details:nameOf(c.regNo) + ' ' + month });
  saveAll();
  closeModal();
  render();
  notice('Contribution updated.', 'ok');
}

/** Pop-up: confirm moving a payment to the Recycle Bin. */
function askDeleteContribution(id){
  const c = CONTRIBUTIONS.find(x => x.id === id);
  if(!(canRecordFinance() || isAdmin()) || !c) return;
  showModal(`
<h3 style="margin-top:0;">Delete contribution?</h3>
<p class="no-tr" style="font-size:13px;">${esc(nameOf(c.regNo))} • ${esc(c.month)} • TZS ${fmt(c.amount)}</p>
<p class="muted" style="font-size:12px;">It goes to the Recycle Bin and the Admin can restore it.${c.journalNo ? ' The journal entry ' + esc(c.journalNo) + ' stays in the books until it is deleted separately.' : ''}</p>
<button class="btn btn-red" onclick="doDeleteContribution('${c.id}')">Yes, delete</button>
<button class="btn" onclick="closeModal()">Cancel</button>`);
}

function doDeleteContribution(id){
  const c = CONTRIBUTIONS.find(x => x.id === id);
  if(!(canRecordFinance() || isAdmin()) || !c) return;
  CONTRIBUTIONS = CONTRIBUTIONS.filter(x => x.id !== id);
  AUDIT.push({ id:newId('A'), action:'DELETE CONTRIBUTION', journalNo:c.journalNo || '-', by:CURR.regNo, byName:CURR.name, date:Date.now(), details:nameOf(c.regNo) + ' ' + c.month + ' ' + fmt(c.amount) });
  saveAll();
  closeModal();
  render();
}

/**
 * Report: contributions per member and per month, with shares and compliance.
 * It follows the Period box on the Reports page.
 */
function contributionsReport(){
  const r = REPORT_RANGE, all = companyContribs();
  const first = all.map(c => c.month).sort()[0] || thisMonth();
  const months = monthsBetween((r.from || first + '-01').slice(0, 7), (r.to || thisMonth() + '-01').slice(0, 7));
  const st = contribStats(months);
  const list = all.filter(c => months.includes(c.month));
  const rows = st.members.filter(x => x.paid > 0 || x.pledge > 0);

  REPORT_KIND = 'period';
  try{
    showReportModal('Contributions', `
<div class="table-wrap"><table>
<thead><tr><th>Member</th>${months.map(m => `<th class="text-right">${MONTH_SHORT[+m.slice(5) - 1]} ${m.slice(2, 4)}</th>`).join('')}<th class="text-right">Total</th><th class="text-right">Share</th><th class="text-right">Pledged</th><th class="text-right">Compliance</th></tr></thead>
<tbody>
${rows.map(x => `<tr><td>${esc(x.u.name)}</td>
  ${months.map(m => { const v = list.filter(c => c.regNo === x.u.regNo && c.month === m).reduce((s, c) => s + c.amount, 0); return `<td class="text-right">${v ? fmt(v) : '-'}</td>`; }).join('')}
  <td class="text-right">${fmt(x.paid)}</td><td class="text-right">${pct(x.paid, st.total)}%</td>
  <td class="text-right">${fmt(x.expected)}</td><td class="text-right">${x.compliance === null ? '-' : x.compliance + '%'}</td></tr>`).join('') || '<tr><td colspan="9" class="text-center">No contributions in this period.</td></tr>'}
</tbody>
<tfoot><tr><th>TOTAL</th>${months.map(m => `<th class="text-right">${st.collected[m] ? fmt(st.collected[m]) : '-'}</th>`).join('')}<th class="text-right">${fmt(st.total)}</th><th class="text-right">${st.total ? '100%' : '-'}</th><th class="text-right">${fmt(st.expectedTotal)}</th><th class="text-right">${st.expectedTotal ? st.rate + '%' : '-'}</th></tr></tfoot>
</table></div>`);
  }finally{ REPORT_KIND = 'none'; }
}


/* ========================================================================
   22M. HII NI TAARIFA BINAFSI ZA FEDHA (ZINAONEKANA KWENYE DASHBOARD)
   ----------------------------------------------------------------------
   KAZI : Kila mtu akiingia anaona kiasi anachodaiwa na malipo yake ya michango.
   JINSI: Ahadi ya kila mwezi (pledge) ikizidishwa na miezi iliyofika ndiyo kinachotarajiwa.
          Alicholipa kinafunika miezi ya zamani kwanza; kinachobaki ndicho anachodaiwa.
   ONA  : Dashboard > kadi ya kwanza "My Finances".
   ======================================================================== */

/** Hesabu za mtu aliyeingia: anadaiwa nini, amelipa nini, miezi ipi haijalipwa. */
function myContribution(){
  const reg = CURR.regNo;
  const all = companyContribs();
  const start = contribStartOf() || all.map(c => c.month).sort()[0] || thisMonth();
  const months = monthsBetween(start, thisMonth());          // miezi yote iliyofika hadi leo
  const pledge = pledgeOf(reg);
  const mine = all.filter(c => c.regNo === reg);
  const paidAll = mine.reduce((s, c) => s + c.amount, 0);    // kila alicholipa
  const expected = pledge * months.length;

  // malipo yanafunika mwezi wa zamani zaidi kwanza
  let credit = paidAll;
  const unpaid = [];
  months.forEach(m => {
    const covered = Math.min(pledge, credit);
    credit -= covered;
    if(pledge - covered > 0) unpaid.push({ month:m, owes:pledge - covered });
  });
  const owed = unpaid.reduce((s, x) => s + x.owes, 0);
  const last = mine.slice().sort((a, b) => (b.paidOn + b.id).localeCompare(a.paidOn + a.id))[0] || null;

  return { pledge, expected, paidAll, owed, unpaid, dueMonths:months.length, monthsPaid:months.length - unpaid.length,
           ahead:Math.max(0, paidAll - expected), last,
           compliance: expected ? pct(Math.min(paidAll, expected), expected) : null };
}

/** Kadi ya "My Finances" juu ya dashboard. */
function myMoneyCardHtml(){
  const m = myContribution();
  const monthName = k => MONTH_SHORT[+k.slice(5) - 1] + ' ' + k.slice(0, 4);

  // kisanduku kikubwa: anadaiwa / amelipa kila kitu / ana ahadi bado
  let box;
  if(!m.pledge)
    box = `<div class="alert"><b>No monthly pledge is set for you yet.</b>
           <p style="margin:6px 0 0;font-size:12px;">The Admin sets your monthly pledge in Contributions.</p></div>`;
  else if(m.owed > 0)
    box = `<div class="alert alert-danger"><small>You owe</small>
           <div class="owe-amount no-tr">TZS ${fmt(m.owed)}</div>
           <small>${m.unpaid.length} ${m.unpaid.length === 1 ? 'month' : 'months'} not fully paid</small></div>`;
  else
    box = `<div class="alert alert-success"><b>You are up to date.</b>${m.ahead > 0
           ? `<p style="margin:6px 0 0;font-size:12px;">Paid ahead: <b class="no-tr">TZS ${fmt(m.ahead)}</b></p>` : ''}</div>`;

  return `
<div class="card">
  <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;">
    <h4 style="margin:0;">My Finances</h4>
    <a href="#" style="font-size:12px;color:var(--green);font-weight:700;" onclick="go('contrib');return false;">View contributions</a>
  </div>
  ${box}
  <div class="kpi" style="margin-top:12px;">
    <div class="kpi-card"><small>Paid so far</small><b class="no-tr">TZS ${fmt(m.paidAll)}</b></div>
    <div class="kpi-card"><small>Monthly pledge</small><b class="no-tr">${m.pledge ? 'TZS ' + fmt(m.pledge) : '-'}</b></div>
    <div class="kpi-card"><small>Months paid</small><b class="no-tr">${m.pledge ? m.monthsPaid + ' / ' + m.dueMonths : '-'}</b></div>
    <div class="kpi-card"><small>Compliance</small><b class="no-tr">${m.compliance === null ? '-' : m.compliance + '%'}</b></div>
  </div>
  ${m.unpaid.length ? `
  <h4 style="margin:14px 0 4px;font-size:13px;">Unpaid months</h4>
  ${m.unpaid.slice(0, 6).map(x => `<div class="row" style="padding:7px 0;"><span class="no-tr" style="font-size:13px;">${monthName(x.month)}</span><b class="no-tr" style="font-size:13px;">TZS ${fmt(x.owes)}</b></div>`).join('')}
  ${m.unpaid.length > 6 ? `<small class="muted no-tr">+ ${m.unpaid.length - 6}</small>` : ''}` : ''}
  ${m.last ? `<p class="muted no-tr" style="font-size:12px;margin:12px 0 0;"><span>Last payment</span>: TZS ${fmt(m.last.amount)} • ${esc(m.last.month)}${m.last.paidOn ? ' • ' + fmtDay(m.last.paidOn) : ''}</p>` : ''}
</div>`;
}

/** Maelezo chini ya vitufe vya michango: kwa nini expected au collection rate haionekani. */
function pledgeHelpText(st){
  if(!st.expectedTotal)
    return isAdmin()
      ? 'Expected so far and the collection rate appear after you set the monthly pledges (Monthly Pledges, below).'
      : 'Expected so far and the collection rate appear after the Admin sets the monthly pledges.';
  return 'Collection rate = money collected ÷ money expected so far. It shows as soon as pledges are set; it does not wait for everyone to pay.';
}

/** Kadi ya mwezi huu: kilichokusanywa, asilimia, na nani bado hajalipa. */
function thisMonthCardHtml(){
  const now = thisMonth();
  const st = contribStats([now]);
  if(!st.expectedTotal) return '';
  const rate = pct(Math.min(st.collected[now], st.expectedBy[now]), st.expectedBy[now]);
  const level = rate >= 100 ? 'ok' : rate >= 50 ? 'mid' : 'low';
  const late = st.members.filter(x => x.pledge > 0 && x.paid < x.pledge);
  return `
<div class="card">
  <div class="cp-top"><h4 style="margin:0;">This month</h4><b class="no-tr">${MONTH_SHORT[+now.slice(5) - 1]} ${now.slice(0, 4)} • ${rate}%</b></div>
  <div class="bar"><i class="${level}" style="width:${Math.min(100, rate)}%"></i></div>
  <small class="muted no-tr">TZS ${fmt(st.collected[now])} / TZS ${fmt(st.expectedBy[now])}</small>
  ${late.length ? `<p style="margin:10px 0 0;font-size:12px;"><b>Still to pay this month:</b>
    <span class="no-tr">${late.map(x => esc(x.u.name) + ' (TZS ' + fmt(x.pledge - x.paid) + ')').join(', ')}</span></p>`
    : '<p style="margin:10px 0 0;font-size:12px;"><b>Everyone has paid this month.</b></p>'}
</div>`;
}

/** Admin: huweka kiasi kimoja kwa wote kwenye visanduku vya ahadi (kisha anabonyeza Save Pledges). */
function applySamePledge(){
  const v = document.getElementById('plAll').value;
  if(v === '' || Number(v) < 0){ notice('Enter a valid pledge for everyone.'); return; }
  USERS.forEach(u => { const box = document.getElementById('pl_' + u.regNo); if(box) box.value = v; });
  notice('Amounts filled in. Press Save Pledges.', 'ok');
}


/* ========================================================================
   22B. THEME / SYSTEM COLOR (only Admin changes it, everyone sees it)
   ----------------------------------------------------------------------
   WHAT: The system colour. Only the Admin can change it; everyone sees it.
   HOW : applyTheme() writes new values for the CSS variables --green etc. into a
         <style> tag.
   SEE : The coloured buttons and the login page background change.
   ======================================================================== */

const THEMES = [
  { name:'Green',  main:'#2ca01c', deep:'#14532d', light:'#86d97a' },
  { name:'Blue',   main:'#0077c5', deep:'#0b3b66', light:'#7cc4f5' },
  { name:'Purple', main:'#7c3aed', deep:'#3b1a78', light:'#c4a8fb' },
  { name:'Orange', main:'#ea7a00', deep:'#7a3d00', light:'#ffc27a' },
  { name:'Black',  main:'#374151', deep:'#111827', light:'#9ca3af' }
];

/**
 * Applies the system colour chosen by the Admin.
 *
 * HOW IT WORKS: Writes new CSS variable values (--green...) into a <style id="themeStyle">
 * element.
 */
function applyTheme(){
  const t = THEMES.find(x => x.name === SET.theme) || THEMES[0];
  let el = document.getElementById('themeStyle');
  if(!el){
    el = document.createElement('style');
    el.id = 'themeStyle';
    document.head.appendChild(el);
  }
  el.textContent =
    ':root{--green:' + t.main + ';--green-deep:' + t.deep + ';--green-light:' + t.light + '}' +
    ':root:not([data-mode=dark]){--dark:' + t.deep + '}';
}

/**
 * Admin picks a colour; saves it and redraws.
 */
function setTheme(name){
  if(!isAdmin()){
    notice('Only the Admin can change the system color.');
    return;
  }
  SET.theme = name;
  saveAll();
  applyTheme();
  render();
}


/* ========================================================================
   22C. LANGUAGE: English (default) and Kiswahili
   All text is written in English in the code.
   The SW dictionary below translates it when it is displayed.
   ----------------------------------------------------------------------
   WHAT: Languages: English (default) and Kiswahili.
   HOW : All text in the code is English. translateDOM() walks over every text on screen
         and replaces it using the SW dictionary.
   SEE : The language switch in Settings > Appearance.
   ======================================================================== */

let LANG = localStorage.getItem('pl_lang') === 'sw' ? 'sw' : 'en';
const ORIG = new WeakMap();      // original text of every node (to switch back to English)

const SW = {
  "My Finances": "Fedha Zangu",
  "View contributions": "Tazama michango",
  "You owe": "Unadaiwa",
  "You are up to date.": "Umelipa kila kitu.",
  "Paid ahead:": "Umelipa mapema:",
  "Paid so far": "Ulicholipa hadi sasa",
  "Monthly pledge": "Ahadi ya kila mwezi",
  "Months paid": "Miezi iliyolipwa",
  "Unpaid months": "Miezi isiyolipwa",
  "Last payment": "Malipo ya mwisho",
  "month": "mwezi",
  "months": "miezi",
  "not fully paid": "haijalipwa kikamilifu",
  "No monthly pledge is set for you yet.": "Bado huna ahadi ya kila mwezi.",
  "The Admin sets your monthly pledge in Contributions.": "Admin huweka ahadi yako ya kila mwezi kwenye Michango.",
  "Set pledges": "Weka ahadi",
  "This month": "Mwezi huu",
  "Still to pay this month:": "Bado hawajalipa mwezi huu:",
  "Everyone has paid this month.": "Kila mtu amelipa mwezi huu.",
  "Same amount for everyone (TZS)": "Kiasi sawa kwa wote (TZS)",
  "Apply to all": "Weka kwa wote",
  "Amounts filled in. Press Save Pledges.": "Kiasi kimewekwa. Bonyeza Save Pledges.",
  "Enter a valid pledge for everyone.": "Andika ahadi sahihi ya wote.",
  "Expected so far and the collection rate appear after you set the monthly pledges (Monthly Pledges, below).": "Kinachotarajiwa na kiwango cha ukusanyaji vitaonekana baada ya kuweka ahadi za kila mwezi (Monthly Pledges, chini).",
  "Expected so far and the collection rate appear after the Admin sets the monthly pledges.": "Kinachotarajiwa na kiwango cha ukusanyaji vitaonekana baada ya Admin kuweka ahadi za kila mwezi.",
  "Collection rate = money collected ÷ money expected so far. It shows as soon as pledges are set; it does not wait for everyone to pay.": "Kiwango cha ukusanyaji = pesa zilizokusanywa ÷ pesa zinazotarajiwa hadi sasa. Kinaonekana mara tu ahadi zikiwekwa; hakisubiri kila mtu alipe.",
  "Contributions": "Michango",
  "Contribution": "Mchango",
  "Total contributed": "Jumla ya michango",
  "Expected so far": "Inayotarajiwa hadi sasa",
  "Collection rate": "Kiwango cha ukusanyaji",
  "Members paying": "Wanachama wanaolipa",
  "Monthly collection": "Makusanyo ya kila mwezi",
  "Share of each member": "Sehemu ya kila mwanachama",
  "Pledge compliance": "Utekelezaji wa ahadi",
  "Collected": "Kilichokusanywa",
  "Expected (pledges)": "Kinachotarajiwa (ahadi)",
  "Last 12 months": "Miezi 12 iliyopita",
  "Monthly Pledges": "Ahadi za Kila Mwezi",
  "What each member agreed to give every month. Leave 0 for no pledge.": "Kiasi ambacho kila mwanachama alikubali kutoa kila mwezi. Weka 0 kama hana ahadi.",
  "First month of the scheme": "Mwezi wa kwanza wa mpango",
  "Save Pledges": "Hifadhi Ahadi",
  "Pledges saved.": "Ahadi zimehifadhiwa.",
  "Record a Contribution": "Rekodi Mchango",
  "Select member": "Chagua mwanachama",
  "For month": "Kwa mwezi",
  "Amount (TZS)": "Kiasi (TZS)",
  "Paid on": "Ilipwa tarehe",
  "Note (optional)": "Maelezo (si lazima)",
  "Save Contribution": "Hifadhi Mchango",
  "Recent contributions": "Michango ya hivi karibuni",
  "No contributions yet.": "Bado hakuna michango.",
  "No contributions in this period.": "Hakuna michango kwenye kipindi hiki.",
  "Contribution recorded.": "Mchango umerekodiwa.",
  "Contribution updated.": "Mchango umesasishwa.",
  "Edit Contribution": "Hariri Mchango",
  "Delete contribution?": "Futa mchango?",
  "Contribution Recorded": "Mchango Umerekodiwa",
  "No pledge": "Hana ahadi",
  "No pledges yet. The Admin sets each member's monthly pledge.": "Bado hakuna ahadi. Admin huweka ahadi ya kila mwezi ya kila mwanachama.",
  "Former members": "Wanachama wa zamani",
  "Share": "Sehemu",
  "Pledged": "Aliyeahidi",
  "Compliance": "Utekelezaji",
  "Monthly contributions, shares and collection rate": "Michango ya kila mwezi, sehemu na kiwango cha ukusanyaji",
  "Select the member who paid.": "Chagua mwanachama aliyelipa.",
  "Choose the month this payment is for.": "Chagua mwezi ambao malipo haya ni kwa ajili yake.",
  "Enter the amount paid.": "Andika kiasi kilicholipwa.",
  "Only the Accountant can record contributions.": "Mhasibu pekee ndiye anayeweza kurekodi michango.",
  "Delete file?": "Futa faili?",
  "Yes, delete": "Ndiyo, futa",
  "File deleted.": "Faili imefutwa.",
  "The file is deleted for everybody it was sent to, and it is removed from tasks and role documents. This cannot be undone.": "Faili inafutwa kwa wote waliotumiwa, na inaondolewa kwenye kazi na nyaraka za vyeo. Haiwezi kurudishwa.",
  "Copy": "Nakili",
  "Forward": "Tuma Mbele",
  "Forward to": "Tuma mbele kwa",
  "Copied.": "Imenakiliwa.",
  "Could not copy.": "Imeshindikana kunakili.",
  "Message forwarded.": "Ujumbe umetumwa mbele.",
  "You were mentioned": "Umetajwa",
  "ADMINISTRATION SYSTEM": "MFUMO WA UTAWALA",
  "Dashboard": "Dashibodi",
  "Library": "Maktaba",
  "Messages": "Ujumbe",
  "Security & Privacy": "Usalama na Faragha",
  "Security &amp; Privacy": "Usalama na Faragha",
  "Upload Files": "Pakia Mafaili",
  "All": "Yote",
  "My files": "Mafaili Yangu",
  "Received": "Yaliyopokelewa",
  "Sent by me": "Niliyotuma",
  "No files here yet.": "Bado hakuna mafaili hapa.",
  "Task document": "Nyaraka ya kazi",
  "Role document": "Nyaraka ya cheo",
  "Chat attachment": "Kiambatisho cha mazungumzo",
  "Library upload": "Imepakiwa maktabani",
  "Download": "Pakua",
  "Send": "Tuma",
  "Preview": "Hakiki",
  "Send File": "Tuma Faili",
  "Everyone": "Wote",
  "Add a note (optional)": "Ongeza maelezo (si lazima)",
  "File sent.": "Faili imetumwa.",
  "This file was already sent to that person.": "Faili hii ilishatumwa kwa mtu huyo.",
  "File Received": "Faili Imepokelewa",
  "Files uploaded.": "Mafaili yamepakiwa.",
  "Attach": "Ambatisha",
  "Type a message": "Andika ujumbe",
  "Online": "Mtandaoni",
  "Last seen hidden": "Muda wa kuonekana umefichwa",
  "Not seen yet": "Hajaonekana bado",
  "Today": "Leo",
  "Yesterday": "Jana",
  "No messages yet.": "Bado hakuna ujumbe.",
  "‹ Messages": "‹ Ujumbe",
  "Your account": "Akaunti yako",
  "Last sign-in": "Kuingia mwisho",
  "Show when I was last online": "Onyesha nilipoonekana mwisho",
  "Sessions": "Vikao",
  "Sign out on all devices": "Toka kwenye vifaa vyote",
  "Who can see what": "Nani anaona nini",
  "Lost a phone or used someone else's device? End every session of your account.": "Umepoteza simu au ulitumia kifaa cha mtu mwingine? Maliza vikao vyote vya akaunti yako.",
  "Private messages: only you and the other person. Nobody else, not even the Admin.": "Ujumbe binafsi: wewe na mtu huyo tu. Hakuna mwingine, hata Admin.",
  "Everyone channel: all members.": "Chaneli ya Wote: wanachama wote.",
  "Your files: only you, and the people you send them to. The Admin also sees task and role documents.": "Mafaili yako: wewe tu na unaowatumia. Admin pia anaona nyaraka za kazi na vyeo.",
  "Journals and accounts: every member can read; only the Accountant records.": "Journal na akaunti: kila mwanachama anaweza kusoma; Mhasibu pekee ndiye anarekodi.",
  "Name, phone and e-mail: all members. Birthday, address and emergency contact: you and the Admin.": "Jina, simu na barua pepe: wanachama wote. Tarehe ya kuzaliwa, anwani na mtu wa dharura: wewe na Admin.",
  "Passwords: nobody can read them, not even the Admin. The Admin can only set a temporary one.": "Password: hakuna anayeweza kuzisoma, hata Admin. Admin anaweza kuweka ya muda tu.",
  "Everything the Admin deletes goes to the Recycle Bin and every action is recorded.": "Kila kitu anachofuta Admin kinaenda Pipa la Taka na kila hatua inarekodiwa.",
  "Recycle Bin": "Pipa la Taka",
  "Restore": "Rejesha",
  "Delete forever": "Futa Kabisa",
  "Edit Member": "Hariri Mwanachama",
  "Save Changes": "Hifadhi Mabadiliko",
  "Reset Password": "Weka Upya Password",
  "Remove Member": "Ondoa Mwanachama",
  "Remove": "Ondoa",
  "Temporary password (at least 8 characters)": "Password ya muda (angalau herufi 8)",
  "Member updated.": "Mwanachama amesasishwa.",
  "Item restored.": "Kimerejeshwa.",
  "Recycle bin is empty.": "Pipa la Taka ni tupu.",
  "Move to the Recycle Bin": "Peleka kwenye Pipa la Taka",
  "Yes, move it": "Ndiyo, kiondoe",
  "You can restore it later from Settings > Recycle Bin.": "Unaweza kukirejesha baadaye kutoka Mipangilio > Pipa la Taka.",
  "Nobody can see anyone's password. You can set a temporary one; the member must choose a new password at the next sign-in.": "Hakuna anayeweza kuona password ya mtu. Unaweza kuweka ya muda; mwanachama lazima achague mpya atakapoingia tena.",
  "A removed member loses access at once. You can restore them from the Recycle Bin.": "Mwanachama aliyeondolewa anapoteza ufikiaji mara moja. Unaweza kumrejesha kutoka Pipa la Taka.",
  "Photo Approval Needed": "Picha Inasubiri Idhini",
  "Password reset. Give the member the temporary password; they must choose a new one when they sign in.": "Password imewekwa upya. Mpe mwanachama password ya muda; lazima achague mpya anapoingia.",
  "Journal entry": "Rekodi ya journal",
  "Member": "Mwanachama",
  "Items": "Vitu",
  "Messages": "Ujumbe",
  "Send": "Tuma",
  "Back": "Rudi",
  "Type a message": "Andika ujumbe",
  "No messages yet. Say hello.": "Bado hakuna ujumbe. Salimia.",
  "No other members yet.": "Bado hakuna wanachama wengine.",
  "Org Chart": "Muundo",
  "Department Heads": "Wakuu wa Idara",
  "Assistants": "Wasaidizi",
  "ASSISTANT CFO": "MSAIDIZI WA CFO",
  "ASSISTANT CTO": "MSAIDIZI WA CTO",
  "ASSISTANT COO": "MSAIDIZI WA COO",
  "ASSISTANT MARKETING & BRANDING": "MSAIDIZI - MASOKO NA CHAPA",
  "ASSISTANT RESEARCH & INNOVATION": "MSAIDIZI - UTAFITI NA UVUMBUZI",
  "Total Liabilities & Equity": "Jumla ya Madeni na Mtaji",
  "Financial Position": "Hali ya Fedha",
  "Performance": "Utendaji",
  "Capital": "Mtaji",
  "Your books do not balance": "Hesabu zako hazilingani",
  "What to do:": "Cha kufanya:",
  "Add Account": "Ongeza Akaunti",
  "Save Account": "Hifadhi Akaunti",
  "Remove Account": "Ondoa Akaunti",
  "Account Type": "Aina ya Akaunti",
  "Debtor - a person or company that owes us": "Mdaiwa - mtu au kampuni inayotudaiwa",
  "Creditor - a person or company we owe": "Mdai - mtu au kampuni tunayodaiwa",
  "Other Asset": "Mali Nyingine",
  "Other Liability": "Deni Lingine",
  "Debtors": "Wadeni",
  "Creditors": "Wadai",
  "Hide": "Ficha",
  "View": "Angalia",
  "Open a category to see its accounts. Tap an account to see its transactions.": "Fungua kundi kuona akaunti zake. Bonyeza akaunti kuona miamala yake.",
  "No accounts yet.": "Bado hakuna akaunti.",
  "Phone or note (optional)": "Simu au maelezo (si lazima)",
  "ACCOUNT NAME - e.g. JOHN MWITA": "JINA LA AKAUNTI - MFANO: JOHN MWITA",
  "Balances by Account": "Salio kwa Kila Akaunti",
  "Transactions": "Miamala",
  "Total Receivables": "Jumla ya Wadeni",
  "Total Payables": "Jumla ya Wadai",
  "Total": "Jumla",
  "Balance": "Salio",
  "Prepaid": "Malipo ya Awali",
  "Investments": "Uwekezaji",
  "Enter the account name.": "Andika jina la akaunti.",
  "An account with this name already exists.": "Akaunti yenye jina hili tayari ipo.",
  "Account created successfully.": "Akaunti imeundwa.",
  "Only the Accountant can add accounts.": "Mhasibu pekee ndiye anayeweza kuongeza akaunti.",
  "Dark mode": "Hali ya Giza",
  "Language": "Lugha",
  "Security": "Usalama",
  "System": "Mfumo",
  "Log out": "Toka",
  "New Task": "Kazi Mpya",
  "All Tasks": "Kazi Zote",
  "Pending Tasks": "Kazi Zinazosubiri",
  "Personal": "Binafsi",
  "Contact": "Mawasiliano",
  "Emergency Contact": "Mtu wa Dharura",
  "About": "Kuhusu",
  "Account": "Akaunti",
  "Name": "Jina",
  "Phone Number": "Namba ya Simu",
  "Company Name": "Jina la Kampuni",
  "Current Password": "Password ya Sasa",
  "New Password": "Password Mpya",
  "At least 8 characters": "Angalau herufi 8",
  "Select": "Chagua",
  "‹ Settings": "‹ Mipangilio",
  "Name, contact details, photo": "Jina, mawasiliano na picha",
  "Dark mode, language": "Hali ya giza na lugha",
  "Dark mode, language, system color": "Hali ya giza, lugha na rangi ya mfumo",
  "Change password": "Badilisha password",
  "Company name": "Jina la kampuni",
  "Real photo, official clothes. Needs Admin approval.": "Picha halisi, mavazi rasmi. Inahitaji idhini ya Admin.",
  "Approve only real photos wearing official clothes.": "Idhinisha picha halisi zenye mavazi rasmi tu.",
  "Profile completeness:": "Ukamilifu wa wasifu:",
  "Organization": "Muundo wa Shirika",
  "Organization Structure": "Muundo wa Shirika",
  "Download Organization Structure (PDF)": "Pakua Muundo wa Shirika (PDF)",
  "Download Profile (PDF)": "Pakua Wasifu (PDF)",
  "Save Profile": "Hifadhi Wasifu",
  "Upload Photo": "Pakia Picha",
  "Upload Document": "Pakia Nyaraka",
  "Upload": "Pakia",
  "Remove": "Ondoa",
  "Mark as Completed": "Weka Imekamilika",
  "Reopen Task": "Fungua Kazi Tena",
  "Submitted": "Imewasilishwa",
  "Approve": "Idhinisha",
  "Reject": "Kataa",
  "Profile Photo Approvals": "Idhini za Picha za Wasifu",
  "Team Document Submissions": "Nyaraka Zilizowasilishwa na Timu",
  "Key Responsibilities": "Majukumu Makuu",
  "Documents / Reports to Prepare": "Nyaraka / Ripoti za Kuandaa",
  "First Name *": "Jina la Kwanza *",
  "Middle Name *": "Jina la Kati *",
  "Last Name *": "Jina la Mwisho *",
  "Phone Number *": "Namba ya Simu *",
  "Email *": "Barua Pepe *",
  "Gender": "Jinsia",
  "Male": "Mwanaume",
  "Female": "Mwanamke",
  "Date of Birth": "Tarehe ya Kuzaliwa",
  "Address / City": "Anwani / Mji",
  "Emergency Contact Name": "Jina la Mtu wa Dharura",
  "Emergency Contact Phone": "Simu ya Mtu wa Dharura",
  "Short Bio": "Maelezo Mafupi",
  "Position": "Cheo",
  "Position:": "Cheo:",
  "No photo yet": "Bado hakuna picha",
  "Waiting for Admin approval": "Inasubiri idhini ya Admin",
  "Approved": "Imeidhinishwa",
  "Rejected - upload a new photo": "Imekataliwa - pakia picha mpya",
  "Save Profile.": "Hifadhi Wasifu.",
  "VACANT": "WAZI",
  "Not submitted yet": "Bado haijawasilishwa",
  "No documents submitted yet.": "Bado hakuna nyaraka zilizowasilishwa.",
  "No document uploaded yet.": "Bado hakuna nyaraka iliyopakiwa.",
  "Task Management": "Usimamizi wa Kazi",
  "Document Uploaded": "Nyaraka Imepakiwa",
  "Document Submitted": "Nyaraka Imewasilishwa",
  "Photo Approval Needed": "Picha Inasubiri Idhini",
  "Photo Approved": "Picha Imeidhinishwa",
  "Photo Rejected": "Picha Imekataliwa",
  "Upload your document to be able to complete a task.": "Pakia nyaraka yako ili uweze kukamilisha kazi.",
  "Profile saved.": "Wasifu umehifadhiwa.",
  "Document uploaded.": "Nyaraka imepakiwa.",
  "Task marked as completed.": "Kazi imewekwa kuwa imekamilika.",
  "Upload at least one document before completing this task.": "Pakia angalau nyaraka moja kabla ya kukamilisha kazi hii.",
  "Enter all three names: First, Middle and Last.": "Andika majina yote matatu: la Kwanza, la Kati na la Mwisho.",
  "Enter a valid email address.": "Andika barua pepe sahihi.",
  "Allow pop-ups to download the PDF.": "Ruhusu pop-up ili kupakua PDF.",
  "+ Add Line": "+ Ongeza Mstari",
  "A = C + L": "A = C + L",
  "ACCOUNTING EQUATION": "MLINGANYO WA HESABU",
  "ASSETS": "MALI",
  "Account": "Akaunti",
  "Accountant": "Mhasibu",
  "Accounting Equation Not Balanced": "Mlinganyo wa Hesabu Haujalingana",
  "Accounting Reports": "Ripoti za Hesabu",
  "Accounting records are balanced.": "Hesabu zimelingana.",
  "Accounts": "Akaunti",
  "Accounts Payable": "Wadai (Payables)",
  "Accounts Payable / Creditors": "Wadai / Creditors",
  "Accounts Receivable": "Wadeni (Receivables)",
  "Accounts Receivable / Debtors": "Wadeni / Debtors",
  "Accrued Expenses": "Matumizi Yaliyokusanywa",
  "Action": "Kitendo",
  "Any change will be recorded in the audit trail and the journal will be marked as": "Mabadiliko yoyote yataandikwa kwenye kumbukumbu ya ukaguzi na journal itawekewa alama ya",
  "Appearance": "Mwonekano",
  "Assets": "Mali",
  "Assets = Capital + Liabilities": "Mali = Mtaji + Madeni",
  "Assets, liabilities and equity": "Mali, madeni na mtaji",
  "Assign Task": "Kabidhi Kazi",
  "Assigned": "Zilizokabidhiwa",
  "Audit Trail": "Kumbukumbu za Ukaguzi",
  "BALANCED": "IMELINGANA",
  "Bank": "Benki",
  "Bank Balance": "Salio la Benki",
  "Bank Transactions": "Miamala ya Benki",
  "Buildings": "Majengo",
  "CAPITAL": "MTAJI",
  "CAPITAL / EQUITY": "MTAJI",
  "CEO": "CEO",
  "CTO": "CTO",
  "Capital + Liabilities: TZS 0": "Mtaji + Madeni: TZS 0",
  "Capital + Profit": "Mtaji + Faida",
  "Capital / Equity": "Mtaji",
  "Capital Statement": "Taarifa ya Mtaji",
  "Capital, drawings and profit": "Mtaji, matumizi ya mmiliki na faida",
  "Cash": "Fedha Taslimu",
  "Cash Balance": "Salio la Fedha Taslimu",
  "Cash Flow Statement": "Taarifa ya Mtiririko wa Fedha",
  "Cash Statement": "Taarifa ya Fedha Taslimu",
  "Cash Transactions": "Miamala ya Fedha Taslimu",
  "Cash and bank movement": "Mwenendo wa fedha taslimu na benki",
  "Change Password": "Badilisha Password",
  "Chart of Accounts": "Orodha ya Akaunti",
  "Check Reports": "Angalia Ripoti",
  "Close": "Funga",
  "Closing Cash + Bank": "Fedha Taslimu + Benki za Mwisho",
  "Company / System Name": "Jina la Kampuni / Mfumo",
  "Computers & Equipment": "Kompyuta na Vifaa",
  "Confirm New Password": "Thibitisha Password Mpya",
  "Continue →": "Endelea →",
  "Create New User": "Unda Mtumiaji Mpya",
  "Create User Account": "Unda Akaunti ya Mtumiaji",
  "Created and edited journal history": "Historia ya journal zilizoundwa na kuhaririwa",
  "Credit": "Credit",
  "Creditors / payables": "Wadai / madeni ya kulipa",
  "Current Assets": "Mali za Muda Mfupi",
  "Current Liabilities": "Madeni ya Muda Mfupi",
  "Current Password": "Password ya Sasa",
  "Current Profit / (Loss)": "Faida / (Hasara) ya Sasa",
  "Current Profit / Loss": "Faida / Hasara ya Sasa",
  "DESCRIPTION - e.g. PURCHASE OF COMPUTER FOR OFFICE": "MAELEZO - MFANO: UNUNUZI WA KOMPYUTA YA OFISI",
  "Dark": "Giza",
  "Dark / Light Mode": "Hali ya Giza / Mwanga",
  "Date": "Tarehe",
  "Debit": "Debit",
  "Debit and credit balances": "Salio la Debit na Credit",
  "Debtors": "Wadeni",
  "Debtors / receivables": "Wadeni / madeni ya kudai",
  "Delete": "Futa",
  "Delete Journal Entry": "Futa Journal",
  "Depreciation": "Uchakavu",
  "Description": "Maelezo",
  "Description:": "Maelezo:",
  "Difference:": "Tofauti:",
  "Done": "Imekamilika",
  "Double-entry bookkeeping. Total Debit must equal Total Credit.": "Mfumo wa double-entry. Jumla ya Debit lazima iwe sawa na jumla ya Credit.",
  "Download Excel (CSV)": "Pakua Excel (CSV)",
  "Download PDF": "Pakua PDF",
  "Drawings": "Matumizi ya Mmiliki",
  "Due": "Mwisho",
  "EDITED": "IMEHARIRIWA",
  "EQUITY": "MTAJI",
  "EXPENSES": "MATUMIZI",
  "Edit": "Hariri",
  "Electricity": "Umeme",
  "English": "English",
  "Expenses": "Matumizi",
  "Financing Activities": "Shughuli za Ufadhili",
  "Full Name": "Jina Kamili",
  "Furniture & Fixtures": "Samani na Vifaa vya Kudumu",
  "General Journal": "Journal Kuu",
  "General Ledger": "Leja Kuu",
  "Hide all Assets": "Ficha Mali Zote",
  "Home": "Mwanzo",
  "INCOME": "MAPATO",
  "Important": "Muhimu",
  "Income": "Mapato",
  "Income Statement": "Taarifa ya Mapato na Matumizi",
  "Income, expenses and profit": "Mapato, matumizi na faida",
  "Insurance": "Bima",
  "Inventory": "Bidhaa / Hisa",
  "Investing Activities": "Shughuli za Uwekezaji",
  "Investments": "Uwekezaji",
  "Journal": "Journal",
  "Journal Entries": "Miamala ya Journal",
  "Journal Lines": "Mistari ya Journal",
  "Kiswahili": "Kiswahili",
  "For security, you must change the password you were given before continuing.": "Kwa usalama, lazima ubadilishe password uliyopewa kabla ya kuendelea.",
  "LIABILITIES": "MADENI",
  "Land": "Ardhi",
  "Liabilities": "Madeni",
  "Logout": "Toka",
  "Long-term Loan": "Mkopo wa Muda Mrefu",
  "Manage Users": "Simamia Watumiaji",
  "Mark All as Read": "Weka Zote Zimesomwa",
  "Marketing": "Masoko",
  "The Accountant has been notified to fix this.": "Mhasibu amearifiwa kurekebisha.",
  "Mortgage": "Rehani",
  "Motor Vehicles": "Magari",
  "Give the user the Reg Number and the temporary password. They must set their own on first login.": "Mpe mtumiaji Reg Number na password ya muda. Atalazimika kuweka yake mwenyewe akiingia mara ya kwanza.",
  "My Profile": "Wasifu Wangu",
  "My Report": "Ripoti Yangu",
  "My Tasks": "Kazi Zangu",
  "NET PROFIT": "FAIDA HALISI",
  "NOT BALANCED": "HAIJALINGANA",
  "Name:": "Jina:",
  "Net Cash Flow": "Mtiririko Halisi wa Fedha",
  "Net Profit": "Faida Halisi",
  "Net Loss": "Hasara Halisi",
  "NET LOSS": "HASARA HALISI",
  "New Password (at least 8 characters)": "Password Mpya (angalau herufi 8)",
  "New Task Assigned": "Umekabidhiwa Kazi Mpya",
  "No accounts payable / creditors transactions.": "Hakuna miamala ya wadai.",
  "No accounts receivable / debtors transactions.": "Hakuna miamala ya wadeni.",
  "No audit records.": "Hakuna kumbukumbu za ukaguzi.",
  "No bank transactions.": "Hakuna miamala ya benki.",
  "No cash transactions.": "Hakuna miamala ya fedha taslimu.",
  "No journal entries.": "Hakuna miamala ya journal.",
  "No journal entries yet.": "Bado hakuna miamala ya journal.",
  "No ledger data.": "Hakuna data ya leja.",
  "No transactions for this account.": "Hakuna miamala ya akaunti hii.",
  "No notifications": "Hakuna taarifa",
  "No tasks.": "Hakuna kazi.",
  "Non-Current Assets": "Mali za Muda Mrefu",
  "Non-Current Liabilities": "Madeni ya Muda Mrefu",
  "Notifications": "Taarifa",
  "Office Expenses": "Matumizi ya Ofisi",
  "Only the Accountant (ACC) can record and edit financial journal entries.": "Mhasibu (ACC) pekee ndiye anayeweza kurekodi na kuhariri journal za kifedha.",
  "Open Journal": "Fungua Journal",
  "Operating Activities": "Shughuli za Uendeshaji",
  "Operating Expenses": "Matumizi ya Uendeshaji",
  "Operating, investing and financing": "Uendeshaji, uwekezaji na ufadhili",
  "Operations": "Operesheni",
  "Other Equipment": "Vifaa Vingine",
  "Other Expenses": "Matumizi Mengine",
  "Other Income": "Mapato Mengine",
  "Overdue": "Imechelewa",
  "Owner Capital": "Mtaji wa Mmiliki",
  "PLANNERS": "PLANNERS",
  "POSTED": "IMEREKODIWA",
  "Password": "Password",
  "Payables Balance": "Salio la Wadai",
  "Pending": "Inasubiri",
  "Post Journal Entry": "Rekodi Journal",
  "Prepaid": "Malipo ya Awali",
  "Prepaid Expenses": "Malipo ya Awali",
  "Profile": "Wasifu",
  "Reason for deleting": "Sababu ya kufuta",
  "Reason for editing": "Sababu ya kuhariri",
  "Receivables Balance": "Salio la Wadeni",
  "Recorded by:": "Imerekodiwa na:",
  "Reference": "Kumbukumbu",
  "Reg Number": "Namba ya Usajili",
  "Reg Number e.g. PMN-001": "Namba ya Usajili mf. PMN-001",
  "Rent": "Kodi",
  "Reports": "Ripoti",
  "Reports are generated from the journal and ledger. Every report can be downloaded as PDF or Excel (CSV).": "Ripoti zinatengenezwa kutoka kwenye journal na leja. Kila ripoti inaweza kupakuliwa kama PDF au Excel (CSV).",
  "Researcher": "Mtafiti",
  "Retained Earnings": "Faida Iliyobaki",
  "Role:": "Wadhifa:",
  "Salaries": "Mishahara",
  "Sales": "Mauzo",
  "Save Edited Journal": "Hifadhi Journal Iliyohaririwa",
  "Save Password": "Hifadhi Password",
  "Save Settings": "Hifadhi Mipangilio",
  "Select Account": "Chagua Akaunti",
  "Service Income": "Mapato ya Huduma",
  "Settings": "Mipangilio",
  "Short-term Investments": "Uwekezaji wa Muda Mfupi",
  "Short-term Loan": "Mkopo wa Muda Mfupi",
  "Statement of Financial Position": "Taarifa ya Hali ya Fedha",
  "Status": "Hali",
  "System Color": "Rangi ya Mfumo",
  "System Settings": "Mipangilio ya Mfumo",
  "TOTAL": "JUMLA",
  "Task": "Kazi",
  "Task List": "Orodha ya Kazi",
  "Task Management": "Usimamizi wa Kazi",
  "Task assigned and notification sent.": "Kazi imekabidhiwa na taarifa imetumwa.",
  "Task instructions": "Maelekezo ya kazi",
  "Task title": "Kichwa cha kazi",
  "Tasks": "Kazi",
  "Tasks Summary": "Muhtasari wa Kazi",
  "Tax Payable": "Kodi Inayolipwa",
  "Telephone & Internet": "Simu na Intaneti",
  "Temporary Password (the user will change it on first login)": "Password ya Muda (mtumiaji ataibadilisha akiingia mara ya kwanza)",
  "This will remove the entry permanently. The deletion is recorded in the Audit Trail and the Accountant is notified.": "Hii itaondoa muamala moja kwa moja. Ufutaji utaandikwa kwenye Kumbukumbu za Ukaguzi na Mhasibu ataarifiwa.",
  "Total Assets": "Jumla ya Mali",
  "Total Credit": "Jumla ya Credit",
  "Total Debit": "Jumla ya Debit",
  "Total Equity": "Jumla ya Mtaji",
  "Total Expenses": "Jumla ya Matumizi",
  "Total Income": "Jumla ya Mapato",
  "Total Liabilities": "Jumla ya Madeni",
  "Total:": "Jumla:",
  "Transport": "Usafiri",
  "Trial Balance": "Mizania ya Majaribio",
  "Trial Balance is balanced.": "Mizania ya Majaribio imelingana.",
  "Users": "Watumiaji",
  "Users:": "Watumiaji:",
  "View": "Angalia",
  "View Only": "Kuangalia Tu",
  "View Tasks": "Angalia Kazi",
  "View account-by-account ledger": "Angalia leja ya kila akaunti",
  "View all double-entry journal entries": "Angalia miamala yote ya journal",
  "View →": "Angalia →",
  "Water": "Maji",
  "Set Your New Password": "Weka Password Yako Mpya",
  "Your own tasks": "Kazi zako mwenyewe",
  "Your own tasks and journals you recorded": "Kazi zako na journal ulizorekodi",
  "e.g. INV-001": "mf. INV-001",
  "Currency:": "Sarafu:",
  "Equation:": "Mlinganyo:",
  "Journal Entries:": "Miamala ya Journal:",
  "Tasks:": "Kazi:",
  "Delete user?": "Futa mtumiaji?",
  "Yes, delete": "Ndiyo, futa",
  "Cancel": "Ghairi",
  "Hide all": "Ficha zote",
  "View all": "Angalia zote",
  "Click \"View all\" to see every account in a group. Click an account to see its transactions.": "Bonyeza \"Angalia zote\" kuona akaunti zote za kundi. Bonyeza akaunti kuona miamala yake.",
  "Enter a Task title and choose a Due date, then press Assign Task.": "Andika kichwa cha kazi na uchague tarehe ya mwisho, kisha bonyeza Kabidhi Kazi.",
  "Date and Description are required. Write the transaction description in capital letters.": "Tarehe na Maelezo vinahitajika. Andika maelezo ya muamala kwa herufi kubwa.",
  "Password must have at least 8 characters.": "Password lazima iwe na angalau herufi 8.",
  "Passwords do not match.": "Password hazifanani.",
  "Use a different password from the one you were given.": "Tumia password tofauti na ile uliyopewa.",
  "Password changed. Use the new one to sign in from now on.": "Password imebadilishwa. Tumia mpya kuingia kuanzia sasa.",
  "Reg Number must look like PMN-001.": "Reg Number lazima iwe kama PMN-001.",
  "Allow pop-ups to download the PDF.": "Ruhusu pop-up ili kupakua PDF.",
  "Only the Admin can delete journal entries.": "Admin pekee ndiye anayeweza kufuta journal.",
  "Only the Admin can change the system color.": "Admin pekee ndiye anayeweza kubadilisha rangi ya mfumo.",
  "Please enter the reason for deleting.": "Tafadhali andika sababu ya kufuta.",
  "Please enter the reason for editing.": "Tafadhali andika sababu ya kuhariri.",
  "Only the Accountant can record journal entries.": "Mhasibu pekee ndiye anayeweza kurekodi journal.",
  "Only the Accountant can edit journal entries.": "Mhasibu pekee ndiye anayeweza kuhariri journal.",
  "Only Admin can assign tasks.": "Admin pekee ndiye anayeweza kukabidhi kazi.",
  "Reg Number or Password is incorrect": "Reg Number au Password si sahihi",
  "Task title and due date are required.": "Kichwa cha kazi na tarehe ya mwisho vinahitajika.",
  "A journal entry requires at least two lines.": "Journal inahitaji angalau mistari miwili.",
  "At least two journal lines are required.": "Angalau mistari miwili ya journal inahitajika.",
  "Every amount must have an account.": "Kila kiasi lazima kiwe na akaunti.",
  "One journal line cannot have both Debit and Credit.": "Mstari mmoja hauwezi kuwa na Debit na Credit pamoja.",
  "Settings saved.": "Mipangilio imehifadhiwa.",
  "Enter system name.": "Andika jina la mfumo.",
  "Current password is incorrect.": "Password ya sasa si sahihi.",
  "New password must have at least 8 characters.": "Password mpya lazima iwe na angalau herufi 8.",
  "Password changed successfully.": "Password imebadilishwa.",
  "Reg Number, Password and Name are required.": "Reg Number, Password na Jina vinahitajika.",
  "This Reg Number already exists.": "Reg Number hii tayari ipo.",
  "You can only update your own tasks.": "Unaweza kusasisha kazi zako tu.",
  "Tasks are assigned by Admin.": "Kazi zinakabidhiwa na Admin.",
  "You can mark your assigned tasks as completed.": "Unaweza kuweka kazi ulizokabidhiwa kuwa zimekamilika.",
  "Journal Deleted": "Journal Imefutwa",
  "Journal Edited": "Journal Imehaririwa",
  "Journal Entry Posted": "Journal Imerekodiwa",
  "Task Updated": "Kazi Imesasishwa",
  "Books are balanced again": "Hesabu zimelingana tena",
  "What to do / Where the mistake is:": "Cha kufanya / Ulipokosea:",
  "Welcome": "Karibu",
  "Select": "Chagua",
  "Open": "Fungua",
  "Journal Entry": "Journal",
  "Saved": "Imehifadhiwa",
  "Number": "Namba",
  "Recorded": "Imerekodiwa",
  "Reg Number:": "Namba ya Usajili:",
  "Deleted": "Imefutwa",
  "Edit JE": "Hariri JE",
  "Total Current Assets": "Jumla ya Mali za Muda Mfupi",
  "Last edited by:": "Ilihaririwa mwisho na:",
  "Last edited:": "Ilihaririwa mwisho:",
  "• Journal Entries:": "• Miamala ya Journal:",
  "• Tasks:": "• Kazi:",
  "• Currency:": "• Sarafu:",
  "• Equation:": "• Mlinganyo:",
  "Debit.": "Debit.",
  "Credit.": "Credit.",
  "Email": "Barua pepe",
  "Reference:": "Kumbukumbu:"
};

// Text with changing parts (names, numbers)
const SW_PATTERNS = [
  [/^Your contribution of (TZS .*) for (.*) was recorded\.$/, 'Mchango wako wa $1 wa mwezi $2 umerekodiwa.'],
  [/^(.*) mentioned you in Everyone: (.*)$/, '$1 amekutaja kwenye Wote: $2'],
  [/^Last seen (.*)$/, 'Alionekana mwisho $1'],
  [/^(\d+) items$/, 'Vitu $1'],
  [/^(\d+) members$/, 'Wanachama $1'],
  [/^(.*) sent you a file: (.*)$/, '$1 amekutumia faili: $2'],
  [/^(\d+) members$/, 'Wanachama $1'],
  [/^Member since (.*)$/, 'Mwanachama tangu $1'],
  [/^Welcome, (.*)$/, 'Karibu, $1'],
  [/^(Hide|View) (Assets|Liabilities|Capital \/ Equity|Income|Expenses)$/, '$1 $2'],
  [/^(\d+) pending task\(s\)$/, 'Kazi $1 zinasubiri'],
  [/^(\d+) journal entr(?:y|ies)$/, 'Journal $1'],
  [/^Delete (JE-\d+)$/, 'Futa $1'],
  [/^Edit (JE-\d+)$/, 'Hariri $1'],
  [/^Date: (.*)$/, 'Tarehe: $1'],
  [/^Last edited by: (.*)$/, 'Ilihaririwa mwisho na: $1'],
  [/^Last edited: (.*)$/, 'Ilihaririwa mwisho: $1'],
  [/^(.*) • password not changed yet$/, '$1 • password haijabadilishwa'],
  [/^(.*) was assigned to you by (.*)\. Due date: (.*)$/, '$1 umekabidhiwa na $2. Tarehe ya mwisho: $3'],
  [/^To: (.*) • Due: (.*)$/, 'Kwa: $1 • Mwisho: $2'],
  [/^Assets: (TZS .*)$/, 'Mali: $1'],
  [/^Capital \+ Liabilities: (TZS .*)$/, 'Mtaji + Madeni: $1'],
  [/^Reg Number: (.*)$/, 'Namba ya Usajili: $1'],
  [/^(.*) marked \"(.*)\" as (completed|pending)\.$/, '$1 amesasisha kazi "$2" ($3).'],
  [/^(JE-\d+) has been posted successfully\. Debit and Credit are balanced\.$/, '$1 imerekodiwa. Debit na Credit zimelingana.'],
  [/^(JE-\d+) posted successfully\.$/, '$1 imerekodiwa.'],
  [/^(JE-\d+) was edited successfully\. Reason: (.*)$/, '$1 imehaririwa. Sababu: $2'],
  [/^(JE-\d+) has been marked as EDITED\.$/, '$1 imewekewa alama ya IMEHARIRIWA.'],
  [/^(JE-\d+) deleted\.$/, '$1 imefutwa.'],
  [/^(JE-\d+) \((.*)\) was deleted by (.*)\. Reason: (.*)$/, '$1 ($2) imefutwa na $3. Sababu: $4'],
  [/^Delete (JE-\d+) - (.*)$/, 'Futa $1 - $2'],
  [/^View all (.*)$/, 'Angalia zote: $1'],
  [/^Hide all (.*)$/, 'Ficha zote: $1'],
  [/^User created successfully\.\s+Reg Number: (.*)\s+Give the user the Reg Number and the temporary password\. They must set their own on first login\.$/, 'Mtumiaji ameundwa.\n\nReg Number: $1\nMpe mtumiaji Reg Number na password ya muda. Atalazimika kuweka yake mwenyewe akiingia mara ya kwanza.'],
  [/^Classification comes from the accounts used in the journal: Income\/Expenses = Operating,\s+Non-Current Assets = Investing, Loans and Capital = Financing\.$/, 'Mgawanyo unatokana na akaunti zilizotumika kwenye journal: Mapato/Matumizi = Uendeshaji, Mali za Muda Mrefu = Uwekezaji, Mikopo na Mtaji = Ufadhili.']
];

/**
 * Translates ONE text into Kiswahili when the language is Swahili.
 *
 * HOW IT WORKS: Looks in the SW dictionary first, then in SW_PATTERNS (sentences with
 * changing parts).
 */
function tr(text){
  if(LANG !== 'sw') return text;
  const key = String(text).trim();
  if(SW[key]) return String(text).replace(key, SW[key]);
  for(const [re, out] of SW_PATTERNS){
    if(re.test(key)) return String(text).replace(key, key.replace(re, out));
  }
  // Text separated by " • ": translate each part
  if(key.includes(' • ')){
    return String(text).replace(key, key.split(' • ').map(part => SW[part] || part).join(' • '));
  }
  return text;
}

/**
 * Translates every text shown on screen.
 *
 * HOW IT WORKS: Walks over all text nodes and remembers the English original so switching
 * back is exact.
 */
function translateDOM(root){
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n;
  while((n = walker.nextNode())){
    const tag = n.parentElement ? n.parentElement.tagName : '';
    if(tag === 'SCRIPT' || tag === 'STYLE') continue;
    if(n.parentElement && n.parentElement.closest('.no-tr')) continue;   // user messages are never translated
    if(!ORIG.has(n)) ORIG.set(n, n.nodeValue);
    const next = LANG === 'sw' ? tr(ORIG.get(n)) : ORIG.get(n);
    if(next !== n.nodeValue) n.nodeValue = next;
  }
  root.querySelectorAll('[placeholder]').forEach(el => {
    if(!el.dataset.ph) el.dataset.ph = el.getAttribute('placeholder');
    el.setAttribute('placeholder', LANG === 'sw' ? tr(el.dataset.ph) : el.dataset.ph);
  });
}

/**
 * Switches between English and Kiswahili.
 */
function setLang(l){
  LANG = l === 'sw' ? 'sw' : 'en';
  document.documentElement.setAttribute('data-lang', LANG);   // Swahili is shown in CAPITAL letters (see styles.css)
  localStorage.setItem('pl_lang', LANG);
  const b = document.getElementById('langBtn');
  if(b) b.innerText = LANG === 'sw' ? 'EN' : 'SW';
  if(CURR) render();
  applyMode();
  translateDOM(document.body);
}

/**
 * Flips the language.
 */
function toggleLang(){ setLang(LANG === 'sw' ? 'en' : 'sw'); }


/* ========================================================================
   23. DARK / LIGHT MODE (each user has their own choice)
   ----------------------------------------------------------------------
   WHAT: Dark / light mode, remembered per user.
   HOW : Sets data-mode="dark" on the <html> tag; styles.css has a [data-mode=dark]
         block that swaps the colour variables.
   SEE : The whole app turns dark or light.
   ======================================================================== */

/**
 * Applies dark or light mode for the current user.
 *
 * HOW IT WORKS: Sets the data-mode attribute on <html>; the CSS does the rest.
 */
function applyMode(){
  const m = CURR ? localStorage.getItem('pl_mode_' + CURR.regNo) : localStorage.getItem('pl_mode_last');
  document.documentElement.setAttribute('data-mode', m === 'dark' ? 'dark' : 'light');
  const b = document.getElementById('modeBtn');
  if(b) b.innerText = tr(m === 'dark' ? 'Light' : 'Dark');
}

/**
 * Switches between dark and light mode and remembers the choice for this user.
 */
function toggleMode(){
  const now = document.documentElement.getAttribute('data-mode') === 'dark' ? 'light' : 'dark';
  localStorage.setItem('pl_mode_' + CURR.regNo, now);
  localStorage.setItem('pl_mode_last', now);
  applyMode();
  if(CURR) render();
}


/* ========================================================================
   25. CLOSING THE MODAL (background click and ESC)
   ----------------------------------------------------------------------
   WHAT: Closing pop-ups by clicking the dark background or pressing ESC.
   HOW : Two event listeners that call closeModal().
   SEE : Pop-ups close when you click outside them.
   ======================================================================== */

document.getElementById('modal').addEventListener('click', function(e){
  if(e.target === this) closeModal();
});

document.addEventListener('keydown', function(e){
  if(e.key === 'Escape'){ closeModal(); closeDrawer(); }
});


/* ========================================================================
   26. START
   ----------------------------------------------------------------------
   WHAT: START: the last lines that run when the page opens.
   HOW : Prepares profiles, applies theme/language/mode, and renders the app if someone
         is already signed in.
   SEE : The login page, or straight into the app if you were signed in.
   ======================================================================== */

window.tab = 'home';
applyTheme();
setLang(LANG);
restoreSession();   // if a valid session exists, load the data and open the app
