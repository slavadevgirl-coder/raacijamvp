/* Rācija — a small world.
   Nothing here is curated: every list is a query.
   People make profiles, profiles make communities, communities make Saturdays. */

const CFG = window.RACIJA_CONFIG || {};
const sb = window.supabase && CFG.SUPABASE_URL && !CFG.SUPABASE_URL.startsWith('PASTE')
  ? window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY)
  : null;

const S = { session: null, me: null, hoods: [], cities: [] };

/* ---------- small helpers ---------- */
const $ = (sel) => document.querySelector(sel);
const h = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TINTS = ['#E3D9CB', '#DDE2F2', '#EFE6DC', '#FFD3B6', '#1800AD', '#43302E'];
function tint(str) {
  let n = 0;
  for (let i = 0; i < String(str).length; i++) n = (n + String(str).charCodeAt(i) * (i + 7)) % 997;
  const bg = TINTS[n % TINTS.length];
  const dark = bg === '#1800AD' || bg === '#43302E';
  return { bg, fg: dark ? '#FFFFFF' : '#43302E' };
}
function initials(name) {
  const p = String(name || '?').trim().split(/\s+/);
  return ((p[0] || '?')[0] + (p[1] ? p[1][0] : '')).toUpperCase();
}
function monogram(name, size) {
  const t = tint(name);
  return `<span class="mono ${size || 'md'}" style="background:${t.bg};color:${t.fg}">${h(initials(name))}</span>`;
}
function money(cents, isFrom) {
  if (cents == null) return null;
  const v = (cents / 100).toFixed(cents % 100 === 0 ? 0 : 2).replace('.', ',');
  return (isFrom ? 'from ' : '') + v + ' €';
}
function askTerms(a) {
  const bits = [];
  if (a.gladly_free) bits.push('free, gladly');
  else if (a.price_cents != null) bits.push(money(a.price_cents, a.price_is_from));
  else bits.push('free');
  if (a.accepts_swap) bits.push('or a swap');
  if (a.mode === 'online') bits.push('online');
  if (a.mode === 'in_person') bits.push('in real life');
  return bits.join(' · ');
}
const ASK_WORD = { get: 'Get', book: 'Book', learn: 'Learn', ask: 'Ask' };
const DEFAULT_ASKS = { hobby: ['get', 'book', 'learn', 'ask'], service: ['book', 'learn'], expertise: ['ask', 'learn'] };
const LAPTOPS = { fine: 'Laptops fine', tolerated: 'Laptops tolerated', free: 'Computer-free' };

function go(hash) { location.hash = hash; }
function toast(msg) {
  const old = $('.toast'); if (old) old.remove();
  const d = document.createElement('div'); d.className = 'toast'; d.textContent = msg;
  document.body.appendChild(d); setTimeout(() => d.remove(), 2600);
}
function fmtDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) +
    ', ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}
function val(id) { const e = document.getElementById(id); return e ? e.value.trim() : ''; }
function paint(html) { $('#app').innerHTML = html; window.scrollTo(0, 0); }
function loading() { paint('<div class="spin">One moment…</div>'); }

/* ---------- bottom tabs ---------- */
function tabs(active) {
  const nav = $('#tabs');
  if (!S.me) { nav.hidden = true; return; }
  const items = [
    ['chillspots', 'Chillspots'], ['communities', 'Communities'],
    ['people', 'People'], ['me', 'Me']
  ];
  if (S.me.is_admin) items.push(['admin', 'Review']);
  nav.hidden = false;
  nav.querySelector('.inner').innerHTML = items.map(([k, t]) =>
    `<a href="#/${k}" class="${active === k ? 'on' : ''}">${t}</a>`).join('');
}

/* ---------- boot ---------- */
async function boot() {
  if (!sb) {
    paint(`<div class="screen"><h1 class="h1">Almost there</h1>
      <p class="muted">Paste your Supabase project URL and anon key into <strong>config.js</strong>, then reload.</p></div>`);
    return;
  }
  const { data } = await sb.auth.getSession();
  S.session = data.session;
  if (S.session) await loadMe();
  window.addEventListener('hashchange', route);
  sb.auth.onAuthStateChange(async (_e, sess) => {
    const changed = (sess && sess.user.id) !== (S.session && S.session.user.id);
    S.session = sess;
    if (changed) { S.me = null; if (sess) await loadMe(); route(); }
  });
  route();
}
async function loadMe() {
  const { data } = await sb.from('people').select('*').eq('id', S.session.user.id).maybeSingle();
  S.me = data || null;
}
async function hoods() {
  if (S.hoods.length) return S.hoods;
  const { data } = await sb.from('neighbourhoods').select('id,name,city_id,cities(name)').order('name');
  S.hoods = data || [];
  return S.hoods;
}

/* ---------- router ---------- */
const ROUTES = [
  [/^\/?$/, () => (S.me ? go('#/communities') : viewWelcome())],
  [/^\/join$/, viewSignUp],
  [/^\/signin$/, viewSignIn],
  [/^\/start$/, viewOnboarding],
  [/^\/chillspots$/, viewChillspots],
  [/^\/chillspots\/new$/, viewPlaceForm],
  [/^\/communities$/, viewCommunities],
  [/^\/communities\/new$/, viewCommunityForm],
  [/^\/c\/(\d+)$/, viewCommunity],
  [/^\/c\/(\d+)\/event$/, viewEventForm],
  [/^\/people$/, viewPeople],
  [/^\/p\/([-\w]+)$/, viewPerson],
  [/^\/me$/, viewMe],
  [/^\/me\/thing$/, viewThingForm],
  [/^\/me\/need$/, viewNeedForm],
  [/^\/admin$/, viewAdmin]
];
function route() {
  const path = (location.hash || '#/').slice(1);
  if (S.session && !S.me && path !== '/start') return go('#/start');
  for (const [re, fn] of ROUTES) {
    const m = path.match(re);
    if (m) { loading(); return fn(...m.slice(1)); }
  }
  go('#/');
}

/* ---------- 1. the door ---------- */
function viewWelcome() {
  tabs(null);
  paint(`<div class="screen" style="justify-content:center;gap:18px;padding-bottom:30px">
    <h1 class="h1" style="font-size:34px">Rācija</h1>
    <p style="margin:0;font-size:17px;line-height:1.45">The people near you, and the rooms they are already in.</p>
    <p class="muted" style="margin:0;font-size:14px;line-height:1.5">Everyone here is three things — something they love, something they do for a living, and something they know. You can be asked about any of it.</p>
    <a class="btn primary" href="#/join">Sign up</a>
    <a class="btn" href="#/signin">I already have an account</a>
  </div>`);
}
function viewSignIn() {
  tabs(null);
  paint(`<div class="screen">
    <h1 class="h1">Sign in</h1>
    <label class="field">E-mail<input id="email" type="email" autocomplete="email"></label>
    <label class="field">Password<input id="pass" type="password" autocomplete="current-password"></label>
    <button class="btn primary" onclick="App.signIn()">Sign in</button>
    <a class="btn link" href="#/join">No account yet</a>
  </div>`);
}
function viewSignUp() {
  tabs(null);
  paint(`<div class="screen">
    <h1 class="h1">Sign up</h1>
    <p class="muted small" style="margin:0">Two fields now. The rest lives on your profile, for whenever you feel like it.</p>
    <label class="field">E-mail<input id="email" type="email" autocomplete="email"></label>
    <label class="field">Password<input id="pass" type="password" autocomplete="new-password" placeholder="at least 8 characters"></label>
    <button class="btn primary" onclick="App.signUp()">Sign up</button>
    <a class="btn link" href="#/signin">I already have an account</a>
  </div>`);
}
async function signUp() {
  const email = val('email'), password = val('pass');
  if (!email || password.length < 8) return toast('An e-mail and 8 characters, please.');
  const { error } = await sb.auth.signUp({ email, password });
  if (error) return toast(error.message);
  const { data } = await sb.auth.getSession();
  if (!data.session) return toast('Check your e-mail to confirm, then sign in.');
  S.session = data.session; go('#/start'); route();
}
async function signIn() {
  const { error } = await sb.auth.signInWithPassword({ email: val('email'), password: val('pass') });
  if (error) return toast(error.message);
  const { data } = await sb.auth.getSession();
  S.session = data.session; await loadMe();
  go(S.me ? '#/communities' : '#/start'); route();
}
async function signOut() { await sb.auth.signOut(); S.me = null; go('#/'); location.reload(); }

/* ---------- 2. becoming someone ---------- */
const INTERESTS = ['Sustainable fashion', 'Time in nature', 'Books & writing', 'Sober evenings',
  'Active lifestyle', 'New friends', 'Side projects', 'Holistic living', 'Studying', 'Making things',
  'Food', 'Music', 'Photography', 'Repairs'];

async function viewOnboarding() {
  tabs(null);
  const hs = await hoods();
  paint(`<div class="screen">
    <h1 class="h1">Who is arriving?</h1>
    <p class="muted small" style="margin:0">Onboarding shortened. The rest of the information can be filled out on your profile.</p>
    <label class="field">Name<input id="name" autocomplete="given-name"></label>
    <label class="field">Date of birth<input id="dob" type="date">
      <span class="small muted">Kept private. It only decides who you can see.</span></label>
    <label class="field">Neighbourhood<select id="hood">
      ${hs.map((n) => `<option value="${n.id}">${h(n.name)}, ${h(n.cities.name)}</option>`).join('')}
    </select></label>
    <div class="field">What are you into?
      <div class="row wrap" id="ints">
        ${INTERESTS.map((i) => `<button type="button" class="chip" data-i="${h(i)}" onclick="App.pick(this)">${h(i)}</button>`).join('')}
      </div>
    </div>
    <button class="btn primary" onclick="App.createProfile()">Come in</button>
    <button class="btn link" onclick="App.signOut()">Sign out</button>
  </div>`);
}
function pick(btn) { btn.classList.toggle('on'); }
function picked() { return [...document.querySelectorAll('#ints .chip.on')].map((b) => b.dataset.i); }

async function createProfile() {
  const name = val('name'), dob = val('dob');
  if (!name || !dob) return toast('A name and a date of birth.');
  const age = (Date.now() - new Date(dob)) / 31557600000;
  if (age < 14) return toast('You need to be at least 14 to be here.');
  const { error } = await sb.from('people').insert({
    id: S.session.user.id, name, email: S.session.user.email,
    date_of_birth: dob, neighbourhood_id: Number(val('hood')), interests: picked()
  });
  if (error) return toast(error.message);
  await loadMe(); go('#/communities'); route();
}

/* ---------- 3. chillspots ---------- */
async function viewChillspots() {
  tabs('chillspots');
  const { data: places } = await sb.from('places')
    .select('id,name,known_for,serves,address,avg_spend_cents,laptops,status,neighbourhoods(name)')
    .eq('status', 'live').order('name');
  const { data: favs } = await sb.from('favourites').select('place_id');
  const mine = new Set((favs || []).map((f) => f.place_id));
  const list = places || [];
  paint(`<div class="screen">
    <div class="between"><h1 class="h1">Chillspots</h1></div>
    ${list.length === 0 ? `<div class="empty">No places yet. The first one is yours to name — the café you would walk across town for.</div>` : ''}
    ${list.map((p) => `<div class="card">
      <div class="between" style="align-items:baseline">
        <strong style="font-size:17px">${h(p.name)}</strong>
        <span class="small" style="font-weight:700">${p.avg_spend_cents ? '~' + money(p.avg_spend_cents) : ''}</span>
      </div>
      ${p.known_for ? `<div style="font-size:14px;line-height:1.4;margin-top:5px">${h(p.known_for)}</div>` : ''}
      <div class="small muted" style="margin-top:5px">${h(p.serves || '')}${p.serves ? ' · ' : ''}${h(p.address)}${p.neighbourhoods ? ' · ' + h(p.neighbourhoods.name) : ''}</div>
      <div class="row wrap" style="margin-top:9px">
        <span class="pill">${LAPTOPS[p.laptops]}</span>
        <button class="pill out" onclick="App.star(${p.id},${mine.has(p.id)})">${mine.has(p.id) ? '★ Starred' : '☆ Star this'}</button>
      </div>
    </div>`).join('')}
    <a class="card dashed row" href="#/chillspots/new">
      <span class="mono md" style="background:none;box-shadow:inset 0 0 0 1.5px var(--orange);color:var(--orange)">+</span>
      <span><strong>Add a place you love</strong><br><span class="small muted">What it is known for, and whether laptops are fine.</span></span>
    </a>
  </div>`);
}
async function star(id, on) {
  if (on) await sb.from('favourites').delete().eq('place_id', id).eq('person_id', S.me.id);
  else await sb.from('favourites').insert({ place_id: id, person_id: S.me.id });
  route();
}
async function viewPlaceForm() {
  tabs('chillspots');
  const hs = await hoods();
  paint(`<div class="screen">
    <a class="btn link" href="#/chillspots">← Chillspots</a>
    <h1 class="h1">A place you love</h1>
    <label class="field">Name<input id="name"></label>
    <label class="field">Neighbourhood<select id="hood">${hs.map((n) => `<option value="${n.id}">${h(n.name)}, ${h(n.cities.name)}</option>`).join('')}</select></label>
    <label class="field">Street address<input id="addr" placeholder="Kalnciema 12"></label>
    <label class="field">Known for<input id="known" placeholder="Cinnamon buns worth running through the rain for."></label>
    <label class="field">What they serve<input id="serves" placeholder="Bread, buns, warm drinks"></label>
    <label class="field">Average spend, in euros<input id="spend" type="number" inputmode="decimal" placeholder="6"></label>
    <label class="field">Laptops<select id="laptops">
      <option value="fine">Laptops fine</option><option value="tolerated" selected>Laptops tolerated</option>
      <option value="free">Computer-free</option></select></label>
    <button class="btn primary" onclick="App.addPlace()">Send it for review</button>
    <p class="small muted" style="margin:0">It appears for everyone once an admin lets it in.</p>
  </div>`);
}
async function addPlace() {
  const name = val('name'), addr = val('addr');
  if (!name || !addr) return toast('A name and an address.');
  const spend = val('spend');
  const { error } = await sb.from('places').insert({
    name, address: addr, neighbourhood_id: Number(val('hood')),
    known_for: val('known') || null, serves: val('serves') || null,
    avg_spend_cents: spend ? Math.round(Number(spend) * 100) : null,
    laptops: val('laptops'), proposed_by: S.me.id
  });
  if (error) return toast(error.message);
  toast('Sent. You will see it once it is let in.');
  go('#/chillspots');
}

/* ---------- 4. communities ---------- */
async function viewCommunities() {
  tabs('communities');
  const { data: cs } = await sb.from('communities')
    .select('id,name,tagline,topics,member_count,rhythm,cities(name)')
    .eq('status', 'live').order('member_count', { ascending: false });
  const { data: evs } = await sb.from('events')
    .select('id,title,starts_at,venue_name,community_id,communities(name)')
    .eq('visible_to', 'public').gte('starts_at', new Date().toISOString())
    .order('starts_at').limit(6);
  const list = cs || [], open = evs || [];
  paint(`<div class="screen">
    <h1 class="h1">Communities</h1>
    ${open.length ? `<div class="col" style="gap:8px">
      <h2 class="h2">Open to everyone</h2>
      <div class="scroll">${open.map((e) => `<a class="card" href="#/c/${e.community_id}" style="flex:0 0 220px">
        <div class="label" style="color:var(--red)">${h(new Date(e.starts_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))}</div>
        <div style="font-size:16px;font-weight:700;margin-top:4px">${h(e.title)}</div>
        <div class="small muted" style="margin-top:3px">${h(e.communities ? e.communities.name : '')}${e.venue_name ? ' · ' + h(e.venue_name) : ''}</div>
      </a>`).join('')}</div></div>` : ''}
    ${list.length === 0 ? `<div class="empty">Nobody has started one yet. Somebody has to be first, and it may as well be whoever already hosts something.</div>` : ''}
    ${list.map((c) => `<a class="card row" href="#/c/${c.id}">
      ${monogram(c.name, 'md')}
      <span class="grow">
        <strong style="font-size:17px">${h(c.name)}</strong>
        <span class="small muted" style="display:block;margin-top:2px">${h(c.cities ? c.cities.name : '')} · ${c.member_count} ${c.member_count === 1 ? 'member' : 'members'}${c.rhythm ? ' · ' + h(c.rhythm) : ''}</span>
        ${c.tagline ? `<span class="small" style="display:block;margin-top:4px">${h(c.tagline)}</span>` : ''}
      </span>
    </a>`).join('')}
    <a class="card dashed row" href="#/communities/new">
      <span class="mono md" style="background:none;box-shadow:inset 0 0 0 1.5px var(--orange);color:var(--orange)">+</span>
      <span><strong>Start your own</strong><br><span class="small muted">You lead it. It lives on your profile.</span></span>
    </a>
  </div>`);
}

async function viewCommunityForm() {
  tabs('communities');
  const { data: cities } = await sb.from('cities').select('id,name').order('name');
  paint(`<div class="screen">
    <a class="btn link" href="#/communities">← Communities</a>
    <h1 class="h1">Start a community</h1>
    <label class="field">Name<input id="name"></label>
    <label class="field">City<select id="city">${(cities || []).map((c) => `<option value="${c.id}">${h(c.name)}</option>`).join('')}</select></label>
    <label class="field">One line<input id="tagline" placeholder="Clothes people stopped wearing, made wearable again."></label>
    <label class="field">Who it is for<textarea id="whofor" placeholder="You are into upcycling, even if you have never touched a sewing machine."></textarea></label>
    <label class="field">House rules<textarea id="rules" placeholder="Be kind. Bring a snack if you can."></textarea></label>
    <label class="field">How often<input id="rhythm" placeholder="monthly, usually a Saturday"></label>
    <label class="field">When someone joins<select id="introkind" onchange="App.introChanged()">
      <option value="none">Nothing happens</option>
      <option value="update">They get your standing update</option>
      <option value="question">They get a question from you</option>
    </select></label>
    <label class="field" id="introwrap" hidden>The message<textarea id="introtext"></textarea>
      <span class="small muted">It arrives as a message from you, and they can answer it.</span></label>
    <button class="btn primary" onclick="App.addCommunity()">Send it for review</button>
  </div>`);
}
function introChanged() { $('#introwrap').hidden = val('introkind') === 'none'; }
async function addCommunity() {
  const name = val('name');
  if (!name) return toast('It needs a name.');
  const slug = name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + Math.random().toString(36).slice(2, 6);
  const { error } = await sb.from('communities').insert({
    slug, name, city_id: Number(val('city')), owner_id: S.me.id,
    tagline: val('tagline') || null, who_for: val('whofor') || null,
    house_rules: val('rules') || null, rhythm: val('rhythm') || null,
    intro: val('introkind'), intro_text: val('introtext') || null
  });
  if (error) return toast(error.message);
  toast('Sent. It is yours the moment it is let in.');
  go('#/me');
}

async function viewCommunity(id) {
  tabs('communities');
  const { data: c } = await sb.from('communities')
    .select('*, cities(name), people(name)').eq('id', id).maybeSingle();
  if (!c) { paint('<div class="screen"><p>Not here.</p></div>'); return; }
  const { data: mem } = await sb.from('community_members')
    .select('role').eq('community_id', id).eq('person_id', S.me.id).maybeSingle();
  const isMember = !!mem, isOwner = c.owner_id === S.me.id;
  const { data: evs } = await sb.from('events').select('*')
    .eq('community_id', id).gte('starts_at', new Date().toISOString()).order('starts_at');
  const events = evs || [];
  const t = tint(c.name);
  paint(`<div style="background:${t.bg}" class="banner">
      <a class="icon-btn" href="#/communities">←</a>
    </div>
    <div class="screen">
      <div class="row">${monogram(c.name, 'lg')}
        <span class="grow"><h1 class="h1" style="font-size:22px">${h(c.name)}</h1>
        <span class="small muted">${h(c.cities.name)}${c.rhythm ? ' · ' + h(c.rhythm) : ''} · ${c.member_count} ${c.member_count === 1 ? 'member' : 'members'}${isMember ? ' · you are in' : ''}</span></span>
      </div>
      ${c.tagline ? `<p style="margin:0;font-size:15px;line-height:1.4">${h(c.tagline)}</p>` : ''}
      ${!c.owner_is_anonymous && c.people ? `<div class="small muted">Led by ${h(c.people.name)}</div>` : ''}

      ${events.filter((e) => e.visible_to === 'public' || isMember).map((e) => `
        <div class="card ${e.visible_to === 'public' ? 'blue' : ''}">
          <div class="label" style="color:${e.visible_to === 'public' ? 'rgba(255,255,255,0.8)' : 'var(--red)'}">
            ${e.visible_to === 'public' ? 'Open to everyone' : 'Members only'}</div>
          <div style="font-size:19px;font-weight:700;margin-top:4px">${h(e.title)}</div>
          <div style="font-size:14px;margin-top:3px;${e.visible_to === 'public' ? 'opacity:.9' : 'color:var(--muted)'}">
            ${h(fmtDate(e.starts_at))}${e.venue_name ? ' · ' + h(e.venue_name) : ''}${e.price_note ? ' · ' + h(e.price_note) : ''}</div>
          ${e.external_url ? `<a class="btn ${e.visible_to === 'public' ? 'white' : 'link'}" style="margin-top:10px"
             href="${h(e.external_url)}" target="_blank" rel="noopener">Sign up</a>` : ''}
        </div>`).join('')}

      ${!isMember && events.some((e) => e.visible_to === 'members') === false && events.length === 0
        ? `<div class="empty">No dates announced yet.</div>` : ''}
      ${!isMember ? `<div class="card cream small">Dates for members only are not shown here. Join and they appear.</div>` : ''}

      <div class="row" style="gap:9px;align-items:stretch">
        <div class="card grow"><div class="label">For you if</div>
          <p style="margin:5px 0 0 0;font-size:13px;line-height:1.4">${h(c.who_for || '—')}</p></div>
        <div class="card grow"><div class="label">House rules</div>
          <p style="margin:5px 0 0 0;font-size:13px;line-height:1.4">${h(c.house_rules || '—')}</p></div>
      </div>

      ${isOwner ? `<a class="btn" href="#/c/${c.id}/event">Declare a date</a>` : ''}
      ${isMember
        ? `<button class="btn danger" onclick="App.leave(${c.id})">Leave this community</button>
           <p class="small muted" style="margin:0;text-align:center">Leaving is quiet — nobody is told.</p>`
        : `<button class="btn primary" onclick="App.join(${c.id})">Join this community</button>`}
    </div>`);
}
async function join(id) {
  const { error } = await sb.from('community_members').insert({ community_id: id, person_id: S.me.id });
  if (error) return toast(error.message);
  const { data: c } = await sb.from('communities').select('intro,intro_text,owner_id,name').eq('id', id).maybeSingle();
  if (c && c.intro !== 'none' && c.intro_text && c.owner_id !== S.me.id) await openIntro(c, id);
  toast('You are in.'); route();
}
async function leave(id) {
  await sb.from('community_members').delete().eq('community_id', id).eq('person_id', S.me.id);
  route();
}
async function openIntro(c, id) {
  const { data: th } = await sb.from('threads').insert({ kind: 'community', community_id: id }).select().single();
  if (!th) return;
  await sb.from('thread_participants').insert([
    { thread_id: th.id, person_id: S.me.id }, { thread_id: th.id, person_id: c.owner_id }
  ]);
  await sb.from('messages').insert({ thread_id: th.id, sender_id: c.owner_id, body: c.intro_text });
}

async function viewEventForm(id) {
  tabs('communities');
  paint(`<div class="screen">
    <a class="btn link" href="#/c/${id}">← Back</a>
    <h1 class="h1">Declare a date</h1>
    <label class="field">What is happening<input id="title"></label>
    <label class="field">Starts<input id="starts" type="datetime-local"></label>
    <label class="field">Where<input id="venue" placeholder="Hanzas perons"></label>
    <label class="field">Address<input id="addr"></label>
    <label class="field">Price<input id="price" placeholder="free · 10 € · pay what you can"></label>
    <label class="field">Sign-up link<input id="url" placeholder="https://lu.ma/..."></label>
    <label class="field">Who can see it<select id="vis">
      <option value="members">Members only — the address stays private</option>
      <option value="public">Everyone — it shows up in the app</option>
    </select></label>
    <button class="btn primary" onclick="App.addEvent(${id})">Announce it</button>
  </div>`);
}
async function addEvent(id) {
  const title = val('title'), starts = val('starts');
  if (!title || !starts) return toast('A name and a date.');
  const { error } = await sb.from('events').insert({
    community_id: id, title, starts_at: new Date(starts).toISOString(),
    venue_name: val('venue') || null, address: val('addr') || null,
    price_note: val('price') || null, external_url: val('url') || null,
    visible_to: val('vis')
  });
  if (error) return toast(error.message);
  go('#/c/' + id);
}

/* ---------- 5. people ---------- */
async function viewPeople() {
  tabs('people');
  const { data } = await sb.from('people')
    .select('id,name,interests,neighbourhoods(name),things(id,title,nature,thing_asks(ask,price_cents,price_is_from,gladly_free,accepts_swap,mode,is_open))')
    .neq('id', S.me.id).limit(50);
  const people = (data || []).filter((p) => p.things && p.things.length);
  const thin = (data || []).length - people.length;
  paint(`<div class="screen">
    <h1 class="h1">People</h1>
    ${people.length === 0 ? `<div class="empty">Nobody has written down what they can do yet${thin ? ` — ${thin} ${thin === 1 ? 'person is' : 'people are'} here but have not said` : ''}. Yours is the one that makes the rest possible.</div>` : ''}
    ${people.map((p) => `<a class="card row" href="#/p/${p.id}">
      ${monogram(p.name, 'md')}
      <span class="grow">
        <strong style="font-size:16px">${h(p.name)}</strong>
        <span class="small muted" style="display:block">${h(p.neighbourhoods ? p.neighbourhoods.name : '')}</span>
        <span style="display:block;font-size:14px;font-weight:700;margin-top:4px">${h(p.things.map((t) => t.title).join(' · '))}</span>
        <span class="row wrap" style="margin-top:6px">
          ${p.things.flatMap((t) => (t.thing_asks || []).filter((a) => a.is_open))
            .slice(0, 3).map((a) => `<span class="pill">${ASK_WORD[a.ask]} · ${h(askTerms(a))}</span>`).join('')}
        </span>
      </span>
    </a>`).join('')}
  </div>`);
}

async function viewPerson(id) {
  tabs('people');
  const { data: p } = await sb.from('people')
    .select('id,name,about,interests,neighbourhoods(name),things(id,title,nature,description,thing_asks(*)),needs(id,title,note,is_open),wins(id,title,detail)')
    .eq('id', id).maybeSingle();
  if (!p) { paint('<div class="screen"><p>Not here.</p></div>'); return; }
  const { data: leads } = await sb.from('communities').select('id,name').eq('owner_id', id).eq('status', 'live');
  paint(`<div class="screen">
    <a class="btn link" href="#/people">← People</a>
    <div class="row">${monogram(p.name, 'lg')}
      <span><h1 class="h1" style="font-size:22px">${h(p.name)}</h1>
      <span class="small muted">${h(p.neighbourhoods ? p.neighbourhoods.name : '')}</span></span></div>
    ${personBody(p, leads || [], false)}
  </div>`);
}

function personBody(p, leads, own) {
  const things = p.things || [], needs = (p.needs || []).filter((n) => n.is_open), wins = p.wins || [];
  return `
    ${things.map((t) => `<div class="card">
      <div class="label">${t.nature === 'hobby' ? 'Loves doing' : t.nature === 'service' ? 'Does for a living' : 'Knows about'}</div>
      <div style="font-size:18px;font-weight:700;margin-top:4px">${h(t.title)}</div>
      ${t.description ? `<div style="font-size:14px;line-height:1.45;margin-top:4px">${h(t.description)}</div>` : ''}
      <div class="row wrap" style="margin-top:9px">
        ${(t.thing_asks || []).filter((a) => a.is_open).map((a) =>
          `<span class="pill">${ASK_WORD[a.ask]} · ${h(askTerms(a))}</span>`).join('') || '<span class="small muted">Not open to anything right now.</span>'}
      </div>
    </div>`).join('')}

    ${needs.length ? `<div class="card"><div class="label">Needs</div>
      ${needs.map((n) => `<div style="margin-top:7px"><strong style="font-size:15px">${h(n.title)}</strong>
        ${n.note ? `<div class="small muted">${h(n.note)}</div>` : ''}</div>`).join('')}</div>` : ''}

    ${leads.length ? `<div class="card"><div class="label">Leads</div>
      ${leads.map((c) => `<a href="#/c/${c.id}" style="display:block;margin-top:7px;font-size:15px">${h(c.name)} →</a>`).join('')}</div>` : ''}

    ${p.interests && p.interests.length ? `<div class="col" style="gap:7px"><h2 class="h2">Into</h2>
      <div class="row wrap">${p.interests.map((i) => `<span class="pill out">${h(i)}</span>`).join('')}</div></div>` : ''}

    ${wins.length ? `<div class="card"><div class="label">Wins</div>
      ${wins.map((w) => `<div style="margin-top:7px;font-size:15px">${h(w.title)}
        ${w.detail ? `<span class="small muted"> · ${h(w.detail)}</span>` : ''}</div>`).join('')}</div>` : ''}

    ${p.about ? `<div class="card"><div class="label">Work and life</div>
      <p style="margin:6px 0 0 0;font-size:14px;line-height:1.5">${h(p.about)}</p></div>` : ''}
  `;
}

/* ---------- 6. me ---------- */
async function viewMe() {
  tabs('me');
  const { data: p } = await sb.from('people')
    .select('id,name,about,interests,neighbourhoods(name),things(id,title,nature,description,thing_asks(*)),needs(id,title,note,is_open),wins(id,title,detail)')
    .eq('id', S.me.id).maybeSingle();
  const { data: leads } = await sb.from('communities').select('id,name,status').eq('owner_id', S.me.id);
  const live = (leads || []).filter((c) => c.status === 'live');
  const waiting = (leads || []).filter((c) => c.status === 'proposed');
  paint(`<div class="screen">
    <div class="row">${monogram(p.name, 'lg')}
      <span class="grow"><h1 class="h1" style="font-size:22px">${h(p.name)}</h1>
      <span class="small muted">${h(p.neighbourhoods ? p.neighbourhoods.name : '')}</span></span></div>
    ${(p.things || []).length === 0 ? `<div class="empty">Nobody can find you until you write down one thing you can do. It takes a minute and it is the only thing this place asks of you.</div>` : ''}
    ${personBody(p, live, true)}
    ${waiting.length ? `<div class="card cream small">Waiting to be let in: ${waiting.map((c) => h(c.name)).join(', ')}</div>` : ''}
    <a class="btn primary" href="#/me/thing">Add something you can do</a>
    <a class="btn" href="#/me/need">Add something you need</a>
    <button class="btn link" onclick="App.signOut()">Sign out</button>
  </div>`);
}

const NATURES = [['hobby', 'Something I love doing'], ['service', 'Something I do for a living'], ['expertise', 'Something I know about']];
async function viewThingForm() {
  tabs('me');
  paint(`<div class="screen">
    <a class="btn link" href="#/me">← Me</a>
    <h1 class="h1">Something you can do</h1>
    <label class="field">What is it<input id="title" placeholder="Photography"></label>
    <div class="field">What kind of thing
      <div class="col" style="gap:7px" id="nat">
        ${NATURES.map(([k, t], i) => `<button type="button" class="chip ${i === 0 ? 'on' : ''}" data-n="${k}"
          style="text-align:left" onclick="App.pickNature(this)">${t}</button>`).join('')}
      </div>
    </div>
    <label class="field">A line about it<textarea id="desc"></textarea></label>
    <div class="field">How can people approach you?
      <div class="col" id="asks"></div>
    </div>
    <button class="btn primary" onclick="App.addThing()">Add it</button>
  </div>`);
  renderAsks('hobby');
}
function pickNature(btn) {
  document.querySelectorAll('#nat .chip').forEach((b) => b.classList.remove('on'));
  btn.classList.add('on'); renderAsks(btn.dataset.n);
}
function currentNature() { const b = document.querySelector('#nat .chip.on'); return b ? b.dataset.n : 'hobby'; }
function renderAsks(nature) {
  const on = new Set(DEFAULT_ASKS[nature]);
  const words = {
    get: 'Buy what I make', book: 'Book me to do it',
    learn: 'Learn it from me', ask: 'Ask me about it'
  };
  $('#asks').innerHTML = ['get', 'book', 'learn', 'ask'].map((a) => `
    <div class="card" style="padding:12px 13px">
      <label class="between" style="cursor:pointer">
        <span style="font-size:15px">${words[a]}</span>
        <input type="checkbox" data-ask="${a}" ${on.has(a) ? 'checked' : ''} onchange="App.toggleAsk(this)" style="width:22px;height:22px">
      </label>
      <div class="col" data-terms="${a}" style="gap:8px;margin-top:10px;${on.has(a) ? '' : 'display:none'}">
        <div class="row wrap">
          <button type="button" class="chip on" data-mode="either" onclick="App.pickMode(this)">Either</button>
          <button type="button" class="chip" data-mode="in_person" onclick="App.pickMode(this)">In real life</button>
          <button type="button" class="chip" data-mode="online" onclick="App.pickMode(this)">Online</button>
        </div>
        <div class="row wrap">
          <label class="row small" style="gap:6px"><input type="checkbox" data-free="${a}" onchange="App.toggleFree(this)"> I just enjoy it, free</label>
          <label class="row small" style="gap:6px"><input type="checkbox" data-swap="${a}"> Open to a swap</label>
        </div>
        <input type="number" inputmode="decimal" data-price="${a}" placeholder="Price in euros, or leave empty"
          style="font-size:15px;background:#fff;border:0;border-radius:12px;padding:10px 12px;box-shadow:inset 0 0 0 1px rgba(67,48,46,0.12)">
      </div>
    </div>`).join('');
}
function toggleAsk(box) {
  const t = document.querySelector(`[data-terms="${box.dataset.ask}"]`);
  t.style.display = box.checked ? '' : 'none';
}
function toggleFree(box) {
  const wrap = box.closest('[data-terms]');
  const price = wrap.querySelector('[data-price]');
  price.disabled = box.checked; if (box.checked) price.value = '';
}
function pickMode(btn) {
  btn.parentElement.querySelectorAll('.chip').forEach((b) => b.classList.remove('on'));
  btn.classList.add('on');
}
async function addThing() {
  const title = val('title');
  if (!title) return toast('Give it a name.');
  const { data: t, error } = await sb.from('things').insert({
    person_id: S.me.id, title, nature: currentNature(), description: val('desc') || null
  }).select().single();
  if (error) return toast(error.message);
  const rows = [];
  document.querySelectorAll('[data-ask]').forEach((box) => {
    if (!box.checked) return;
    const a = box.dataset.ask, wrap = document.querySelector(`[data-terms="${a}"]`);
    const price = wrap.querySelector('[data-price]').value;
    rows.push({
      thing_id: t.id, ask: a,
      mode: wrap.querySelector('.chip.on').dataset.mode,
      gladly_free: wrap.querySelector('[data-free]').checked,
      accepts_swap: wrap.querySelector('[data-swap]').checked,
      price_cents: price ? Math.round(Number(price) * 100) : null
    });
  });
  if (rows.length) await sb.from('thing_asks').insert(rows);
  go('#/me');
}

async function viewNeedForm() {
  tabs('me');
  paint(`<div class="screen">
    <a class="btn link" href="#/me">← Me</a>
    <h1 class="h1">Something you need</h1>
    <label class="field">In two words<input id="title" placeholder="Photographer"></label>
    <label class="field">What for<textarea id="note" placeholder="Half a day at a workshop in December."></textarea></label>
    <button class="btn primary" onclick="App.addNeed()">Add it</button>
  </div>`);
}
async function addNeed() {
  const title = val('title');
  if (!title) return toast('Two words will do.');
  const { error } = await sb.from('needs').insert({ person_id: S.me.id, title, note: val('note') || null });
  if (error) return toast(error.message);
  go('#/me');
}

/* ---------- 7. the two buttons ---------- */
async function viewAdmin() {
  tabs('admin');
  if (!S.me.is_admin) { paint('<div class="screen"><p>Not for you.</p></div>'); return; }
  const { data: cs } = await sb.from('communities').select('id,name,tagline,who_for,people(name)').eq('status', 'proposed');
  const { data: ps } = await sb.from('places').select('id,name,address,known_for,people:proposed_by(name)').eq('status', 'proposed');
  const C = cs || [], P = ps || [];
  paint(`<div class="screen">
    <h1 class="h1">Review</h1>
    ${C.length + P.length === 0 ? '<div class="empty">Nothing waiting.</div>' : ''}
    ${C.map((c) => `<div class="card">
      <div class="label">Community${c.people ? ' from ' + h(c.people.name) : ''}</div>
      <div style="font-size:18px;font-weight:700;margin-top:4px">${h(c.name)}</div>
      <div class="small" style="margin-top:4px">${h(c.tagline || '')}</div>
      <div class="small muted" style="margin-top:4px">${h(c.who_for || '')}</div>
      <div class="row" style="margin-top:11px">
        <button class="btn primary" onclick="App.review('communities',${c.id},'live')">Let it in</button>
        <button class="btn" onclick="App.review('communities',${c.id},'rejected')">No</button>
      </div></div>`).join('')}
    ${P.map((p) => `<div class="card">
      <div class="label">Chillspot${p.people ? ' from ' + h(p.people.name) : ''}</div>
      <div style="font-size:18px;font-weight:700;margin-top:4px">${h(p.name)}</div>
      <div class="small" style="margin-top:4px">${h(p.known_for || '')}</div>
      <div class="small muted" style="margin-top:4px">${h(p.address)}</div>
      <div class="row" style="margin-top:11px">
        <button class="btn primary" onclick="App.review('places',${p.id},'live')">Let it in</button>
        <button class="btn" onclick="App.review('places',${p.id},'rejected')">No</button>
      </div></div>`).join('')}
  </div>`);
}
async function review(table, id, status) {
  const { error } = await sb.from(table).update({ status }).eq('id', id);
  if (error) return toast(error.message);
  route();
}

/* ---------- exports ---------- */
window.App = {
  signUp, signIn, signOut, pick, createProfile, star, addPlace,
  addCommunity, introChanged, join, leave, addEvent, review,
  pickNature, toggleAsk, toggleFree, pickMode, addThing, addNeed
};
boot();
