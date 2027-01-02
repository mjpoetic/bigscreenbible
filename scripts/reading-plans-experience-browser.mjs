import assert from "node:assert/strict";

export async function choose(page, selector, value) {
  await page.locator(selector).scrollIntoViewIfNeeded();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await page.click(selector);
  if (selector.includes("rp-writing-status")) {
    // Simulate a keyboard inset change while the site picker is open.
    await page.evaluate(()=>window.dispatchEvent(new Event("bsb-insets-change")));
    await page.waitForFunction(()=>document.querySelector(".rp-writing-status button[aria-expanded=true]") && inputViewportRefreshPending);
  }
  await page.click(`[data-settings-choice-value="${value}"]:visible`);
}

export async function checkContrast(page, selector) {
  const control = page.locator(selector).first();
  await control.hover();
  await page.waitForFunction(s=>{
    const style = getComputedStyle(document.querySelector(s));
    return style.color === "rgb(16, 52, 61)" && style.backgroundColor === "rgb(255, 247, 223)";
  },selector);
}

export async function exerciseJournal({page,capture,journal}) {
  const text = "I can hear the weariness in Simon’s answer. What would it mean to trust you with one more try?";
  const writing = page.locator("#rpWriting");
  await writing.fill(text);
  await page.click(".paper-tools summary");
  await writing.press("ControlOrMeta+a");
  await page.click('[data-format=bold]');
  await page.waitForSelector("#rpWriting strong");
  await page.click('[data-format=undo]');
  await page.waitForSelector("#rpWriting strong",{state:"detached"});
  await page.click('[data-format=redo]');
  await page.click('[data-format=bullets]');
  await choose(page, "#rpHandToggle","kalam");
  await page.waitForFunction(()=>getComputedStyle(document.querySelector("#rpWriting")).fontFamily.includes("Kalam"));
  await capture(page,"journal-tools");
  await journal(page,"prayer");
  await journal(page,"reflection");
  assert.equal(await page.innerText('#rpWriting [data-list="1"] strong'),text);
  await page.click('[data-format=bullets]');
  await writing.press("ControlOrMeta+a");
  await page.click('[data-format=bold]');
  await page.click(".paper-tools summary");
  await writing.press("ArrowRight");
  await capture(page,"journal");
  await page.evaluate(() => { setThemeMode("light"); void window.bsbAmbient.play(); });
  await journal(page,"quiet");
  assert.equal(await page.evaluate(()=>window.bsbAmbient.active()),false);
  const sky = page.locator(".rp-silence");
  for (const motion of ["mist", "off", "stars"]) {
    await choose(page, "#rpQuietMotion + button", motion);
    assert.equal(await sky.getAttribute("data-motion"), motion);
    assert.equal(await page.locator("#rpQuietMotionToggle .settings-choice-selected").innerText(),
      await page.locator("#rpQuietMotion option:checked").textContent());
  }
  await journal(page,"exit");
  await journal(page,"quiet");
  assert.equal(await sky.getAttribute("data-motion"), "stars");
  assert.equal(await page.evaluate(()=>window.bsbAmbient.active()), false);
  await page.click("#rpQuietMotionToggle");
  const selected = page.locator("#rpQuietMotionMenu .settings-choice-option.active");
  assert.ok(await selected.evaluate(el => {
    const css = getComputedStyle(el);
    return parseFloat(css.paddingLeft) >= 8 && parseFloat(css.paddingRight) >= 8 && parseFloat(css.borderRadius) < 30;
  }), "The selected motion keeps the shared menu padding and corners");
  await sky.evaluate(el => Promise.all(el.getAnimations({subtree:true})
    .filter(animation => animation.effect.getTiming().iterations !== Infinity)
    .map(animation => animation.finished.catch(() => {}))));
  await capture(page, "quiet-light-menu");
  await selected.click();
  const starAnimation = () => page.locator(".rp-stars").evaluate(el => getComputedStyle(el, "::before").animationName);
  assert.equal(await starAnimation(), "rp-star-drift");
  await page.emulateMedia({ reducedMotion:"reduce" });
  assert.equal(await starAnimation(), "none");
  await page.emulateMedia({ reducedMotion:"no-preference" });
  const play = page.locator("[data-quiet-play]");
  assert.equal(await play.getAttribute("data-action"), "Play");
  await play.click();
  await page.waitForSelector('[data-quiet-play][data-action="Pause"]');
  const originalSize = page.viewportSize();
  const originalDialog = await sky.elementHandle();
  const checkCentered = async () => {
    await page.waitForFunction(() => {
      const button = document.querySelector("[data-quiet-play]").getBoundingClientRect();
      return Math.abs(button.left + button.width / 2 - innerWidth / 2) < 1 &&
        getComputedStyle(document.querySelector(".rp-motion-choice")).opacity === "0";
    });
  };
  await checkCentered();
  await page.waitForFunction(() => {
    const verse = document.querySelector(".rp-silence blockquote");
    return verse.getBoundingClientRect().width > verse.offsetWidth * 1.07 && !verse.getAnimations().length;
  });
  const verseFits = () => sky.evaluate(el => {
    const verse = el.querySelector("blockquote").getBoundingClientRect();
    const box = el.querySelector(".rp-quiet-text").getBoundingClientRect();
    const citation = el.querySelector(".rp-citation");
    const firstLine = citation.getBoundingClientRect().top + parseFloat(getComputedStyle(citation).paddingTop);
    return verse.left >= box.left && verse.right <= box.right && verse.bottom <= firstLine;
  });
  assert.ok(await verseFits(), "Enlarged Scripture stays inside the reading area");
  await capture(page,"quiet-centered");
  await sky.locator("blockquote").click();
  await page.waitForSelector(".rp-quiet-extra:not([inert])");
  assert.equal(await play.getAttribute("data-action"), "Pause");
  await choose(page, "#rpQuietMotion + button", "flow");
  for (const [width,height] of [[844,390],[568,320]]) {
    await page.setViewportSize({width,height});
    await page.evaluate(() => window.dispatchEvent(new Event("bsb-insets-change")));
    await page.waitForTimeout(650);
    assert.ok(await originalDialog.evaluate(el => el.isConnected && el.open), "Rotation preserves the dialog");
    const controls = await sky.locator("[data-journal=exit], #rpQuietMotionToggle, [data-quiet-play]").evaluateAll(nodes =>
      nodes.map(el => el.getBoundingClientRect().toJSON()));
    for (const rect of controls) {
      assert.ok(rect.left >= 0 && rect.right <= width && rect.bottom < height && rect.top >= 0);
      assert.ok(Math.abs(rect.y - controls[0].y) < 8, "Landscape controls share one row");
    }
    assert.ok(await sky.locator("[aria-controls=rpQuietOptions] span").evaluate(el => el.scrollWidth <= el.clientWidth));
    await capture(page,"quiet-landscape-" + width);
  }
  const quote = sky.locator("blockquote");
  const passage = await quote.textContent();
  await quote.evaluate(el => el.textContent = (el.textContent + " ").repeat(8));
  await page.click(".rp-sounds [aria-controls]");
  await page.waitForTimeout(500);
  const layout = await sky.evaluate(el => {
    const text = el.querySelector(".rp-quiet-text");
    return { scroll: text.scrollHeight > text.clientHeight, height: text.clientHeight,
      fits: el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1 };
  });
  assert.ok(layout.scroll && layout.height > 50 && layout.fits, JSON.stringify(layout));
  await capture(page,"quiet-long");
  await page.click(".rp-sounds [aria-controls]");
  await quote.evaluate((el, text) => el.textContent = text, passage);
  await sky.locator("blockquote").click();
  await checkCentered();
  assert.ok(await verseFits());
  await play.click();
  assert.equal(await play.getAttribute("data-action"), "Play");
  await page.setViewportSize(originalSize);
  await choose(page, "#rpQuietMotion + button", "mist");
  await page.waitForTimeout(1500);
  await capture(page,"quiet-mist");
  await page.click(".rp-sounds [aria-controls]");
  await choose(page,".rp-sounds [data-ambient-sound] + button","brown");
  await page.click(".rp-sounds [data-ambient-play]");
  await page.waitForSelector('[data-quiet-play][data-action="Pause"]');
  await checkCentered();
  await sky.locator("blockquote").click();
  await page.click(".rp-sounds [aria-controls]");
  await page.waitForTimeout(500);
  await capture(page,"sounds");
  await journal(page,"exit");
  await page.waitForFunction(()=>!window.bsbAmbient.active());
  await page.evaluate(() => setThemeMode("dark"));
  assert.equal(await writing.innerText(), text);
  console.log("Reflection formatting and history, handwriting, Quiet Time and sound controls passed.");
}

async function menuWall(page) {
  const wall = page.locator('[data-mode=prayer-wall]').first();
  if (!await wall.isVisible()) await page.click("#portraitNavigationToggle");
  await wall.click();
  await page.waitForSelector(".pw-hub .pw-personal");
}

export async function exerciseCommunity({device,readers,community,capture,submit}) {
  const desktop = await device(readers[0],1280);
  const phone = await device(readers[1],390);
  try {
    assert.equal(await desktop.locator(".rp-tabs button svg").count(),5);
    await desktop.hover(".rp-feature");
    await desktop.waitForFunction(()=>getComputedStyle(document.querySelector(".rp-feature-link")).backgroundColor==="rgb(255, 244, 212)");
    await desktop.hover(".rp-tile");
    await desktop.waitForFunction(()=>getComputedStyle(document.querySelector(".rp-tile"),"::after").opacity==="1");
    await capture(desktop,"discover");
    await capture(phone,"discover-phone");
    await phone.setViewportSize({width:320,height:568});
    await capture(phone,"discover-small");
    await phone.click(".rp-tile[data-id=chronological]");
    await capture(phone,"chronological-cover");
    await choose(phone,".rp-pager .settings-choice-toggle",26);
    await phone.waitForSelector('.rp-schedule [data-ref="Revelation 22"]');
    assert.equal(await phone.innerText(".rp-pager .settings-choice-selected"),"Day 365");
    await capture(phone,"chronological");
    await phone.click("[data-plan=back]");
    await phone.setViewportSize({width:390,height:844});
    // An inset refresh on app resume should not replay the My Plans entrance.
    await phone.evaluate(() => {
      const run = Date.now();
      window.BSBReadingPlans.apply({ chronological: {run, changed:run, start:localDateKey(), marks:{}} });
    });
    await phone.click("[data-plan=tab][data-id=mine]");
    await phone.waitForSelector(".rp-cards");
    assert.equal(await phone.locator(".rp-cards").evaluate(el => getComputedStyle(el).animationName), "rp-enter");
    const oldCards = await phone.locator(".rp-cards").elementHandle();
    await phone.evaluate(() => window.dispatchEvent(new Event("bsb-insets-change")));
    await phone.waitForFunction(el => !el.isConnected, oldCards);
    assert.equal(await phone.locator(".rp-cards").evaluate(el => getComputedStyle(el).animationName), "none");
    await phone.evaluate(() => window.BSBReadingPlans.apply({}));
    await phone.click("[data-plan=tab][data-id=discover]");
    await menuWall(phone);
    await phone.click("[data-hub=groups]");
    await phone.click("[data-group-wall]");
    await phone.waitForSelector(".pw-sticky");
    await menuWall(phone);
    await phone.click("[data-hub=community]");
    await phone.waitForSelector(".pw-blank");
    await phone.locator('[data-wall=new]').first().click();
    assert.equal(await phone.isChecked("[name=anonymous]"),true);
    const text = "Please pray for a safe trip home.";
    await phone.fill("#pwWriting",text);
    await phone.click(".paper-tools summary");
    await phone.press("#pwWriting","ControlOrMeta+a");
    await phone.click("[data-format=bold]");
    await phone.click(".paper-tools summary");
    await capture(phone,"community-compose");
    await submit(phone);
    await phone.waitForSelector(".pw-sticky .pw-ink strong");
    await desktop.click(".rp-feature");
    await desktop.click(".rp-start button[type=submit]");
    await desktop.locator(".rp-end [data-plan=reflect]").click();
    await checkContrast(desktop,".rp-quiet");
    await desktop.fill("#rpWriting","At the end of a long night, Simon still listened. Help me make room for that kind of trust.");
    await capture(desktop,"quiet-hover");
    await desktop.click("[data-journal=back]");
    await desktop.waitForSelector(".rp-context");
    await menuWall(desktop);
    await desktop.click("[data-plan=tab][data-id=journal]");
    await choose(desktop,"[data-journal-kind] + button","reflection");
    await desktop.waitForSelector(".rp-entry .paper-excerpt");
    await capture(desktop,"journal-list");
    await desktop.click("[data-journal=wall]");
    await desktop.click("[data-hub=community]");
    assert.equal(await desktop.innerText(".pw-ink strong"),text);
    assert.equal(await desktop.locator(".pw-preview .pw-ink").evaluate(el=>getComputedStyle(el).webkitLineClamp),"5");
    assert.equal(await desktop.innerText(".pw-by strong"),"Anonymous");
    await desktop.click("[data-wall=pray]");
    await desktop.waitForSelector('[data-wall=pray][aria-pressed=true]');
    await desktop.click(".pw-preview");
    assert.ok(await desktop.locator(".pw-expanded").evaluate(el=>parseFloat(getComputedStyle(el).paddingLeft)>0));
    await desktop.fill(".pw-dialog textarea","Praying for you on the journey.");
    await submit(desktop);
    await desktop.click(".pw-preview");
    await desktop.click(".pw-dialog [data-wall=report]");
    await choose(desktop,".pw-dialog .settings-choice-toggle","other");
    await desktop.fill(".pw-dialog [name=details]","Local browser test");
    await submit(desktop);
    await desktop.click(".pw-preview");
    await desktop.click(".pw-dialog [data-wall=block]");
    await submit(desktop);
    await desktop.waitForSelector(".pw-blank");
    await desktop.click("[data-hub=hidden]");
    await desktop.click("[data-wall=unhide]");
    await desktop.waitForSelector(".pw-sticky");
    const notes = [
      ["I start college on Monday. Please pray for a good friend.", "sky"],
      ["Thankful for a meal with all my children at one table.", "peach"],
      ["Please pray for the families at our shelter this weekend.", "sage"],
      ["Lord, help me make time to listen today.", "lilac"],
      ["Our choir will visit the hospital this week. Pray that we bring comfort.", "lemon"],
      ["My dad is coming home! Thank you for praying.", "sky"],
      ["For patience as we care for our mother.", "peach"]
    ];
    for (const [i,[text,shade]] of notes.entries()) {
      const actor = readers[i % readers.length].userId;
      const {id} = await community(actor,"post_prayer",{text,shade,anonymous:i%3===0,audience:"community"});
      if (i===5) await community(actor,"answer_prayer",{prayer:id,audience:"community"});
    }
    for (const page of [desktop,phone]) {
      await page.click("[data-hub=refresh]");
      await page.waitForSelector(".pw-ribbon");
      await capture(page,page===phone ? "community-phone" : "community");
    }
    await desktop.setViewportSize({width:1920,height:1024});
    await desktop.waitForSelector(".pw-sticky");
    for (const width of [1920,1760]) {
      await desktop.setViewportSize({width,height:1024});
      await desktop.waitForSelector(".mode-tabs [data-mode=prayer-wall]");
      const bounds = await desktop.evaluate(()=>{
        const nav = document.querySelector(".topbar .mode-tabs").getBoundingClientRect();
        const account = document.querySelector("#accountQuickButton").getBoundingClientRect();
        return {left: nav.left, right: nav.right, account: account.left};
      });
      assert.ok(bounds.left > 0 && bounds.right <= bounds.account && bounds.account < width,JSON.stringify(bounds));
    }
    await desktop.evaluate(()=>{
      state.authUser = state.socialProfile = null;
      setAccountDataOwner("guest");
      render();
    });
    await menuWall(desktop);
    await desktop.click("[data-hub=community]");
    await desktop.waitForSelector(".pw-hub [data-together=account]");
    assert.equal(await desktop.locator(".pw-sticky").count(),0);
    assert.equal(await desktop.locator("[data-wall=new]").count(),0);
    console.log("Site navigation, tile hovers, chronology, group shortcuts, anonymous community posting, prayer, reporting and hiding passed.");
  } catch (err) {
    for (const page of [desktop,phone]) {
      console.error((await page.innerText("body")).slice(-360));
      if (process.env.BSB_GROUP_CAPTURE) await page.screenshot({path:`${process.env.BSB_GROUP_CAPTURE}/bsb-together-wall-error-${page.viewportSize().width}.png`});
    }
    throw err;
  } finally {
    await desktop.close();
    await phone.close();
  }
}
