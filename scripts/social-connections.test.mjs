import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../assets/bible-app.js", import.meta.url), "utf8");
const styles = readFileSync(new URL("../assets/bible-app.css", import.meta.url), "utf8");

function extractFunction(name) {
  const patterns = [`function ${name}(`, `async function ${name}(`];
  const start = patterns
    .map((pattern) => source.indexOf(pattern))
    .filter((index) => index !== -1)
    .sort((a, b) => a - b)[0];
  assert.notEqual(start, undefined, `Missing ${name} in bible-app.js`);
  const bodyStart = source.indexOf(") {", start) + 2;
  assert.ok(bodyStart > 1, `Could not find ${name} body in bible-app.js`);
  let depth = 0;
  for (let index = bodyStart; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}") depth -= 1;
    if (depth === 0) return source.slice(start, index + 1);
  }
  throw new Error(`Could not extract ${name} from bible-app.js`);
}

const context = {
  state: {
    authUser: { id: "user-a" },
    socialConnectionsOpen: false,
    friendsFilter: "",
  },
  friendshipCollections() {
    return {
      friends: [{ id: "friend-a" }, { id: "friend-b" }],
      incoming: [{ id: "request-a" }],
      outgoing: [],
    };
  },
  gameChallengeCollections() {
    return {
      incoming: [{ id: "challenge-a" }, { id: "challenge-b" }],
      outgoing: [],
      live: [],
      completed: [],
    };
  },
  escapeHtml(value) {
    return String(value);
  },
  icons: { chevron: "<svg></svg>", people: '<svg aria-hidden="true"></svg>' },
  friendsCard() {
    return "<section>FRIENDS</section>";
  },
  gameChallengesCard() {
    return "<section>CHALLENGES</section>";
  },
};

vm.createContext(context);
vm.runInContext(`
  ${extractFunction("setSocialConnectionsOpen")}
  ${extractFunction("socialConnectionsSection")}
  ${extractFunction("socialConnectionsPanel")}
  ${extractFunction("friendMatchesFilter")}
  globalThis.setOpen = setSocialConnectionsOpen;
  globalThis.renderEntry = socialConnectionsSection;
  globalThis.renderPanel = socialConnectionsPanel;
  globalThis.matchesFriend = friendMatchesFilter;
`, context);

const entry = context.renderEntry("quick");
assert.match(entry, /<button[^>]+data-open-social-connections/);
assert.match(entry, /class="social-connections-glyph"><svg aria-hidden="true">/);
assert.match(entry, /aria-label="1 friend request and 2 game challenges waiting"/);
assert.match(entry, />3<\/span>/);
assert.match(entry, /<small>New<\/small>/);
assert.match(entry, /2 connections/);
assert.doesNotMatch(entry, /FRIENDS|CHALLENGES/);

context.setOpen(true);
assert.equal(context.state.socialConnectionsOpen, true);
const panel = context.renderPanel("quick");
assert.match(panel, /data-social-connections-panel/);
assert.match(panel, /data-close-social-connections/);
assert.match(panel, /data-close-connections-account/);
assert.match(extractFunction("friendshipPersonRow"), /<details class="friend-row-menu"[\s\S]*?More actions for/);
assert.match(panel, /FRIENDS/);
assert.match(panel, /CHALLENGES/);
assert.match(extractFunction("accountPanel"), /return socialConnectionsPanel\(prefix\)/);
assert.match(extractFunction("navigateSocialConnections"), /prefers-reduced-motion: reduce/);
assert.match(styles, /\[data-friends-list\] \{[^}]+overflow-y: auto/);

context.state.friendsFilter = "  @ALICE_ ";
assert.equal(context.matchesFriend("Alice Jones\nalice_jones"), true);
assert.equal(context.matchesFriend("Bob Smith\nbob_smith"), false);
context.state.friendsFilter = "jones";
assert.equal(context.matchesFriend("Alice Jones\nalice_j"), true);
context.setOpen(false);
assert.equal(context.state.friendsFilter, "");
assert.equal(context.matchesFriend("Bob Smith\nbob_smith"), true);

console.log("Social connections tests passed");

// Game prompts must open the account directly at friend search and close the drawer.
let focused = false;
let scrolled = false;
const searchInput = {
  focus() { focused = true; },
  scrollIntoView() { scrolled = true; },
};
context.state.gamesDrawerOpen = "social";
context.state.focusMode = true;
context.state.settingsOpen = true;
context.renderPreservingReaderScroll = () => {};
context.requestAnimationFrame = callback => callback();
context.document = {
  getElementById: id => id === "quick-friendSearchInput" ? searchInput : null,
  querySelector: () => null,
};
vm.runInContext(`${extractFunction("openFindPeopleFromGame")}
openFindPeopleFromGame();`, context);
assert.equal(context.state.gamesDrawerOpen, "");
assert.equal(context.state.friendsPanelTab, "find");
assert.equal(context.state.socialConnectionsOpen, true);
assert.equal(context.state.accountOpen, true);
assert.equal(focused, true);
assert.equal(scrolled, true);
assert.match(extractFunction("gameChallengeSetupCard"), /<button[^>]*data-open-find-people/);
assert.match(extractFunction("friendsCard"), /settingsChoiceMarkup/);
assert.match(extractFunction("friendsCard"), /data-friends-view/);
assert.doesNotMatch(extractFunction("friendsCard"), /<select id=/);
assert.match(styles, /grid-template-columns: 34px minmax\(0, 1fr\);/);
assert.match(styles, /\.friend-person-actions \{\s*grid-column: 1 \/ -1;/);

context.state.socialProfile = {};
context.state.socialSafetyReady = true;
context.state.socialConsent = true;
context.state.socialAccessAllowed = true;
context.friendshipOtherUserId = () => "requester";
context.friendshipProfile = () => ({ username: "requester_name" });
context.friendshipActionButton = action => `<button>${action}</button>`;
context.friendshipPersonRow = (person, actions) => `<article>@${person.username}${actions}</article>`;
vm.runInContext(`${extractFunction("incomingGameFriendRequests")}
${extractFunction("incomingFriendRequestsCard")}
globalThis.renderRequests = incomingFriendRequestsCard;`, context);
assert.match(context.renderRequests(), /@requester_name/);
assert.match(context.renderRequests(), /accept/);
assert.match(context.renderRequests(), /decline/);
assert.match(extractFunction("toggleAccountMenu"), /state.friendsPanelTab = "requests"/);
assert.match(extractFunction("refreshGameFriendRequestUi"), /\$\{incomingFriendRequestsCard\(requests\)\}/);

const requests = [
  { id: "alex", status: "pending" },
  { id: "beth", status: "pending" },
  { id: "casey", status: "pending" },
];
const mutations = [];
const inboxState = { authUser: { id: "recipient" }, friendships: requests };
const inbox = vm.createContext({
  state: inboxState,
  friendshipTable: "friends",
  incomingGameFriendRequests: () => inboxState.friendships.filter(({ status }) => status === "pending"),
  document: { querySelector: () => null },
  authenticatedSupabaseSession: async () => ({ user: inboxState.authUser }),
  refreshGameFriendRequestUi() {},
  loadFriendships: async () => {},
  createSupabaseClient: () => ({ from: () => {
    const mutation = { filters: {} };
    return {
      update({ status }) { mutation.action = status; return this; },
      delete() { mutation.action = "deleted"; return this; },
      in(column, ids) { assert.equal(column, "id"); mutation.ids = [...ids]; return this; },
      eq(column, value) { mutation.filters[column] = value; return this; },
      async select(column) {
        assert.equal(column, "id");
        mutations.push(mutation);
        return { data: mutation.ids.map((id) => ({ id })) };
      },
    };
  } }),
});
vm.runInContext(extractFunction("respondToGameFriendRequests"), inbox);
await inbox.respondToGameFriendRequests("accept", "alex");
await inbox.respondToGameFriendRequests("decline");
assert.deepEqual(mutations, [
  { action: "accepted", ids: ["alex"], filters: { addressee_id: "recipient", status: "pending" } },
  { action: "deleted", ids: ["beth", "casey"], filters: { addressee_id: "recipient", status: "pending" } },
]);
assert.deepEqual(Array.from(inboxState.friendships, ({ id, status }) => [id, status]), [["alex", "accepted"]]);
