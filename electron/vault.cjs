// Exa Advisor settings vault (main process only).
// - The API key is encrypted with the OS (Windows DPAPI via Electron safeStorage) and never leaves this process.
// - Changing settings needs the admin passcode (scrypt-hashed, brute-force throttled).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const MODELS = ['exa-swift', 'exa-sage', 'exa-apex'];
const UNLOCK_MS = 10 * 60 * 1000;
const MAX_FAILS = 5;
const LOCKOUT_MS = 60 * 1000;

function fail(code, message) {
  const e = new Error(message);
  e.code = code;
  return e;
}

function createVault({ dir, safeStorage, now = Date.now }) {
  const file = path.join(dir, 'exa-advisor.json');
  let state = {};
  try { state = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { state = {}; }
  let unlockedUntil = 0;
  let fails = 0;
  let lockedUntil = 0;

  const persist = () => {
    fs.mkdirSync(dir, { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(state), { mode: 0o600 });
    fs.renameSync(tmp, file);
  };
  const hash = (pass, salt) => crypto.scryptSync(String(pass).normalize('NFKC'), salt, 32, { N: 16384, r: 8, p: 1 });
  const isUnlocked = () => now() < unlockedUntil;
  const requireAdmin = () => { if (!isUnlocked()) throw fail('not_admin', 'Admin sign-in required.'); };
  const checkPass = (p) => {
    if (typeof p !== 'string' || p.length < 8) throw fail('weak_passcode', 'Use an admin passcode of at least 8 characters.');
  };
  const checkKey = (k) => {
    if (typeof k !== 'string' || !/^exa_sk_\S{8,}$/.test(k.trim())) throw fail('bad_key', 'That does not look like an Exa API key (it starts with exa_sk_).');
  };
  const checkModel = (m) => { if (!MODELS.includes(m)) throw fail('bad_model', 'Unknown model.'); };
  const storeKey = (k) => {
    if (!safeStorage.isEncryptionAvailable()) throw fail('no_encryption', 'Secure storage is not available on this PC, so the key cannot be saved.');
    state.keyEnc = safeStorage.encryptString(k.trim()).toString('base64');
  };
  const setPass = (p) => {
    const salt = crypto.randomBytes(16);
    state.salt = salt.toString('base64');
    state.hash = hash(p, salt).toString('base64');
  };

  const api = {
    MODELS,
    status() {
      const configured = !!state.keyEnc;
      let keyHint = '';
      if (configured) {
        try { const k = api.getKey(); keyHint = k ? `exa_sk_••••${k.slice(-4)}` : ''; } catch { keyHint = ''; }
      }
      return {
        adminSet: !!state.hash,
        configured,
        model: state.model || 'exa-sage',
        keyHint,
        unlocked: isUnlocked(),
        encryptionAvailable: !!safeStorage.isEncryptionAvailable(),
        lockedForSeconds: now() < lockedUntil ? Math.ceil((lockedUntil - now()) / 1000) : 0,
      };
    },
    setup({ passcode, apiKey, model }) {
      if (state.hash) throw fail('already_setup', 'Exa Advisor is already set up.');
      checkPass(passcode); checkKey(apiKey); checkModel(model || 'exa-sage');
      storeKey(apiKey); setPass(passcode); state.model = model || 'exa-sage';
      persist();
      unlockedUntil = now() + UNLOCK_MS;
    },
    unlock(passcode) {
      if (!state.hash) throw fail('not_setup', 'Exa Advisor is not set up yet.');
      if (now() < lockedUntil) throw fail('locked_out', `Too many attempts. Try again in ${Math.ceil((lockedUntil - now()) / 1000)} seconds.`);
      const ok = typeof passcode === 'string' && crypto.timingSafeEqual(hash(passcode, Buffer.from(state.salt, 'base64')), Buffer.from(state.hash, 'base64'));
      if (!ok) {
        fails += 1;
        if (fails >= MAX_FAILS) { lockedUntil = now() + LOCKOUT_MS; fails = 0; }
        throw fail('bad_passcode', 'Incorrect passcode.');
      }
      fails = 0;
      unlockedUntil = now() + UNLOCK_MS;
    },
    lock() { unlockedUntil = 0; },
    save({ apiKey, model, newPasscode }) {
      requireAdmin();
      if (apiKey) { checkKey(apiKey); }
      if (model) checkModel(model);
      if (newPasscode) checkPass(newPasscode);
      if (apiKey) storeKey(apiKey);
      if (model) state.model = model;
      if (newPasscode) setPass(newPasscode);
      persist();
      unlockedUntil = now() + UNLOCK_MS;
    },
    removeKey() { requireAdmin(); delete state.keyEnc; persist(); },
    /** Internal: for the main process only. Never expose through IPC. */
    getKey() {
      if (!state.keyEnc) return null;
      return safeStorage.decryptString(Buffer.from(state.keyEnc, 'base64'));
    },
    getModel() { return state.model || 'exa-sage'; },
  };
  return api;
}

module.exports = { createVault, MODELS };
