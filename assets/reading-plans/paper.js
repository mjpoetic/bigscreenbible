// The same restricted document model powers both private writing and sticky notes.
// Text is always stored separately from formatting. Font and size belong to the reader.
(() => {
  "use strict";
  const {Schema, EditorState, EditorView, Plugin, keymap, baseKeymap, toggleMark, undo, redo, history} = BSBPaperEngine;
  const journal = window.BSBPlanJournal;
  const tags = ["strong", "em", "u", "mark"];
  const schema = new Schema({
    nodes: {
      doc: {content:"paragraph+"},
      paragraph: {
        group:"block", content:"text*",
        attrs:{align:{default:0},indent:{default:0},list:{default:0}},
        parseDOM:[{tag:"p"}, {tag:"div"}],
        toDOM:node => ["p", {"data-align":node.attrs.align,"data-indent":node.attrs.indent,
          "data-list":node.attrs.list, dir:"auto"}, 0]
      },
      text: {group:"inline"}
    },
    marks: Object.fromEntries(tags.map(tag => [tag,{parseDOM:[{tag}],toDOM:()=>[tag,0]}]))
  });

  function unpack(value, format) {
    const safe = journal.formatting(value,format);
    const lines = new Map((safe?.lines || []).map(([i,align,indent,list]) => [i,{align,indent,list}]));
    const spans = safe?.spans || [];
    let offset = 0, i = 0;
    return schema.node("doc",null,value.split("\n").map((line,index) => {
      const children = [];
      const end = offset + line.length;
      while (offset < end) {
        while (i < spans.length && spans[i][1] <= offset) i++;
        const [a,b,bits] = spans[i] || [end,end,0];
        const next = Math.min(end,offset < a ? a : b);
        const marks = offset < a ? [] : tags.filter((_,j)=>bits & (1 << j)).map(tag=>schema.mark(tag));
        children.push(schema.text(value.slice(offset,next),marks));
        offset = next;
      }
      offset++;
      return schema.node("paragraph",lines.get(index),children);
    }));
  }

  function pack(doc) {
    const lines = [], spans = [];
    let value = "";
    doc.forEach((p,_,index)=>{
      if (index) value += "\n";
      const {align,indent,list} = p.attrs;
      if (align || indent || list) lines.push([index,align,indent,list]);
      p.forEach(t=>{
        const bits = t.marks.reduce((mask,m)=>mask | (1 << tags.indexOf(m.type.name)),0);
        if (bits) spans.push([value.length,value.length + t.text.length,bits]);
        value += t.text;
      });
    });
    return {value,format:journal.formatting(value,{spans,lines})};
  }

  // Sticky notes allow emphasis. Rebase offsets after trimming the reviewed text.
  function note(doc) {
    const {value,format} = pack(doc);
    const text = value.trim();
    const start = value.length - value.trimStart().length;
    const spans = format?.spans?.map(([a,b,bits])=>[Math.max(0,a-start),Math.min(text.length,b-start),bits]);
    return {text,format:journal.formatting(text,{spans})};
  }

  function ink(value, format) {
    let out = "", pos = 0;
    for (const [a,b,bits] of journal.formatting(value,format)?.spans || []) {
      let chunk = escapeHtml(value.slice(a,b));
      tags.forEach((tag,i)=>{ if (bits & (1<<i)) chunk = "<"+tag+">"+chunk+"</"+tag+">"; });
      out += escapeHtml(value.slice(pos,a)) + chunk;
      pos = b;
    }
    return out + escapeHtml(value.slice(pos));
  }

  const choices = {
    patrick:["Patrick Hand",'"Patrick Hand", cursive'],
    kalam:["Kalam",'"Kalam", cursive'],
    caveat:["Caveat",'"Caveat", cursive'],
    serif:["Classic serif","Georgia, serif"],
    plain:["Site font","var(--ui-font,system-ui,sans-serif)"],
    custom:["Device or Google font…",'"Patrick Hand", cursive']
  };
  const familyPattern = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,63}$/u;
  const prefKey = () => "lw_plan_paper:" + encodeURIComponent(journal.owner() || "guest");
  function preferences() {
    let raw;
    try { raw = JSON.parse(localStorage.getItem(prefKey())); } catch {}
    return {font:Object.hasOwn(choices,raw?.font) ? raw.font : "patrick",
      size:[18,21,24,28,32].includes(raw?.size) ? raw.size : 24,
      family:typeof raw?.family === "string" && familyPattern.test(raw.family) ? raw.family : ""};
  }
  function applyFont() {
    const {font,size,family} = preferences();
    const custom = font === "custom" && family;
    const style = document.documentElement.style;
    style.setProperty("--journal-font", (custom ? cssFontFamily(family) + ", " : "") + choices[font][1]);
    style.setProperty("--journal-size",size+"px");
    const link = document.getElementById("journalCustomFont");
    if (link && link.dataset.family !== custom) link.remove();
    if (!custom || link?.dataset.family === custom || window.bsbOffline?.active || navigator.onLine === false) return;
    const sheet = document.createElement("link");
    sheet.rel = "stylesheet";
    sheet.href = customGoogleFontUrl(family);
    sheet.id = "journalCustomFont";
    sheet.dataset.family = family;
    sheet.onerror = () => {
      if (sheet.isConnected) {
        sheet.remove();
        showToast("Google font unavailable. Using an installed font or Patrick Hand.");
      }
    };
    document.head.append(sheet);
  }
  const commands = [
    ["bold","Bold","<b>B</b>"],["italic","Italic","<i>I</i>"],["underline","Underline","<u>U</u>"],
    ["highlight","Highlight","<mark>H</mark>"],["undo","Undo","↶"],["redo","Redo","↷"],
    ["bullets","Bulleted list","• ≡"],["numbers","Numbered list","1. ≡"],
    ["less","Decrease indent","⇤"],["more","Increase indent","⇥"],
    ["left","Align left","M3 5h18M3 10h11M3 15h18M3 20h11"],
    ["center","Center","M3 5h18M7 10h10M3 15h18M7 20h10"],
    ["right","Align right","M3 5h18M10 10h11M3 15h18M10 20h11"]
  ];
  function markup(label, placeholder, sticky=false) {
    const {font,size,family} = preferences();
    const prefix = sticky ? "pw" : "rp";
    const face = Object.entries(choices).map(([value,[label]])=>({value,label}));
    const pick = (key,value,options,label) => settingsChoiceMarkup(prefix+key,value,options,{label});
    return `<div class="paper-editor${sticky ? " paper-note" : ""}">
      <details class="paper-tools">
        <summary>${icons.note}<span>Formatting</span>${icons.chevron}</summary>
        <div class="paper-row" role="group" aria-label="Format writing">
          ${commands.slice(0,sticky ? 6 : commands.length).map(([name,title,icon]) =>
            `<button type="button" data-format="${name}" title="${title}" aria-label="${title}">${icon.startsWith("M") ?
              `<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="${icon}"/></svg>` : icon}</button>`).join("")}
        </div>
        <div class="paper-faces">
          ${pick("Hand",font,face,"Handwriting")}
          ${pick("Size",String(size),[18,21,24,28,32].map(n=>({value:String(n),label:n+" px"})),"Writing size")}
        </div>
        <div class="paper-custom" ${font === "custom" ? "" : "hidden"}>
          <input type="text" aria-label="Custom handwriting family" maxlength="64" value="${escapeHtml(family)}" placeholder="Font family">
          <button type="button" class="rp-button" data-apply-font>Apply</button>
          <small>Use an installed family or load it from Google Fonts online. Available offline if installed.</small>
        </div>
        <small>Applies to your journal and prayer walls on this device.</small>
      </details>
      <div class="paper-lines"><div data-paper-mount data-label="${escapeHtml(label)}" data-placeholder="${escapeHtml(placeholder)}"></div></div>
      <small role="status" class="paper-warning"></small>
    </div>`;
  }

  function block(attr, change) {
    return ({tr,doc,selection:{from,to}},dispatch)=>{
      doc.nodesBetween(from,to,(node,pos)=>{
        if (node.type !== schema.nodes.paragraph) return;
        tr.setNodeMarkup(pos,null,{...node.attrs,[attr]:change(node.attrs[attr])});
      });
      if (!tr.docChanged) return false;
      dispatch?.(tr);
      return true;
    };
  }
  const actions = {
    bold:toggleMark(schema.marks.strong), italic:toggleMark(schema.marks.em),
    underline:toggleMark(schema.marks.u), highlight:toggleMark(schema.marks.mark),
    bullets:block("list",v=>v===1 ? 0 : 1), numbers:block("list",v=>v===2 ? 0 : 2),
    less:block("indent",v=>Math.max(0,v-1)), more:block("indent",v=>Math.min(4,v+1)),
    left:block("align",()=>0),center:block("align",()=>1),right:block("align",()=>2),undo,redo
  };

  // Preserve the editing history across unrelated app renders. Each field and
  // each dialog gets its own state. Never reuse it after a remote text change.
  function mount(root, record, onChange, previous) {
    const host = root.querySelector(".paper-editor");
    const target = host.querySelector("[data-paper-mount]");
    const sticky = host.classList.contains("paper-note");
    const controls = [...host.querySelectorAll("[data-format]")];
    const warning = host.querySelector(".paper-warning");
    const value = record?.value || "";
    const format = sticky ? {spans:record?.format?.spans} : record?.format;
    const doc = unpack(value,format);
    const keys = {"Mod-b":actions.bold, "Mod-i":actions.italic, "Mod-u":actions.underline,
      "Mod-z":undo, "Shift-Mod-z":redo, "Mod-y":redo,
      Enter: (state,dispatch) => {
        const p = state.selection.$from.parent;
        return !!(p.attrs.list && !p.content.size && block("list",()=>0)(state,dispatch));
      }};
    const initial = previous?.doc.eq(doc) ? previous : EditorState.create({
      doc,plugins:[history(), keymap(keys), keymap(baseKeymap),
        new Plugin({filterTransaction(tr) {
          if (!tr.docChanged) return true;
          const valid = tr.doc.textBetween(0,tr.doc.content.size,"\n").length <= journal.limit;
          return valid;
        }})]
    });
    let view;
    function update() {
      const {selection,storedMarks,doc} = view.state;
      target.dataset.empty = String(doc.childCount === 1 && !doc.firstChild.content.size);
      const marks = storedMarks || selection.$from.marks();
      const attrs = selection.$from.parent.attrs;
      controls.forEach((button,i)=>{
        const key = button.dataset.format;
        if (key==="undo" || key==="redo") button.disabled = !actions[key](view.state);
        else if (i < 4) {
          const type = schema.marks[tags[i]];
          button.setAttribute("aria-pressed",String(selection.empty ? !!type.isInSet(marks) : doc.rangeHasMark(selection.from,selection.to,type)));
        } else if (!["less","more"].includes(key)) {
          button.setAttribute("aria-pressed",String(key === ["left","center","right"][attrs.align] || key === ["","bullets","numbers"][attrs.list]));
        }
      });
    }
    view = new EditorView(target,{
      state:initial,
      attributes:{id:sticky?"pwWriting":"rpWriting", role:"textbox", "aria-multiline":"true",
        "aria-label":target.dataset.label, [sticky?"data-note-writing":"data-writing"]:"", spellcheck:"true"},
      transformPastedText:text=>text.replace(/\r\n?/g,"\n"),
      handlePaste(view,event) {
        const plain = event.clipboardData?.getData("text/plain");
        if (!plain) return false;
        if (plain.length > journal.limit) { warning.textContent = "Paste up to 6,000 characters."; return true; }
        const pasted = unpack(plain.replace(/\r\n?/g,"\n"));
        view.dispatch(view.state.tr.replaceSelection(pasted.slice(1,pasted.content.size-1,true)).scrollIntoView());
        return true;
      },
      dispatchTransaction(tr) {
        const next = view.state.apply(tr);
        if (tr.docChanged) warning.textContent = next === view.state ? "This edit exceeds the 6,000 character limit." : "";
        view.updateState(next);
        update();
        if (tr.docChanged && !view.state.doc.eq(tr.before)) onChange?.(pack(view.state.doc));
      }
    });
    update();
    controls.forEach(button=>{
      button.onmousedown = e=>e.preventDefault();
      button.onclick = () => {
        actions[button.dataset.format](view.state,view.dispatch);
        view.focus();
      };
    });
    const custom = host.querySelector(".paper-custom");
    const [face,size] = host.querySelectorAll(".paper-faces select");
    function change(apply=false) {
      const family = custom.querySelector("input").value.trim();
      custom.hidden = face.value !== "custom";
      if (!custom.hidden && apply && !familyPattern.test(family)) {
        warning.textContent = "Enter a font family such as Dancing Script.";
        return;
      }
      const next = {font:face.value, size:Number(size.value), family:apply ? family : preferences().family};
      try { localStorage.setItem(prefKey(),JSON.stringify(next)); }
      catch { warning.textContent = "Couldn’t save font settings on this device."; return; }
      warning.textContent = "";
      applyFont();
      [face,size].forEach(el=>{
        el.closest(".settings-choice").querySelector(".settings-choice-option-label").textContent=el.selectedOptions[0].textContent;
        el.nextElementSibling.setAttribute("aria-label",el.getAttribute("aria-label")+", "+el.selectedOptions[0].textContent);
      });
    }
    face.onchange = size.onchange = () => change();
    custom.querySelector("button").onclick = () => change(true);
    custom.querySelector("input").onkeydown = event=>{
      if (event.key==="Enter") { event.preventDefault(); change(true); }
    };
    return {view, note:()=>note(view.state.doc), destroy:()=>view.destroy()};
  }
  window.BSBPaper = {markup, mount, applyFont, ink};
})();
