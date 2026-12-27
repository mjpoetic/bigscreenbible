// Personal notes share the journal's owner and sync rules. A group request
// has a different id and lifetime and is created only by an explicit post.
(() => {
  "use strict";
  const journal = window.BSBPlanJournal;
  const groups = () => window.BSBPlanGroups;
  const escape = value => escapeHtml(String(value ?? ""));
  const date = value => new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  const pageSize = 24;
  const colors = { lemon: "Lemon", sage: "Sage", sky: "Sky blue", peach: "Peach", lilac: "Lavender" };
  const shades = journal.shades;
  const tilts = [-2, 1.35, -1.25, 2.1, .7, -1.7, 1.8, -.6];
  const btn = (action, label, id = "", cls = "rp-button", attr = "") =>
    `<button type="button" class="${cls}" data-wall="${action}" data-id="${escape(id)}" ${attr}>${label}</button>`;
  const primary = "rp-button rp-primary";
  const name = person => person?.displayName || (person?.username ? "@" + person.username : "Group member");
  const byline = (ctx, item) => ctx.community ? (item.anonymous ? "Anonymous" : name(item.identity))
    : name(ctx.room?.people.find(person => person.userId === item.author));
  const mine = (ctx, item) => ctx.community ? item.mine : !ctx.room || item.author === ctx.owner;
  const canRemove = (ctx, item) => mine(ctx, item) || ctx.room.host === ctx.owner;
  const tint = shade => shades.includes(shade) ? shade : "lemon";
  const valid = ctx => !!ctx && !!board && ctx.owner === journal.owner() && (!ctx.room || groups().allowed())
    && state.mode === "plans" && ctx.room?.id === board?.room?.id;
  let board, sheet, placed, privateFilter = "all", privatePage = 0;

  let space = "personal", listing, loadError, loading, revision = 0, editor;
  let communityFilter = "all", communityPage = 0;
  const communityRoom = { id:"community", name:"the community" };
  const hubVisible = () => state.mode === "plans" && window.BSBPlansView.wallActive();
  function clearListing() {
    revision++;
    listing = loadError = loading = null;
  }

  function reset() {
    close();
    clearListing();
    space = "personal";
    communityFilter = "all";
    communityPage = 0;
    board = sheet = placed = null;
    privateFilter = "all";
    privatePage = 0;
  }

  const hubButton = (action,label,cls="rt-text") =>
    `<button type="button" class="${cls}" data-hub="${action}">${label}</button>`;

  function hub(data, privacy, resumeRef) {
    const owner = journal.owner();
    if (!groups().allowed() || listing?.owner !== owner && listing) clearListing();
    board = null;
    let body;
    if (space === "personal") body = personal(data,privacy,resumeRef);
    else if (!groups().allowed()) {
      const offline = window.bsbOffline?.active || navigator.onLine === false;
      const title = space === "groups" ? "Pray with your group" : "Pray with the community";
      const suspended = state.socialSafetyReady && !state.socialAccessAllowed && state.socialConsent;
      const hint = offline ? "Reconnect to see shared prayers. My Prayers is available offline."
        : suspended ? "Social access is suspended. Contact support@bigscreenbible.com for help."
        : !state.authUser ? "Sign in and set up a social profile to see shared prayers. Your own notes stay private."
        : "Open your Social Profile and accept the Community Standards to see shared prayers.";
      body = `<section class="rp-empty rp-glass">${icons.dove}<h2>${title}</h2><p>${hint}</p>
        ${offline || suspended ? "" : `<button class="rp-button rp-primary" type="button" data-together="account">${state.authUser ? "Open profile" : "Sign in"}</button>`}</section>`;
    } else if (loadError) {
      body = `<div class="rt-issue" role="alert">${escape(loadError)} ${hubButton("refresh","Try again")}</div>`;
    } else if (!listing) body = '<p role="status">Opening the prayer wall…</p>';
    else if (space === "groups") {
      body = `<section class="pw-groups"><div class="rp-row"><h2>Group prayer walls</h2>${hubButton("refresh","Refresh")}</div>
        <p>Only members of a group can read its shared requests.</p>
        <div class="rp-cards">${listing.groups.map(g=>`<button type="button" class="rp-glass rp-row" data-group-wall="${escape(g.id)}">
          ${icons.people}<span><strong>${escape(g.name)}</strong><small>${escape(window.BSBPlanCatalog().find(p=>p.id===g.plan)?.title)} · @${escape(g.username)}</small></span>${icons.chevron}</button>`).join("")}</div>
        <button type="button" data-plan="tab" data-id="together" class="rp-button">${listing.groups.length ? "Manage groups" : "Start or join a group"} ${icons.chevron}</button>
        </section>`;
    } else {
      board = {owner,room:communityRoom,community:true,...listing.wall,filter:communityFilter,page:communityPage};
      body = `<div class="rp-row pw-community-tools">${hubButton("hidden","Hidden readers")}${hubButton("refresh","Refresh")}</div>${wall(board)}`;
    }
    return `<section class="rt pw-hub" data-wall-hub>
      <div class="rp-row rp-heading">
        <h1 tabindex="-1">Prayer Wall <span class="rp-beta">Beta</span></h1>
        <nav class="rp-tabs rp-glass" aria-label="Prayer walls">
        ${[["personal","My Prayers",icons.dove],["groups","My Groups",icons.people],["community","Community",icons.compass]]
          .map(([key,label,icon])=>`<button type="button" data-hub="${key}" aria-pressed="${space===key}">${icon}<span>${label}</span></button>`).join("")}
        </nav>
      </div>${body}</section>`;
  }

  async function loadHub() {
    if (loading || listing || loadError || !groups().allowed() || space==="personal") return;
    const ticket = ++revision;
    const owner = journal.owner();
    loading = true;
    try {
      const result = space === "groups" ? await groups().request("list") :
        await groups().request("wall",{id:"community",filter:communityFilter,wallPage:communityPage});
      if (ticket !== revision || owner !== journal.owner()) return;
      if (space === "community" && communityPage && !result.items.length) {
        communityPage = 0;
        loading = false;
        return loadHub();
      }
      listing = space === "groups" ? {owner,groups:result.groups.filter(g=>g.status==="joined")} : {owner,wall:result};
    } catch (error) {
      if (ticket === revision) loadError = error.message;
    } finally {
      if (ticket === revision) {
        loading = false;
        if (hubVisible()) render();
      }
    }
  }

  async function hiddenReaders(ctx) {
    const hidden = await groups().request("hidden",{id:"community"});
    if (!valid(ctx) || sheet) return;
    panel(ctx,"Hidden readers",`<p>${hidden.length ? "You and these readers cannot see each other’s community posts. Names stay private." : "You haven’t hidden anyone on this wall."}</p>
      ${hidden.map((row,i)=>`<div class="rp-row"><span>Reader ${i+1} · Hidden ${escape(new Date(row.created).toLocaleString())}</span>
        ${btn("unhide","Unhide",row.key)}</div>`).join("")}`, async(action,key)=>{
        if (action !== "unhide") return;
        await groups().request("unhide",{id:"community",key});
        if (!valid(ctx)) return;
        close();
        change(ctx);
      });
  }

  function bindHub(root) {
    const area = root.querySelector("[data-wall-hub]");
    if (!area) return;
    loadHub();
    area.addEventListener("click",async e=>{
      const button = e.target.closest("[data-hub],[data-group-wall]");
      if (!button) return;
      if (button.dataset.groupWall) return groups().enter(button.dataset.groupWall,null,false,true);
      const action = button.dataset.hub;
      if (action === "hidden") {
        try { await hiddenReaders(board); } catch (err) { showToast(err.message); }
        return;
      }
      if (action !== "refresh") {
        space = action;
        communityFilter = "all";
        communityPage = 0;
      }
      clearListing();
      render();
      document.querySelector('[data-hub="'+action+'"]')?.focus({preventScroll:true});
    });
  }

  function anonymity() {
    return `<label class="pw-day"><input type="checkbox" name="anonymous" checked> Post anonymously</label>
      <p class="rt-meta">Anonymous hides your name from readers. Moderators can identify reported authors. Uncheck to show your social profile name.</p>`;
  }

  function communitySafety(ctx,target,action,ids) {
    if (action === "block") return confirm(ctx,"Hide this reader?",
      "You won’t see each other’s community posts or replies. You can undo this under Hidden readers. This only affects the community wall.",
      "Hide reader",()=>groups().request("hide",ids));
    const form = panel(ctx,"Report community post",`<p>Moderators can review the original post and the author’s identity. You can edit the excerpt below before sending.</p>
      <label>Reason<select name="reason" required>
        <option value="">Choose a reason</option><option value="harassment">Harassment or threats</option>
        <option value="hate">Hate</option><option value="sexual">Sexual or exploitative content</option>
        <option value="impersonation">Impersonation</option><option value="spam">Spam or scams</option>
        <option value="other">Other safety concern</option></select></label>
      <label>Details<textarea name="details" rows="4" maxlength="920"></textarea></label>${controls("Send report")}`,
      async(op,id,fields)=>{
        if (op !== "submit") return;
        await groups().request("report",{...ids,reason:fields.get("reason"),details:fields.get("details")});
        if (!valid(ctx)) return;
        close();
        showToast("Report sent for review.");
      });
    if (form) form.elements.details.value = target.text.slice(0,750);
  }

  function personalItem(id, entry) {
    const ref = journal.context(id);
    const at = entry.request.at;
    return { id, entry, text: entry.prayer.value, format:entry.prayer.format, created: entry.prayer.at, shade: entry.shade?.value || shades[at % shades.length],
      answered: entry.request.value === "answered" ? at : null, ref, day: ref ? ref.index + 1 : null };
  }

  function personal(data, privacy, resumeRef) {
    if (!data) return '<p role="alert">Your journal couldn’t be opened. Check your account and device storage.</p>';
    const all = Object.entries(data)
      .filter(([, entry]) => entry.request?.value && entry.prayer?.value.trim())
      .map(([key, entry]) => personalItem(key, entry))
      .sort((a,b) => journal.latest(b.entry) - journal.latest(a.entry));
    const answered = all.filter(item => item.answered).length;
    const filtered = all.filter(item => privateFilter === "all" || (privateFilter === "answered") === !!item.answered);
    privatePage = Math.min(privatePage, Math.max(0, Math.ceil(filtered.length / pageSize) - 1));
    board = { owner: journal.owner(), open: all.length - answered, answered, filter: privateFilter, page: privatePage,
      items: filtered.slice(privatePage * pageSize, (privatePage + 1) * pageSize) };
    return `<section class="rt pw-personal">
      <div class="rp-row pw-back">${resumeRef ? `<button class="rp-back" data-plan="resume-entry" type="button">${icons.arrowLeft} Back to ${escape(resumeRef)}</button>` :
        `<button class="rp-back" data-plan="tab" data-id="journal" type="button">${icons.note} Journal</button>`}${privacy}</div>
      ${wall(board)}</section>`;
  }

  function group(room, filter, page, index) {
    if (!room.wall) {
      board = null;
      return '<div class="pw-loading" role="status">Opening the prayer wall…</div>';
    }
    board = { owner: journal.owner(), room, ...room.wall, filter, page, day: index + 1 };
    return wall(board);
  }

  function wall(ctx) {
    const shared = !!ctx.room;
    const total = ctx.open + ctx.answered;
    const count = ctx.filter === "all" ? total : ctx[ctx.filter];
    const pages = Math.ceil(count / pageSize);
    const tiles = ctx.items.map((item, i) => sticky(ctx, item, i)).join("");
    const title = ctx.community ? "Community prayers" : shared ? "Prayer wall" : "My Prayer Wall";
    const hint = ctx.community ? "Visible to signed-in readers with a social profile. Share only what you have permission to post." : shared ? "Everyone in this group can read posted requests, including people who join later."
      : "Add a note here or mark a prayer as a request in your journal. Nothing is shared automatically.";
    return `<section class="pw" aria-label="${title}" data-wall-board>
      <div class="rp-row pw-heading"><div><h2 tabindex="-1">${title}</h2><p>${hint}</p></div>
        ${btn("new", icons.plus + (shared ? " Post a request" : " Add a note"), "", primary)}</div>
      ${total ? `<nav class="rt-switch pw-switch" aria-label="Filter prayers">
        ${[["all","All",total],["open","Requests",ctx.open],["answered","Answered",ctx.answered]]
          .map(([key,label,n]) => btn("filter", `${label} <span>${n}</span>`, key, "", `aria-pressed="${ctx.filter === key}"`)).join("")}</nav>` : ""}
      <div class="pw-board${tiles ? "" : " is-empty"}">
        ${tiles || empty(ctx, total)}
      </div>
      ${pages > 1 ? `<div class="rp-row pw-pages">
        ${btn("page", icons.chevronLeft + " Newer", ctx.page - 1, "rp-button", ctx.page ? "" : "disabled")}
        <span>${ctx.page + 1} / ${pages}</span>
        ${btn("page", "Older " + icons.chevron, ctx.page + 1, "rp-button", ctx.page + 1 < pages ? "" : "disabled")}</div>` : ""}
    </section>`;
  }

  function empty(ctx, total) {
    if (total) return `<div class="pw-blank"><h2>${ctx.filter === "answered" ? "No answered prayers yet" : "No open requests"}</h2>
      ${btn("filter", "Show all notes", "all")}</div>`;
    return `<div class="pw-blank">
      <div class="pw-stack" aria-hidden="true"><i></i><i></i><i>${icons.dove}</i></div>
      <div><h2>${ctx.room ? "What can we pray for?" : "What’s on your heart?"}</h2>
        <p>${ctx.room ? `Leave a request for ${ctx.community ? "the community" : "your group"}. Tap the dove on someone’s note after you’ve prayed.` :
          "Write a prayer on a sticky note. You can come back to it and mark it answered."}</p>
        ${btn("new", ctx.room ? "Write the first request" : "Write your first note", "", "rp-button")}</div>
      </div>`;
  }

  function prayed(ctx, item) {
    if (!ctx.room) return "";
    const count = item.count || 0;
    const label = item.prayed ? "Prayed" : "I prayed for you";
    const title = item.prayed ? "Undo “I prayed for you”" : "I prayed for you";
    const total = `${count} ${count === 1 ? "person" : "people"} prayed`;
    return mine(ctx,item) ? `<span class="pw-prayers">${icons.dove} ${count ? total : "Your request"}</span>` :
      btn("pray", `${icons.dove}<span>${label}</span><b>${count || ""}</b>`, item.id, "pw-pray",
        `aria-label="${title}. ${total}" aria-pressed="${item.prayed}" title="${title}"`);
  }

  function ribbon(item) {
    return item.answered ? `<span class="pw-ribbon">${icons.done} Answered</span>` : "";
  }

  function sticky(ctx, item, i) {
    const by = ctx.room ? (mine(ctx,item) ? "You" : byline(ctx,item)) : item.ref?.ref || "Personal";
    const foot = ctx.room ? item.replies ? `<span class="pw-replies">${item.replies} ${item.replies === 1 ? "message" : "messages"}</span>` : ""
      : `<span>${item.ref ? "Day " + item.day : "My note"}</span>`;
    return `<article class="pw-paper pw-sticky" data-shade="${tint(item.shade)}" data-note-id="${escape(item.id)}"
      style="--turn:${tilts[i % tilts.length]}deg;--tape:${tilts[(i + 3) % tilts.length] * 2}deg">
      ${btn("open", `<span class="pw-by"><strong dir="auto">${escape(by)}</strong>${ribbon(item)}</span>
        <span class="pw-ink" dir="auto">${window.BSBPaper.ink(item.text,item.format)}</span>
        <span class="pw-caption"><span>${date(item.created)}</span>${foot}</span>`, item.id, "pw-preview")}
      ${ctx.room ? `<div class="pw-foot">${prayed(ctx,item)}${btn("open", icons.chevron, item.id, "pw-expand", 'aria-label="Open prayer and messages"')}</div>` : ""}
    </article>`;
  }

  function change(ctx, filter = ctx.filter, page = 0, newId = null) {
    if (!valid(ctx)) return;
    placed = newId;
    if (ctx.community) {
      communityFilter = filter;
      communityPage = page;
      clearListing();
      return render();
    }
    if (ctx.room) return groups().loadWall(filter, page);
    privatePage = page;
    privateFilter = filter;
    render();
  }

  function save(ctx, item, field, value) {
    const saved = journal.save(ctx.owner, item.id, field, value, item.entry);
    if (saved.error) throw new Error(saved.error);
  }

  function close() {
    editor?.destroy();
    editor = null;
    if (!sheet) return;
    const el = sheet;
    sheet = null;
    el.close();
    el.remove();
  }

  // The dialog is outside the re-rendered library. A sync or a background
  // refresh cannot overwrite a reader's draft or silently change its audience.
  function panel(ctx, title, html, handler) {
    if (!valid(ctx)) return;
    if (!sheet) {
      const el = document.createElement("dialog");
      sheet = el;
      el.className = "rt-dialog pw-dialog";
      el.setAttribute("aria-labelledby", "pw-title");
      el.addEventListener("keydown", e => e.stopPropagation());
      el.addEventListener("cancel", e => { if (el.hasAttribute("aria-busy")) e.preventDefault(); });
      el.addEventListener("close", () => {
        if (sheet === el) { editor?.destroy(); editor = sheet = null; }
        el.remove();
      });
      document.body.append(el);
    }
    const el = sheet;
    el.innerHTML = `<form class="rp-wrap rt pw-form">
      <div class="rp-row"><h2 id="pw-title" tabindex="-1">${escape(title)}</h2>
        ${btn("close",icons.clear,"","pw-close",'aria-label="Close"')}</div>
      ${html}<p class="rt-issue" role="alert"></p></form>`;
    const form = el.querySelector("form");
    window.BSBPlansView.enhanceChoices(form);
    let sending = false;
    const act = async (action, id, opener) => {
      if (sending || !valid(ctx)) return;
      if (action === "close") return close();
      sending = true;
      el.setAttribute("aria-busy","true");
      const fields = new FormData(form);
      const controls = [...form.querySelectorAll("button,textarea,select,input")].filter(control => !control.disabled);
      controls.forEach(control => control.disabled = true);
      const writing = editor?.view;
      writing?.setProps({editable: () => false});
      try {
        await handler(action, id, fields, opener);
      } catch (e) {
        form.querySelector('[role="alert"]').textContent = e.message;
      } finally {
        controls.forEach(control => control.disabled = false);
        if (writing && writing === editor?.view) writing.setProps({editable: () => true});
        el.removeAttribute("aria-busy");
      }
    };
    form.onsubmit = e => { e.preventDefault(); act("submit"); };
    form.onclick = e => {
      const button = e.target.closest("[data-wall]");
      if (button) act(button.dataset.wall, button.dataset.id, button);
    };
    if (!el.open) el.showModal();
    el.scrollTop = 0;
    (form.querySelector("[autofocus]") || form.querySelector("h2")).focus({ preventScroll: true });
    return form;
  }

  const submit = label => `<button type="submit" class="rp-button rp-primary">${label}</button>`;
  const controls = label => `<div class="rp-controls">${btn("close","Cancel")}${submit(label)}</div>`;
  const noteField = (label, required = true) => `<label>${label}
    <textarea name="message" dir="auto" autocomplete="off" rows="3" maxlength="1000" ${required ? "required" : ""}></textarea></label>`;

  function compose(ctx, item, targets) {
    const community = ctx.community || targets === "community";
    const sharing = !!(ctx.room || targets);
    const initial = tint(item?.shade || shades[(ctx.open + ctx.answered) % shades.length]);
    const title = targets ? "Review your request" : ctx.room ? "Post a prayer request" : item ? "Edit note" : "Add a prayer";
    const audience = targets || (ctx.room && [ctx.room]);
    const action = community ? "Post to community" : sharing ? "Post to group" : item ? "Save changes" : "Add to my wall";
    const form = panel(ctx, title, `
      ${sharing && !community ? `<label>Share with<select name="group" required>
        ${audience.length > 1 ? '<option value="">Choose a group</option>' : ""}
        ${audience.map(g => `<option value="${g.id}">${escape(g.name)} · @${escape(g.username)}</option>`).join("")}
      </select></label>` : ""}
      <div class="pw-paper pw-draft" data-shade="${initial}">
        <strong>${targets ? "Edit the copy to post" : sharing ? "Prayer request" : "My prayer"}</strong>
        ${window.BSBPaper.markup("Prayer request","Please pray for…",true)}
      </div>
      <fieldset class="pw-swatches"><legend>Note color</legend>${shades.map(shade =>
        `<label title="${colors[shade]}" data-shade="${shade}"><input type="radio" name="shade" aria-label="${colors[shade]}" value="${shade}" ${shade === initial ? "checked" : ""}><span>${icons.done}</span></label>`).join("")}
      </fieldset>
      ${community ? anonymity() : ctx.room ? `<label class="pw-day"><input type="checkbox" name="day" value="${ctx.day}"> Link to day ${ctx.day}</label>` : ""}
      <p class="rt-meta">${community ? "This sends a separate copy to all eligible community readers. Leave out identifying details, including those about others." :
        sharing ? "Current and future members of the selected group can read this request." +
        (targets ? " This copy is separate. Editing or deleting the original won’t change it." : " Leave out private details about others.") :
        ctx.owner === "guest" ? "Other guests using this device can see your note." : "Private · Only on My Prayer Wall."}</p>
      ${controls(action)}`, async (action, id, fields) => {
      if (action !== "submit") return;
      const {text,format} = editor.note();
      const shade = fields.get("shade");
      if (!text) throw new Error("Write a request before saving.");
      if (!sharing) {
        const entry = item || { id: "wall:" + crypto.randomUUID() };
        save(ctx, entry, "note", {text, shade, format});
        close();
        change(ctx, item ? ctx.filter : "all", 0, entry.id);
        return;
      }
      if (community) {
        const result = await groups().request("post_prayer", {id:"community",audience:"community",
          anonymous:fields.has("anonymous"),shade,text,format});
        if (!valid(ctx)) return;
        close();
        if (ctx.community) change(ctx,"all",0,result.id);
        else showToast("A copy was posted to the community wall.");
        return;
      }
      const recipient = fields.get("group");
      if (!audience.some(g => g.id === recipient)) throw new Error("Choose a group.");
      const day = targets ? item.day : Number(fields.get("day")) || null;
      const result = await groups().request("post_prayer", { id: recipient, day, shade, text, format });
      if (!valid(ctx)) return;
      close();
      if (ctx.room) change(ctx, "all", 0, result.id);
      else showToast("A copy was posted to the group’s prayer wall.");
    });
    if (!form) return;
    editor = window.BSBPaper.mount(form,{value:item?.text || "",format:item?.format});
    editor.view.focus();
    form.querySelector(".pw-swatches").onchange = () => {
      form.querySelector(".pw-paper").dataset.shade = tint(form.elements.shade.value);
    };
  }

  function confirm(ctx, title, note, label, callback, optionalUpdate = false) {
    panel(ctx, title, `<p>${escape(note)}</p>${optionalUpdate ? noteField("Share an update (optional)", false) : ""}${controls(label)}`,
      async (action, id, fields) => {
        if (action !== "submit") return;
        await callback(fields.get("message")?.trim());
        if (!valid(ctx)) return;
        close();
        change(ctx, ctx.filter, ctx.page);
      });
  }

  async function share(ctx, item) {
    const { groups: all } = await groups().request("list");
    const targets = all.filter(g => g.status === "joined" && (!item.ref || item.ref.plan.id === g.plan));
    if (!valid(ctx) || !sheet?.open) return;
    if (!targets.length) throw new Error(item.ref ? "Join a group for this reading plan first." : "Join a reading group in Together first.");
    compose(ctx, item, targets);
  }

  function personalActions(ctx, item, action) {
    const linked = !!item.ref;
    if (action === "share") return share(ctx, item);
    if (action === "community-copy") return compose(ctx,item,"community");
    if (action === "edit") {
      if (!linked) return compose(ctx, item);
      const {plan, run, index, ref} = item.ref;
      close();
      return window.BSBJournalView.open(plan, run, index, ref, "journal", 0, "prayer");
    }
    if (action === "remove") {
      return confirm(ctx, linked ? "Take this note off your wall?" : "Delete this prayer?",
        (linked ? "Your original journal entry will stay." : "This deletes your personal note.") +
        " Copies you posted to groups or the community will stay.", linked ? "Remove from wall" : "Delete note",
        () => save(ctx,item,linked ? "request" : "delete",""));
    }
    if (action === "status") {
      save(ctx,item,"request",item.answered ? "open" : "answered");
      close();
      change(ctx);
      showToast(item.answered ? "Moved back to requests" : "Marked answered on your wall");
    }
  }

  async function pray(ctx, item) {
    if (item.busy || mine(ctx,item)) return;
    item.busy = true;
    try {
      const result = await groups().request(item.prayed ? "unpray" : "prayed", {id:ctx.room.id, prayer:item.id});
      if (!valid(ctx)) return;
      Object.assign(item, result);
      const tile = board.items.find(entry => entry.id === item.id);
      if (tile) Object.assign(tile, result);
      document.querySelectorAll('[data-wall="pray"]').forEach(button => {
        if (button.dataset.id !== item.id) return;
        const focused = document.activeElement === button;
        const wrap = button.parentElement;
        button.outerHTML = prayed(ctx, item);
        const next = wrap.querySelector('[data-wall="pray"]');
        if (item.prayed) next.classList.add("pw-blessing");
        if (focused) next.focus({preventScroll:true});
      });
    } finally { item.busy = false; }
  }

  function safety(ctx, item) {
    return `<div class="pw-safety">
      ${canRemove(ctx,item) ? btn("remove", "Remove", item.id, "rt-danger") : ""}
      ${!mine(ctx,item) ? btn("report", "Report", item.id, "rt-text") + btn("block", ctx.community ? "Hide reader" : "Block", item.id, "rt-text") : ""}
    </div>`;
  }

  function thread(ctx, item) {
    const own = mine(ctx,item);
    return `<div class="pw-thread">
      ${(item.notes || []).map(reply => `<article>
        <strong>${escape(byline(ctx,reply))}${(ctx.community ? reply.update : reply.author === item.author) ? " · Update" : ""}</strong>
        <small>${date(reply.created)}</small><p dir="auto">${escape(reply.text)}</p>${safety(ctx,reply)}</article>`).join("")}
      ${noteField(own ? "Share an update" : "Leave encouragement")}
      ${ctx.community && !own ? anonymity() : ""}
      <p class="rt-meta">Visible to everyone in ${escape(ctx.room.name)}.${ctx.community && own ? " Your update keeps the same byline." : ""}</p>
      <div class="rp-controls">${submit(own ? "Post update" : "Post encouragement")}</div>
    </div>`;
  }

  async function groupActions(ctx, item, action, id, fields) {
    const ids = { id: ctx.room.id, prayer: item.id };
    const target = id && id !== item.id ? item.notes?.find(reply => reply.id === id) : item;
    if (ctx.community) ids.audience = "community";
    if (action === "pray") return pray(ctx, item);
    if (ctx.community && target && (action === "report" || action === "block")) {
      return communitySafety(ctx,target,action,{...ids,note:target===item ? undefined : id});
    }
    if ((action === "report" || action === "block") && target) {
      const context = `Reading group · ${ctx.room.name} · ${ctx.room.id}\nPrayer wall · ${target.id}\n${target.text}`;
      close();
      return openSocialSafetyDialog(action, target.author, document.activeElement, action === "report" ? context : "");
    }
    if (action === "remove" && target && canRemove(ctx,target)) {
      const reply = target !== item;
      return confirm(ctx, reply ? "Remove this message?" : "Remove this request?",
        reply ? "This removes the message for everyone on this wall." :
          "The request, its updates and all encouragement will be removed for everyone. Private notes will stay.",
        "Remove", () => groups().request(reply ? "remove_prayer_note" : "remove_prayer", { ...ids, note: reply ? id : undefined }));
    }
    if (action === "status" && mine(ctx,item)) {
      return confirm(ctx, item.answered ? "Reopen this request?" : "Mark this prayer answered?",
        "Everyone in " + ctx.room.name + " will see the change. Your private notes won’t change.",
        item.answered ? "Reopen" : "Mark answered",
        text => groups().request(item.answered ? "reopen_prayer" : "answer_prayer", { ...ids, text }), !item.answered);
    }
    if (action !== "submit") return;
    const text = fields.get("message").trim();
    if (!text) throw new Error("Write a message first.");
    await groups().request("prayer_note", { ...ids, text, ...(ctx.community ? {anonymous:fields.has("anonymous")} : {}) });
    if (!valid(ctx)) return;
    close();
    change(ctx,ctx.filter,ctx.page);
    showToast(mine(ctx,item) ? "Update posted" : "Encouragement posted");
  }

  async function detail(ctx, item) {
    if (ctx.room) {
      const boardAtOpen = board;
      item = await groups().request("prayer_detail", { id: ctx.room.id, prayer:item.id });
      if (board !== boardAtOpen || !valid(ctx) || sheet || !document.querySelector("[data-wall-board]")) return;
    }
    const own = mine(ctx,item);
    const by = ctx.room ? byline(ctx,item) : item.ref?.ref || "Personal prayer";
    panel(ctx, ctx.community ? "Community prayer" : ctx.room ? "Group prayer" : "My prayer", `
      <article class="pw-paper pw-expanded" data-shade="${tint(item.shade)}">
        <div class="pw-by"><strong>${escape(by)}</strong>${ribbon(item)}</div>
        <p class="pw-ink" dir="auto">${window.BSBPaper.ink(item.text,item.format)}</p>
        <div class="pw-caption">${date(item.created)}${item.day ? " · Day " + item.day : ""}</div>
      </article>
      ${item.answered ? `<p class="rt-meta">Answered ${date(item.answered)}</p>` : ""}
      ${ctx.room ? `<div class="rp-row">${prayed(ctx,item)}${safety(ctx,item)}</div>` : ""}
      ${own ? `<div class="rp-controls pw-manage">
        ${btn("status",item.answered ? "Reopen request" : icons.done + " Mark answered")}
        ${!ctx.room ? btn("edit",item.ref ? "Open journal" : "Edit note") : ""}
      </div>` : ""}
      ${ctx.room ? thread(ctx,item) : `<div class="rp-row pw-personal-buttons">
        ${groups().allowed() && !item.answered ? btn("share", icons.people + " Share with a group…", "", "rt-text") + btn("community-copy", icons.dove + " Share with community…", "", "rt-text") : ""}
        ${btn("remove",item.ref ? "Remove from wall" : "Delete note","","rt-danger")}</div>`}`,
      (action,id,fields) => ctx.room ? groupActions(ctx,item,action,id,fields) : personalActions(ctx,item,action));
  }

  function bind(root) {
    bindHub(root);
    const el = root.querySelector("[data-wall-board]");
    if (!el || !board) {
      close();
      board = null;
      return;
    }
    const ctx = board;
    if (placed) {
      const tile = [...el.querySelectorAll("[data-note-id]")].find(node => node.dataset.noteId === placed);
      tile?.classList.add("pw-placed");
      tile?.scrollIntoView({block:"nearest"});
      placed = null;
    }
    el.addEventListener("click", async event => {
      const button = event.target.closest("[data-wall]");
      if (!button || !valid(ctx)) return;
      const {wall: action,id} = button.dataset;
      try {
        if (action === "new") return compose(ctx);
        if (action === "filter") return change(ctx, id);
        if (action === "page") return change(ctx, ctx.filter, +id);
        const item = ctx.items.find(entry => entry.id === id);
        if (!item) return;
        if (action === "open") await detail(ctx,item);
        if (action === "pray") await pray(ctx,item);
      } catch (e) {
        showToast(e.message);
        if (e.code === "42501") groups().refresh();
      }
    });
  }

  for (const event of ["offline","online"]) window.addEventListener(event,()=>{
    clearListing();
    if (hubVisible() && space !== "personal") render();
  });
  window.BSBPrayerWall = {group, bind, reset, hub};
})();
