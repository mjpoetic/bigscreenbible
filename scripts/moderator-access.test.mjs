import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../assets/bible-app.js',import.meta.url),'utf8');
const start=source.indexOf('async function loadModeratorAccess('),end=source.indexOf('\nfunction authRedirectUrl()',start);
const state={authUser:{id:'a'},moderatorAccessUserId:null};let resolveResponse;
const context={state,supabaseCredentials:()=>({url:'https://example.com',anonKey:'public'}),renderPreservingReaderScroll:()=>{},fetch:()=>new Promise(resolve=>resolveResponse=resolve)};
vm.createContext(context);vm.runInContext(source.slice(start,end)+';globalThis.loadAccess=loadModeratorAccess;',context);
let pending=context.loadAccess({user:{id:'a'},access_token:'token-a'});state.authUser={id:'b'};resolveResponse({ok:true,json:async()=>({allowed:true})});await pending;
assert.equal(state.moderatorAccessUserId,null,'A stale response cannot grant the next account a shortcut');
pending=context.loadAccess({user:{id:'b'},access_token:'token-b'});resolveResponse({ok:false});await pending;assert.equal(state.moderatorAccessUserId,null);
pending=context.loadAccess({user:{id:'b'},access_token:'token-b'});resolveResponse({ok:true,json:async()=>({allowed:true,mfa_required:true})});await pending;assert.equal(state.moderatorAccessUserId,'b','A moderator can find enrollment before verifying MFA');
await context.loadAccess(null);assert.equal(state.moderatorAccessUserId,null);
console.log('Moderator shortcut access and account-switch isolation passed.');

const previewSource = readFileSync(new URL('../assets/admin-preview-access.js', import.meta.url), 'utf8');
async function previewAccess({ session, access, status = 200, switchAccount = false }) {
  const redirects = [];
  let opened = false;
  let authChanged;
  const preview = {
    BigScreenBibleSupabase: { url: 'https://example.com', anonKey: 'public' },
    supabase: { createClient: () => ({ auth: {
      getSession: async () => ({ data: { session } }),
      onAuthStateChange: (callback) => { authChanged = callback; },
    } }) },
    addEventListener() {},
  };
  vm.runInNewContext(previewSource, {
    URL,
    window: preview,
    document: {
      currentScript: { src: 'https://bible.example/assets/admin-preview-access.js?v=test' },
      addEventListener() {},
    },
    location: { replace: (url) => redirects.push(url) },
    setInterval() {},
    fetch: async (url, request) => {
      assert.equal(url, 'https://example.com/functions/v1/moderation');
      assert.equal(request.headers.Authorization, 'Bearer moderator-token');
      assert.deepEqual(JSON.parse(request.body), { action: 'access' });
      if (switchAccount) authChanged('SIGNED_IN', { user: { id: 'different-account' } });
      return { ok: status === 200, json: async () => access };
    },
  });
  await preview.openAdminPreview(() => { opened = true; });
  return { opened, redirects, authChanged };
}

const moderator = { user: { id: 'moderator' }, access_token: 'moderator-token' };
const verified = { allowed: true, mfa_required: false };
for (const input of [
  { session: null },
  { session: moderator, status: 403 },
  { session: moderator, access: { allowed: false, mfa_required: false } },
  { session: moderator, access: verified, switchAccount: true },
]) {
  const { opened, redirects } = await previewAccess(input);
  assert.equal(opened, false);
  assert.deepEqual(redirects, ['https://bible.example/moderation/']);
}
const pendingMfa = await previewAccess({ session: moderator, access: { allowed: true, mfa_required: true } });
assert.equal(pendingMfa.opened, true);
assert.deepEqual(pendingMfa.redirects, []);
const allowedPreview = await previewAccess({ session: moderator, access: verified });
assert.equal(allowedPreview.opened, true);
assert.deepEqual(allowedPreview.redirects, []);
allowedPreview.authChanged('SIGNED_OUT', null);
assert.deepEqual(allowedPreview.redirects, ['https://bible.example/moderation/']);
console.log('Direct preview access requires moderator membership, works before MFA, and closes on sign-out.');
