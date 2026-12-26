import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { execSync } from 'node:child_process';

// AUTO_UPDATED_AT_FIX: minden futáskor frissíti az updatedAt-et és beemeli a fix history.json-t
try {
  const _fs = typeof fs !== "undefined" ? fs : null;
  if (_fs) {
    const _jsonPath = (typeof jsonPath !== "undefined") ? jsonPath : (process.env.HOME + "/Downloads/beosztas.json");
    if (_fs.existsSync(_jsonPath)) {
      const _d = JSON.parse(_fs.readFileSync(_jsonPath, "utf8"));
      const _histPath = process.env.HOME + "/Desktop/muszak-pwa/history.json";
      if (_fs.existsSync(_histPath)) {
        _d.history = JSON.parse(_fs.readFileSync(_histPath, "utf8"));
      }
      _d.updatedAt = new Date().toISOString();
      _fs.writeFileSync(_jsonPath, JSON.stringify(_d), "utf8");
      console.log("🕒 updatedAt automatikusan frissítve:", _d.updatedAt);
    }
  }
} catch (e) {
  console.warn("⚠️ Nem sikerült automatikusan frissíteni az updatedAt-et:", e.message);
}


const FORRAS_FAJL = path.join(os.homedir(), 'Downloads', 'beosztas.json');
const CEL_FAJL = path.resolve('beosztas.enc.json');
const JELSZO_FAJL = path.resolve('.jelszo');

const ujJelszoMod = process.argv.includes('--uj-jelszo') || process.argv.includes('-p');
const nincsPush = process.argv.includes('--no-push');

function kerdez(kerdes) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(kerdes, (valasz) => {
      rl.close();
      resolve(valasz.trim().normalize("NFC"));
    });
  });
}

async function jelszoBeszerzes() {
  if (!ujJelszoMod && fs.existsSync(JELSZO_FAJL)) {
    const mentett = fs.readFileSync(JELSZO_FAJL, 'utf8').trim().normalize('NFC');
    if (mentett) return mentett;
  }

  const j1 = await kerdez('Add meg az új csapatjelszót: ');
  if (!j1 || j1.length < 4) {
    console.error('❌ A jelszónak legalább 4 karakter hosszúnak kell lennie!');
    process.exit(1);
  }
  const j2 = await kerdez('Írd be újra megerősítéshez: ');
  if (j1 !== j2) {
    console.error('❌ A két jelszó nem egyezik! Megszakítva.');
    process.exit(1);
  }

  fs.writeFileSync(JELSZO_FAJL, j1 + '\n', { mode: 0o600 });
  console.log('🔑 Új jelszó elmentve a helyi .jelszo fájlba (Gitből kizárva).');
  return j1;
}

function titkosit(nyersJsonSzoveg, jelszo) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.pbkdf2Sync(jelszo, salt, 120000, 32, 'sha256');

  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(nyersJsonSzoveg, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return JSON.stringify({
    v: 1,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    data: Buffer.concat([encrypted, authTag]).toString('base64'),
    encryptedAt: new Date().toISOString()
  });
}

async function main() {
  if (!fs.existsSync(FORRAS_FAJL)) {
    console.error(`❌ Nem található a forrásfájl: ${FORRAS_FAJL}`);
    process.exit(1);
  }

  const nyersAdat = fs.readFileSync(FORRAS_FAJL, 'utf8');
  try {
    const ellenorzes = JSON.parse(nyersAdat);
    if (!ellenorzes || typeof ellenorzes !== 'object' || !ellenorzes.schedules) {
      throw new Error('Hiányzó schedules mező');
    }
  } catch (err) {
    console.error('❌ A ~/Downloads/beosztas.json hibás vagy nem érvényes beosztás JSON:', err.message);
    process.exit(1);
  }

  const jelszo = await jelszoBeszerzes();
  const titkositott = titkosit(nyersAdat, jelszo);
  fs.writeFileSync(CEL_FAJL, titkositott, 'utf8');
  console.log(`🔒 Titkosítás kész: ${path.basename(CEL_FAJL)}`);

  if (nincsPush) {
    console.log('ℹ️ --no-push megadva, a GitHub feltöltés kihagyva.');
    return;
  }

  try {
    execSync('git add beosztas.enc.json frissit.mjs .gitignore', { stdio: 'inherit' });
    const status = execSync('git status --porcelain').toString().trim();
    if (!status) {
      console.log('ℹ️ Nincs új változás a repóban.');
      return;
    }
    const uzenet = ujJelszoMod
      ? `Jelszócsere és újratitkosítás (${new Date().toLocaleString('hu-HU')})`
      : `Beosztás frissítése (${new Date().toLocaleString('hu-HU')})`;
    execSync(`git commit -m "${uzenet}"`, { stdio: 'inherit' });
    execSync('git push origin main', { stdio: 'inherit' });
    console.log('✅ Sikeresen feltöltve a GitHubra!');
  } catch (err) {
    console.error('❌ Git feltöltési hiba:', err.message);
    process.exit(1);
  }
}

main();
