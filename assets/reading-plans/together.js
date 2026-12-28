// Group data lives in memory for the signed-in reader. Only the invitation
// survives an auth redirect. Journal records are never part of a group request.
(() => {
  "use strict";
  const progress = window.BSBReadingPlans;
  const catalog = window.BSBPlanCatalog;
  const find = id => catalog().find(plan => plan.id === id);
  const personal = plan => progress.status(plan, progress.capture()[plan.id]);
  const view = () => window.BSBPlansView;
  const user = () => state.authUser?.id;
  const offline = () => window.bsbOffline?.active || navigator.onLine === false;
  const allowed = () => !offline() && user() && accountDataOwner() === user()
    && state.socialProfile?.userId === user() && state.socialSafetyReady && state.socialConsent && state.socialAccessAllowed;
  const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
  const inviteKey = "lw_plan_invitation";
  const esc = value => escapeHtml(String(value ?? ""));
  const date = key => dateFromKey(key).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  const button = (action, label, id = "", style = "rp-button", attr = "") =>
    `<button type="button" data-together="${action}" data-id="${esc(id)}" class="${style}" ${attr}>${label}</button>`;
  const primary = "rp-button rp-primary";
  const tiny = "rt-text";
  const inviteURL = token => "https://bigscreenbible.com/?mode=plans#join=" + token;

  let invitation, owner, list, room, selected, index, section, filterDay, page, search;
  const rosterPageSize = 10;
  let memberSearch, memberLimit;
  let wallFilter, wallPage;
  let error, loading, timer, dialog, busy, revision = 0;
  let notification = takeNotification();
  const pending = () => !!(invitation || notification);
  const joined = plan => (list?.groups || []).filter(g => g.status === "joined" && g.plan === plan);
  const canShare = (plan, id) => allowed() && (id || (owner === user() && joined(plan).length));
  const location = () => selected ? `together-${selected}-${section}` : "together";

  function takeNotification() {
    const url = new URL(window.location.href);
    const section = url.searchParams.get("section");
    if (url.searchParams.get("mode") !== "plans" || !["prayer", "together"].includes(section)) return;
    const group = url.searchParams.get("group");
    url.searchParams.delete("section");
    url.searchParams.delete("group");
    history.replaceState(history.state, "", url);
    return { section, group };
  }

  function rememberInvite(token) {
    invitation = token;
    try {
      if (token) sessionStorage.setItem(inviteKey, token);
      else sessionStorage.removeItem(inviteKey);
    } catch { /* Session storage can be disabled. Keep it for this page. */ }
  }

  function takeInvite() {
    const token = window.location.hash.match(/^#join=(.+)$/)?.[1];
    if (!uuid.test(token)) return false;
    rememberInvite(token);
    history.replaceState(history.state, "", window.location.pathname + window.location.search);
    return true;
  }

  if (!takeInvite()) {
    try {
      const token = sessionStorage.getItem(inviteKey);
      if (uuid.test(token)) invitation = token;
    } catch { /* Storage unavailable. */ }
  }

  function home(reload = false) {
    revision++;
    clearTimeout(timer);
    if (reload) list = null;
    selected = room = index = error = null;
    section = "reading";
    wallFilter = "all";
    wallPage = 0;
    filterDay = loading = false;
    page = 0;
    search = memberSearch = "";
    memberLimit = rosterPageSize;
  }

  function reset() {
    home();
    list = owner = busy = null;
    dialog?.close();
    dialog = null;
  }
  reset();

  function enter(id, dayIndex = null, manage = false, prayer = false) {
    home();
    if (uuid.test(id)) {
      selected = id;
      index = dayIndex;
      section = manage ? "people" : prayer ? "prayer" : "reading";
    }
    view().showTogether();
  }

  function back() {
    if (!selected) return false;
    if (section !== "reading") section = "reading";
    else home(true);
    view().showTogether();
    return true;
  }

  function badge() {
    if (!allowed() || owner !== user()) return "";
    const count = list?.groups.filter(g => g.status === "invited").length;
    return count ? `<span class="rt-badge" aria-label="${count} invitations">${count}</span>` : "";
  }

  async function request(op, params = {}) {
    if (!allowed()) throw new Error("Check your connection and social profile.");
    const actor = user();
    const client = createSupabaseClient();
    if (!client) throw new Error("Reconnect to use Read Together.");
    const community = params.id === "community";
    const result = await client.rpc(community ? "bsb_community_wall" : "bsb_read_together", { request: { actor, op, ...params } });
    if (actor !== user() || !allowed()) throw new Error("Account or network changed. Please try again.");
    if (result.error) {
      const { code, message } = result.error;
      throw Object.assign(new Error(["42501", "P0001", "23514"].includes(code) ? message :
        community ? "Couldn’t open the community wall. Please try again." : "Couldn’t reach your reading group. Check your connection and try again."), { code });
    }
    if (!community && ["invite", "publish", "post_prayer", "answer_prayer", "prayer_note"].includes(op)) queueSocialPushDelivery();
    return result.data;
  }

  function redraw() {
    if (state.mode !== "plans") return;
    const active = document.activeElement;
    const typing = active?.matches("[data-rt-search], [data-rt-members]");
    const selector = active?.hasAttribute("data-rt-members") ? "[data-rt-members]" : "[data-rt-search]";
    const cursor = typing && [active.selectionStart, active.selectionEnd];
    const scroll = document.querySelector(".rt-friends")?.scrollTop;
    render();
    const friends = document.querySelector(".rt-friends");
    if (friends && scroll) friends.scrollTop = scroll;
    if (typing) {
      const input = document.querySelector(selector);
      input?.focus({ preventScroll: true });
      input?.setSelectionRange(...cursor);
    }
  }

  const onScreen = () => state.mode === "plans" && document.querySelector("[data-rt-view]");
  function poll() {
    clearTimeout(timer);
    if (onScreen() && allowed() && !document.hidden) {
      timer = setTimeout(() => {
        if (!onScreen() || document.hidden) return;
        if (dialog || busy || state.accountOpen || document.querySelector("dialog[open], .rt-options[open]")) poll();
        else refresh();
      }, 25000);
    }
  }

  async function refresh() {
    if (!allowed()) return;
    const ticket = ++revision;
    loading = true;
    const previous = selected ? room : list;
    let changed = !!error;
    try {
      const data = !selected ? await request("list", { token: invitation || null })
        : section === "prayer" ? await request("wall", { id: selected, filter: wallFilter, wallPage, rosterOnly: true })
        : await request("room", { id: selected, rosterOnly: section === "people", day: filterDay ? index + 1 : null, page });
      if (ticket !== revision) return;
      if (data.wall && wallPage && !data.wall.items.length) {
        wallPage = 0;
        return refresh();
      }
      changed ||= JSON.stringify(previous) !== JSON.stringify(data);
      error = null;
      if (selected) room = data;
      else {
        list = data;
        // A notification is a destination, never a membership credential.
        if (notification && onScreen()) {
          const target = notification;
          notification = null;
          if (target.group && data.groups.some(g => g.id === target.group && g.status === "joined")) {
            home();
            selected = target.group;
            section = target.section === "prayer" ? "prayer" : "reading";
            return view().showTogether();
          }
          if (target.group) showToast("Group unavailable. Check which account is signed in.");
          return view().showTogether();
        }
      }
    } catch (e) {
      if (ticket !== revision) return;
      if (e.code === "42501") room = list = null;
      changed ||= error !== e.message;
      error = e.message;
    } finally {
      if (ticket === revision) {
        loading = false;
        if (changed && state.mode === "plans") {
          if (onScreen() || document.querySelector(".rp-writing")) redraw();
          else {
            // Keep an active Discover carousel or plan form undisturbed.
            const tab = document.querySelector('[data-plan="tab"][data-id="together"]');
            if (tab) {
              tab.querySelector(".rt-badge")?.remove();
              tab.insertAdjacentHTML("beforeend", badge());
            }
          }
        }
        poll();
      }
    }
  }

  function gate() {
    const guest = !user();
    const suspended = state.socialConsent && !state.socialAccessAllowed && state.socialSafetyReady;
    const message = offline() ? "Reconnect to read together. Your own plans and journal are still available offline."
      : guest ? "Sign in to read with friends. Your progress, journal and prayers stay private."
      : suspended ? "Social access is suspended. Contact support@bigscreenbible.com for help."
      : state.socialProfileStatus === "loading" ? "Checking your social profile…"
      : "Open your Social Profile and accept the Community Standards to read with others.";
    return `<section class="rp-empty rp-glass">${icons.people}
      <h2>${invitation ? "You have a reading invitation" : "Read together"}</h2><p>${message}</p>
      ${offline() || suspended ? "" : button("account", guest ? "Sign in" : "Open profile", "", primary)}
      ${invitation ? button("dismiss", "Dismiss invitation") : ""}</section>`;
  }

  function library() {
    if (owner && owner !== user()) reset();
    const issue = error ? `<div class="rt-issue rp-row" role="alert">${esc(error)} ${button("refresh", "Try again")}</div>` : "";
    const content = !allowed() ? gate() : issue + (selected
      ? `<div class="rp-row rt-toolbar">${button("home", icons.arrowLeft + " Your groups", "", "rp-back")}
          ${button("refresh", "Refresh", "", tiny)}</div>` + (room ? dashboard() : "")
      : list ? groups() : "") + (!error && !(selected ? room : list) ? '<p role="status">Opening Read Together…</p>' : "");
    return `<div class="rt" data-rt-view ${selected && allowed() ? "data-rt-room" : ""}>${content}</div>`;
  }

  function pace(g) {
    return g.starts ? "Shared schedule · " + date(g.starts) : "At your own pace";
  }

  function inviteCard(g, link) {
    const plan = find(g.plan);
    if (!plan) return "";
    const member = list.groups.some(item => item.id === g.id && item.status === "joined");
    return `<section class="rp-glass rt-invitation rt-panel">
      <div class="rt-title"><span class="rp-cover">${view().art(plan)}</span>
        <div><span class="rp-eyebrow">${member ? "Already joined" : "Invitation"} · @${esc(g.username)}</span>
          <h2>${esc(g.name)}</h2><p>${plan.title} · ${pace(g)}</p></div></div>
      ${member ? "" : "<p>Members will see your social profile and anything you post. Your reading progress and journal stay private. Joining keeps your existing schedule or adds the plan to My Plans.</p>"}
      <div class="rp-controls">
        ${button(member ? "open" : link ? "accept" : "join", member ? "Open group" : "Join group", g.id, primary)}
        ${button(link ? "dismiss" : "decline", link ? "Dismiss" : "Decline", g.id)}
        ${!link ? button("report-invite", "Report", g.id, tiny) + button("block", "Block", g.host, tiny) : ""}
      </div></section>`;
  }

  function groups() {
    const invitations = list.groups.filter(g => g.status === "invited" && g.id !== list.preview?.id);
    const mine = list.groups.filter(g => g.status === "joined" && find(g.plan));
    const links = !invitation ? "" : list.preview ? inviteCard(list.preview, true) :
      `<div class="rp-glass rt-panel rp-row">This invitation has expired or is unavailable. ${button("dismiss", "Dismiss")}</div>`;
    return `${links}${invitations.map(g => inviteCard(g, false)).join("")}
      <div class="rp-row rt-toolbar"><h2>Read together</h2>
        <div class="rp-row">${button("refresh", "Refresh", "", tiny)}
          ${button("new", icons.plus + " New group", "", primary)}</div>
      </div>
      ${mine.length ? `<div class="rt-cards">${mine.map(g => {
        const plan = find(g.plan);
        return button("open", `<span class="rp-cover">${view().art(plan)}</span><span>
          <small>${g.host === user() ? "You host" : "Hosted by @" + esc(g.username)}</small>
          <strong>${esc(g.name)}</strong><span>${plan.title}</span><small>${pace(g)}</small></span>${icons.chevron}`, g.id, "rp-glass rt-card");
      }).join("")}</div>` : `<section class="rt-welcome rp-feature">
        ${view().art(catalog()[0])}<span class="rp-eyebrow">${icons.people} By invitation</span>
        <h2>Who will you read with?</h2>
        <p>Choose a plan for friends or family. Follow one schedule or read at your own pace. Share a reflection whenever you’d like.</p>
        ${button("browse", "Explore the plans " + icons.chevron, "", "rp-button")}
      </section>`}
      <p class="rp-hint">Members can see your profile and what you choose to post. Your progress, journal and personal prayer wall stay private.</p>`;
  }


  const participant = id => room.people.find(person => person.userId === id);
  const host = () => room.host === user();
  const readers = () => room.people.filter(person => person.status === "joined");

  function dashboard() {
    const plan = find(room.plan);
    if (!plan) return "<p>Update Big Screen Bible to open this plan.</p>";
    const p = personal(plan);
    const current = room.starts ? daysBetweenDateKeys(room.starts, localDateKey()) : p?.next?.index ?? 0;
    const today = Math.max(0, Math.min(plan.days.length - 1, current));
    if (!plan.days[index]) index = today;
    const members = readers();
    return `<header class="rt-head rp-row">
      <div><span class="rp-eyebrow">${plan.title}</span><h2 tabindex="-1">${esc(room.name)}</h2>
        <span class="rt-pace">${pace(room)}</span></div>
      <div class="rt-switch rt-sections">
        ${button("reading", icons.book + " Reading", "", "", `aria-pressed="${section === "reading"}"`)}
        ${button("prayer", icons.dove + " Prayer", "", "", `aria-pressed="${section === "prayer"}"`)}
        ${button("people", icons.people + " People · " + members.length, "", "", `aria-pressed="${section === "people"}"`)}
      </div></header>
      ${section === "prayer" ? window.BSBPrayerWall.group(room, wallFilter, wallPage, index) :
        `${section === "reading" ? milestone(plan, p) : ""}<div class="rt-grid">
          ${section === "people" ? roster(members) + (host() ? invitations() : groupInfo()) :
            reading(plan, p, current, today, members) + discussion()}
        </div>`}`;
  }

  function milestone(plan, p) {
    if (room.celebrated) return window.BSBPlansView.completion(plan, room, host());
    if (!host() || (!p?.complete && index !== plan.days.length - 1)) return "";
    return `<div class="rt-panel rp-glass rp-row pw-finish"><div><strong>Ready to celebrate together?</strong>
      <p class="rt-meta">Mark the end of your group’s reading. Everyone can keep reading at their own pace.</p></div>
      ${button("celebrate", icons.star + " Celebrate together")}</div>`;
  }

  function loadWall(filter = "all", number = 0) {
    if (section !== "prayer" || !selected) return;
    wallFilter = filter;
    wallPage = number;
    if (room) delete room.wall;
    refresh();
    redraw();
  }

  function reading(plan, p, current, today, members) {
    const day = plan.days[index];
    const label = !room.starts ? "Your reading" : current === index ? "Today’s reading"
      : date(dateKeyOffset(room.starts, index));
    return `<div class="rt-column">
      <section class="rt-reading rp-glass" tabindex="-1" aria-label="Day ${index + 1}">
        <div class="rt-art">${view().art(plan)}<span class="rp-eyebrow">${label}</span>
          <h2>${day.title || "Day " + (index + 1)}</h2></div>
        <div class="rt-panel">
          <div class="rp-row">
            <div class="rp-pager">
              ${button("day", icons.chevronLeft, index - 1, "", 'aria-label="Previous day"' + (index ? "" : " disabled"))}
              <select aria-label="Reading day" data-rt-day>${plan.days.map((d, i) =>
                `<option value="${i}" ${i === index ? "selected" : ""}>Day ${i + 1} of ${plan.days.length}</option>`).join("")}</select>
              ${button("day", icons.chevron, index + 1, "", 'aria-label="Next day"' + (index === plan.days.length - 1 ? " disabled" : ""))}
            </div>
            ${index !== today ? button("day", room.starts ? "Schedule" : "My day", today, tiny) : ""}
          </div>
          ${window.BSBVideos?.dayButton(plan, index) || ""}
          <div class="rt-chapters">${day.chapters.map(ref =>
            button("read", `<span class="rp-check ${p?.record.marks[ref] > 0 ? "is-read" : ""}">${p?.record.marks[ref] > 0 ? icons.done : ""}</span>${ref} ${icons.chevron}`, ref, "rt-chapter")
          ).join("")}</div>
          ${!p || p.record.paused || p.future ? `<p class="rt-meta">${!p ? "Preview only. Start your plan to track readings." :
            p.future ? "Your plan starts " + date(p.record.start) + "." : "Your plan is paused."}</p>${button("schedule", "My schedule " + icons.chevron, "", tiny)}` :
            button("reflect", icons.noteAdd + " Reflect &amp; pray", "", "rp-button rt-journal")}
          <p class="rt-meta">Your checkmarks and journal are private.</p>
        </div>
      </section>
      ${button("people", `<span class="rt-avatars">${members.slice(0, 4).map(person => socialProfileAvatarMarkup(person)).join("")}</span>
        ${host() ? "Invite & manage" : "Meet the group"} ${icons.chevron}`, "", "rt-person-link")}
    </div>`;
  }

  function identity(person, subtitle) {
    return `<div class="rt-identity">${socialProfileAvatarMarkup(person)}
      <div><strong>${esc(person.displayName || "@" + person.username)}${person.userId === user() ? " (you)" : ""}</strong>
        <small>${[person.displayName && "@" + esc(person.username), subtitle].filter(Boolean).join(" · ")}</small></div></div>`;
  }

  function options(actions, name) {
    return actions ? `<details class="rt-options"><summary aria-label="Options for ${esc(name)}">${icons.more}</summary>
      <div class="rp-glass">${actions}</div></details>` : "";
  }

  function message(post, authors) {
    const author = authors.get(post.author);
    if (!author) return "";
    const mine = author.userId === user();
    const timestamp = new Date(post.created).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    const menu = (mine || host() ? button("delete", mine ? "Delete" : "Remove", post.id) : "") +
      (mine ? "" : button("report", "Report", post.id) + button("block", "Block", post.author));
    return `<article class="rt-post${post.parent ? " rt-reply" : ""}">
      <div class="rp-row">${identity(author, timestamp)} ${options(menu, author.displayName || author.username)}</div>
      <p dir="auto">${esc(post.text)}</p>
      <div class="rt-actions">
        ${button(post.liked ? "unheart" : "heart", icons.heart + (post.hearts || ""), post.id, "rt-like",
          `aria-label="${post.liked ? "Remove heart" : "Give a heart"} · ${post.hearts}" aria-pressed="${post.liked}"`)}
        ${post.parent ? "" : button("reply", "Reply", post.id, tiny)}
      </div></article>`;
  }

  function discussion() {
    const authors = new Map(room.people.map(person => [person.userId, person]));
    const roots = [];
    const replies = new Map();
    for (const post of room.posts) {
      if (!post.parent) roots.push(post);
      else {
        if (!replies.has(post.parent)) replies.set(post.parent, []);
        replies.get(post.parent).push(post);
      }
    }
    const threads = roots.map(post => `<div class="rp-glass rt-panel rt-thread">
      ${button("passage", "Day " + post.day + " · " + find(room.plan).days[post.day - 1].chapters.join(", "), post.day - 1, "rt-ref")}
      ${message(post, authors)}
      ${(replies.get(post.id) || []).reverse().map(reply => message(reply, authors)).join("")}
    </div>`).join("");
    return `<section class="rt-column" aria-label="Shared reflections">
      <div class="rp-row"><h2>Reflections</h2>
        ${button("write", icons.plus + " Share for day " + (index + 1), "", primary)}</div>
      <div class="rt-switch">
        ${button("all", "All days", "", "", `aria-pressed="${!filterDay}"`)}
        ${button("filter", "Day " + (index + 1), "", "", `aria-pressed="${filterDay}"`)}
      </div>
      ${room.pending ? (error ? "" : '<p role="status">Loading reflections…</p>') : threads || `<div class="rt-blank rp-glass">${icons.people}<h2>Room to reflect</h2>
        <p>${filterDay ? "No one has shared for this day yet." : "What stood out to you in the reading?"}
        Write here for the group, or keep a private entry in Reflect &amp; pray.</p></div>`}
      ${page || room.more ? `<div class="rp-row">
        ${button("page", "Newer", page - 1, "rp-button", page ? "" : "disabled")}
        ${button("page", "Older", page + 1, "rp-button", room.more ? "" : "disabled")}</div>` : ""}
    </section>`;
  }

  const normalize = value => (value || "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().trim().replace(/\s+/g, " ");
  const matchesName = (person, query) => normalize(person.displayName).includes(query)
    || normalize("@" + person.username).includes(query);

  function memberRows() {
    const query = normalize(memberSearch);
    const matches = room.people.filter(person => matchesName(person, query));
    if (!matches.length) return '<p class="rt-meta" role="status">No people match your search.</p>';
    const count = Math.min(matches.length, memberLimit);
    return `${query || count < matches.length ? `<span class="rt-meta" role="status">Showing ${count} of ${matches.length}</span>` : ""}
      ${matches.slice(0, memberLimit).map(person => {
        const id = person.userId;
        const pending = person.status === "invited";
        const subtitle = id === room.host ? "Host" : pending ? "Invited" : "";
        const actions = id === user() ? "" :
          (host() ? button("remove", pending ? "Cancel invite" : "Remove", id) : "") +
          button("report-person", "Report", id) + button("block", "Block", id);
        return `<div class="rp-row rt-person">${identity(person, subtitle)}${options(actions, person.displayName || person.username)}</div>`;
      }).join("")}
      ${matches.length > memberLimit ? button("more-people", "Show more people", "", tiny) : ""}`;
  }

  function roster(members) {
    const reserved = room.people.length - members.length;
    return `<section class="rp-glass rt-panel">
      <div class="rp-row"><h2>People</h2>${host() ? button("resize", "Edit group size", "", tiny) : ""}</div>
      <p class="rt-meta">${members.length} of ${room.capacity} readers${reserved ? " · " + reserved + " reserved" : ""} · Hosted by @${esc(room.username)}</p>
      <input type="search" data-rt-members autocomplete="off" aria-label="Search group members" placeholder="Name or @username" value="${esc(memberSearch)}">
      <div class="rt-members">${memberRows()}</div>
      ${host() ? button("end", "End group", "", "rt-danger") : button("leave", "Leave group", "", "rt-danger")}
    </section>`;
  }

  function groupInfo() {
    return `<section class="rp-glass rt-panel rt-about"><h2>Reading with others</h2>
      <p>${room.starts ? "The group follows the same reading each day. Your own schedule can be different." : "Each reader can follow their own schedule."}</p>
      <p>Use Reflect &amp; pray to write privately. Only the text you post appears in this group, including for members who join later.</p>
      <p>Ask @${esc(room.username)} to invite someone. Use the menu beside a message or a name to report or block someone.</p>
      <a href="./terms/#community-standards" target="_blank" rel="noopener">Community Standards</a>
    </section>`;
  }

  function friendRows() {
    if (room.people.length >= room.capacity) return '<p class="rt-meta">All places are taken or reserved.</p>';
    const query = normalize(search);
    const existing = new Set(room.people.map(person => person.userId));
    const friends = gameChallengeFriends().filter(f => f.profile.username && !existing.has(f.userId));
    const matches = friends.filter(({ profile }) => matchesName(profile, query));
    return matches.map(({ userId, profile }) => `<div class="rt-person rp-row">${identity(profile)}
      ${button("invite", "Invite", userId)}</div>`).join("") ||
      `<p class="rt-meta">${friends.length ? "No friends match your search." : "No more friends to invite. You can share a link instead."}</p>`;
  }

  function invitations() {
    const active = room.token && Date.parse(room.expires) > Date.now();
    return `<div class="rt-column">
      <section class="rt-panel rp-glass"><h2>Invite friends</h2>
        <p class="rt-meta">Each invitation reserves a place for seven days. Friends can accept in Reading Plans → Together.</p>
        <input type="search" data-rt-search autocomplete="off" aria-label="Search friends" placeholder="Name or @username" value="${esc(search)}">
        <div class="rt-friends">${friendRows()}</div>
      </section>
      <section class="rt-panel rp-glass"><h2>Invite by link</h2>
        <p class="rt-meta">Anyone with the link or QR code can join and see past posts. Share it only with people you trust.</p>
        ${active ? `<div class="rt-link"><img data-rt-qr alt="Scan to join this reading group" width="164" height="164" hidden>
          <div><p>Expires ${new Date(room.expires).toLocaleString()}</p>
            <input aria-label="Invitation link" readonly value="${esc(inviteURL(room.token))}">
            <div class="rp-controls">${button("copy", icons.copy + " Copy")}
              ${navigator.share ? button("send", icons.share + " Share") : ""}</div></div></div>
          ${button("revoke", "Turn off link", "", "rt-danger")}` :
          `<div class="rp-controls">${button("link", icons.qrCode + " Create 7-day link")}</div>`}
      </section></div>`;
  }


  function modal(title, content, label, submit) {
    if (dialog || !allowed()) return;
    const actor = user();
    const el = document.createElement("dialog");
    dialog = el;
    el.className = "rt-dialog";
    el.setAttribute("aria-labelledby", "rtTitle");
    el.innerHTML = `<form class="rp-wrap rt">
      <h2 id="rtTitle">${title}</h2>${content}
      <p class="rt-issue" role="alert"></p>
      <div class="rp-controls">
        <button type="button" class="rp-button">Cancel</button>
        <button type="submit" class="rp-button rp-primary">${label}</button>
      </div></form>`;
    const form = el.querySelector("form");
    let sending = false;
    form.querySelector('button[type="button"]').onclick = () => el.close();
    el.addEventListener("keydown", e => e.stopPropagation());
    el.addEventListener("cancel", e => { if (sending) e.preventDefault(); });
    el.addEventListener("close", () => {
      el.remove();
      if (dialog === el) dialog = null;
    });
    form.onsubmit = async e => {
      e.preventDefault();
      if (sending || actor !== user() || !allowed()) return;
      sending = true;
      const fields = new FormData(form);
      form.querySelectorAll("button,input,select,textarea").forEach(item => item.disabled = true);
      try {
        const after = await submit(fields);
        if (dialog !== el || user() !== actor) return;
        el.close();
        after?.();
      } catch (err) {
        form.querySelector("[role=alert]").textContent = err.message;
      } finally {
        sending = false;
        form.querySelectorAll("button,input,select,textarea").forEach(item => item.disabled = false);
      }
    };
    document.body.append(el);
    view().enhanceChoices(form);
    el.showModal();
    return form;
  }

  function startGroup(group, manage) {
    const plan = find(group.plan);
    if (!personal(plan)) progress.save(plan, undefined, "start", group.starts || localDateKey());
    list = null;
    enter(group.id, null, manage);
  }

  function capacityField(value) {
    return `<label>Group size, including you<input name="capacity" type="number" inputmode="numeric"
      required min="2" max="100" value="${value}" aria-describedby="rtCapacityHint"></label>
      <p class="rt-meta" id="rtCapacityHint">Choose 2–100 readers. You can change this later.</p>`;
  }

  function resizeGroup() {
    const id = room.id;
    modal("Edit group size", `${capacityField(room.capacity)}
      <p class="rt-meta">Allow a place for each reader and pending invitation. Anyone with an active link can join if you open more places.</p>`,
    "Save size", async fields => {
      await request("resize", { id, capacity: Number(fields.get("capacity")) });
      return refresh;
    });
  }

  function create(id, next = false) {
    if (!allowed()) return enter(null);
    const starts = document.querySelector("[data-plan-start] input")?.value;
    const form = modal(next ? "Choose your next plan" : "Start a reading group", `
      ${next ? "<p>Your current group will stay open. Invite people to the next plan once you create its group.</p>" : ""}
      <label>Plan<select name="plan">${catalog().map(plan =>
        `<option value="${plan.id}" ${plan.id === id ? "selected" : ""}>${plan.title} · ${plan.days.length} days</option>`).join("")}</select></label>
      <label>Group name<input name="group" required maxlength="48" placeholder="Bible study friends" autocomplete="off" autofocus></label>
      ${capacityField(next ? room.capacity : 100)}
      <label>Reading pace<select name="pace"><option value="shared">Follow the same schedule</option>
        <option value="flexible">Everyone reads at their own pace</option></select></label>
      <label data-rt-start>Start date<input type="date" name="starts" required min="1000-01-01" max="9998-12-31"
        value="${starts || localDateKey()}"></label>
      <p class="rt-meta">Invite others after creating the group. This adds the plan to My Plans or keeps your existing schedule. Your progress and journal stay private.</p>`,
    "Create group", async fields => {
      const plan = fields.get("plan");
      const starts = fields.get("pace") === "shared" ? fields.get("starts") : null;
      const { id } = await request("create", { plan, starts, text: fields.get("group"), capacity: Number(fields.get("capacity")) });
      return () => startGroup({ id, plan, starts }, true);
    });
    if (!form) return;
    if (next) form.elements.group.value = room.name;
    form.elements.pace.onchange = () => {
      form.querySelector("[data-rt-start]").hidden = form.elements.pace.value === "flexible";
      form.elements.starts.disabled = form.elements.pace.value === "flexible";
      form.elements.starts.required = form.elements.pace.value === "shared";
    };
  }

  // The journal hands over only the selected reflection string. The editable
  // copy is deliberately separate from the autosaving private entry.
  function compose(targets, day, draft = "", reply = null) {
    if (!targets.length) return showToast("Join a group for this plan in Reading Plans → Together.");
    const recipient = reply && participant(reply.author);
    const title = reply ? "Reply to " + esc(recipient.displayName || recipient.username) : draft ? "Review your reflection" : "Share a reflection";
    const form = modal(title, `
      <p>${find(targets[0].plan).title} · Day ${day}</p>
      <label>Share with<select name="recipient" required>
        ${targets.length > 1 ? '<option value="">Choose a group</option>' : ""}
        ${targets.map(group => `<option value="${group.id}">${esc(group.name)} · @${esc(group.username)}</option>`).join("")}
      </select></label>
      <label>${reply ? "Your reply" : draft ? "Edit the copy to share" : "Your reflection"}
        <textarea name="message" dir="auto" autocomplete="off" rows="6" required maxlength="${reply ? 1000 : 6000}" autofocus></textarea></label>
      <p class="rt-meta">Current and future members can read this post. ${draft ? "This copy is separate from your journal. It doesn’t include your prayer." : "Leave out private details about others."}</p>`,
    reply ? "Post reply" : "Post to group", async fields => {
      const id = fields.get("recipient");
      await request("publish", { id, day, text: fields.get("message"), post: reply?.id });
      return () => {
        if (onScreen() && id === selected) {
          if (!reply) page = 0;
          refresh();
        }
        showToast(reply ? "Reply posted" : "Reflection shared");
      };
    });
    if (form) form.elements.message.value = draft;
  }

  async function share(plan, dayIndex, groupId, text) {
    if (!text?.trim() || !allowed()) return;
    const key = document.querySelector(".rp-paper")?.dataset.key;
    try {
      const data = await request("list");
      if (!key || document.querySelector(".rp-paper")?.dataset.key !== key || !document.querySelector('[data-journal="share"]')) return;
      const targets = data.groups.filter(g => g.status === "joined" && g.plan === plan.id && (!groupId || g.id === groupId));
      compose(targets, dayIndex + 1, text);
    } catch (e) {
      showToast(e.message);
    }
  }

  function confirmChange(action, id) {
    const group = room.id;
    const invited = action === "remove" && participant(id).status === "invited";
    const reply = action === "delete" && room.posts.find(p => p.id === id)?.parent;
    const [title, warning] = {
      remove: invited ? ["Cancel invitation", "This friend will need a new direct invitation to join."] :
        ["Remove reader", "This removes their posts, shared prayer requests and replies to them. They will need a new direct invitation to rejoin."],
      leave: ["Leave group", "Your posts, shared prayer requests, reactions and replies to your posts will be deleted."],
      end: ["End group", "All members, invitations, shared prayer requests and discussions will be permanently removed."],
      delete: reply ? ["Delete reply", "This removes the reply for everyone."] :
        ["Delete reflection", "This removes the shared post and all replies for everyone."],
      revoke: ["Turn off link", "The current link and QR code will stop working. Existing members will stay."],
    }[action];
    const subject = action === "remove" ? " · @" + esc(participant(id).username) : "";
    modal(title + "?", `<p><strong>${esc(room.name)}${subject}</strong></p><p>${warning} Private journals and progress stay unchanged.</p>`,
      title, async () => {
        await request(action, { id: group, target: action === "remove" ? id : undefined, post: action === "delete" ? id : undefined });
        if (action === "leave" || action === "end") return () => { list = null; enter(null); };
        return refresh;
      });
  }

  async function mutate(op, id) {
    if (busy) return;
    const ticket = revision;
    const pendingAction = busy = {};
    try {
      if (op === "join" || op === "accept") {
        const group = op === "accept" ? list.preview : list.groups.find(g => g.id === id);
        await request("join", { id, token: op === "accept" ? invitation : undefined });
        if (revision !== ticket) return;
        if (op === "accept") rememberInvite(null);
        startGroup(group, false);
        return;
      }
      const target = op === "decline" ? { id } : op === "invite" ? { id: selected, target: id }
        : op === "link" ? { id: selected } : { id: selected, post: id };
      await request(op, target);
      if (revision !== ticket) return;
      if (op === "invite") showToast("Invitation sent");
      await refresh();
    } catch (e) {
      if (revision !== ticket) return;
      showToast(e.message);
      if (e.code === "42501") refresh();
    } finally {
      if (busy === pendingAction) busy = null;
    }
  }

  function changeDay(next) {
    if (!find(room.plan).days[next]) return;
    index = next;
    if (filterDay) changePage(0, true);
    else redraw();
  }

  function changePage(number, filter) {
    page = number;
    filterDay = filter;
    // Never associate messages from the previous filter with the new day.
    room = { ...room, posts: [], more: false, pending: true };
    refresh();
    redraw();
  }

  async function shareInvite(copy) {
    if (!room.token || Date.parse(room.expires) <= Date.now()) return refresh();
    const url = inviteURL(room.token);
    try {
      if (!copy) return await navigator.share({ title: "Read together on Big Screen Bible", url });
      await navigator.clipboard.writeText(url);
      showToast("Invitation link copied");
    } catch (err) {
      if (err.name !== "AbortError") {
        document.querySelector(".rt-link input")?.select();
        showToast("Select and copy the invitation link.");
      }
    }
  }

  function click(e) {
    const el = e.target.closest("[data-together]");
    if (!el || el.disabled) return;
    const { together: action, id } = el.dataset;
    const menu = el.closest("details");
    if (menu) menu.open = false;
    if (action === "account") {
      if (!user()) return toggleAccountMenu(true);
      state.socialProfileOpen = state.accountOpen = true;
      setSocialConnectionsOpen(false);
      return renderPreservingReaderScroll();
    }
    if (action === "dismiss") {
      rememberInvite(null);
      list = null;
      return enter(null);
    }
    if (action === "new") return create(id);
    if (!allowed() || owner !== user()) return redraw();
    if (action === "browse") return document.querySelector('[data-plan="tab"][data-id="discover"]').click();
    if (action === "refresh") return refresh();
    if (action === "home") { list = null; return enter(null); }
    if (action === "open") {
      if (list.preview?.id === id) rememberInvite(null);
      return enter(id);
    }
    if (action === "block") return openSocialSafetyDialog("block", id, el);
    if (action === "report-invite") {
      const group = list.groups.find(g => g.id === id);
      return openSocialSafetyDialog("report", group.host, el, "Reading invitation · " + group.name + " · " + group.id);
    }
    if (["accept", "join", "decline", "invite", "link", "heart", "unheart"].includes(action)) return mutate(action, id);
    if (!room) return;
    const plan = find(room.plan);
    if (["people", "reading", "prayer"].includes(action)) {
      section = action;
      if (section === "prayer") {
        filterDay = false;
        page = 0;
        return loadWall();
      }
      if (section === "reading" && room.pending) return changePage(page, filterDay);
      if (loading) refresh();
      return redraw();
    }
    if (action === "resize" && host()) return resizeGroup();
    if (action === "more-people") {
      memberLimit += rosterPageSize;
      const rows = el.closest(".rt-members");
      rows.innerHTML = memberRows();
      rows.querySelectorAll(".rt-person")[memberLimit - rosterPageSize]?.querySelector("summary")?.focus();
      return;
    }
    if (action === "celebrate") {
      const id = selected;
      return modal("Celebrate together?", `<p>Show a completion card to everyone in ${esc(room.name)}. This won’t mark anyone’s chapters read or reveal private progress. The card will stay in this group.</p>`,
        "Celebrate", async () => { await request("celebrate", { id }); return refresh; });
    }
    if (action === "next-plan") return create(catalog().find(item => item.id !== plan.id).id, true);
    if (action === "final-reflection") return compose([room], plan.days.length);
    if (action === "read") return view().openReading(plan, index, id, selected);
    if (action === "schedule") return view().showDetails(plan, index);
    if (action === "reflect") {
      const p = personal(plan);
      if (!p) return redraw();
      return window.BSBJournalView.open(plan, p.record.run, index, null, "group", 0, "reflection", selected);
    }
    if (action === "day") return changeDay(+id);
    if (action === "passage") {
      if (index !== +id) changeDay(+id);
      const reading = document.querySelector(".rt-reading");
      reading?.focus({ preventScroll: true });
      reading?.scrollIntoView({ block: "nearest" });
      return;
    }
    if (action === "page") return changePage(+id, filterDay);
    if (action === "all" || action === "filter") return changePage(0, action === "filter");
    if (action === "send" || action === "copy") return shareInvite(action === "copy");
    if (["leave", "end", "remove", "delete", "revoke"].includes(action)) return confirmChange(action, id);
    if (action === "write") return compose([room], index + 1);
    const post = room.posts.find(item => item.id === id);
    if (action === "reply") return compose([room], post.day, "", post);
    if (action === "report" || action === "report-person") {
      const context = `Reading group · ${room.name} · ${selected}` + (post ? `\nDay ${post.day} · ${post.id}\n${post.text}` : "");
      return openSocialSafetyDialog("report", post?.author || id, el, context);
    }
  }


  function bind(root) {
    root.addEventListener("click", click);
    if (!allowed()) {
      if (owner) reset();
      return;
    }
    if (owner && owner !== user()) reset();
    owner = user();
    if (onScreen()) {
      root.addEventListener("keydown", event => {
        const menu = root.querySelector(".rt-options[open]");
        if (menu && event.key === "Escape") {
          event.stopPropagation();
          menu.open = false;
          menu.querySelector("summary").focus();
        }
      });
      const members = root.querySelector("[data-rt-members]");
      members?.addEventListener("input", () => {
        memberSearch = members.value;
        memberLimit = rosterPageSize;
        root.querySelector(".rt-members").innerHTML = memberRows();
      });
      const input = root.querySelector("[data-rt-search]");
      input?.addEventListener("input", () => {
        search = input.value;
        root.querySelector(".rt-friends").innerHTML = friendRows();
      });
      root.querySelector("[data-rt-day]")?.addEventListener("change", e => changeDay(+e.target.value));
      const image = root.querySelector("[data-rt-qr]");
      if (image && window.qrcode) {
        const code = window.qrcode(0, "M");
        code.addData(inviteURL(room.token));
        code.make();
        image.src = code.createDataURL(6, 24);
        image.hidden = false;
      }
      root.addEventListener("click", event => root.querySelectorAll(".rt-options[open]").forEach(menu => {
        if (!menu.contains(event.target)) menu.open = false;
      }));
      poll();
    }
    if (!loading && !error && !(selected ? room : list)) refresh();
  }

  window.addEventListener("hashchange", () => {
    if (!takeInvite()) return;
    reset();
    if (!document.querySelector(".rp-writing")) view().showTogether();
  });
  window.addEventListener("online", () => {
    if (onScreen()) { error = null; redraw(); }
  });
  window.addEventListener("offline", () => {
    reset();
    if (onScreen()) redraw();
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && onScreen() && !dialog && !busy) refresh();
  });
  window.BSBPlanGroups = { library, bind, home, reset, back, enter, pending, location, badge, canShare, share, refresh,
    request, allowed, loadWall };
})();
