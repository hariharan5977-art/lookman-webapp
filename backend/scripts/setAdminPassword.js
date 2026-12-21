// Sets the admin password: stores only its hash in backend/.env.
// Usage: node backend/scripts/setAdminPassword.js
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const readline = require('readline');
const { Writable } = require('stream');
const bcrypt = require('bcryptjs');

function setEnv(text, key, value) {
  const line = `${key}=${value}`;
  const existing = new RegExp(`^${key}=.*$`, 'm');
  if (existing.test(text)) return text.replace(existing, () => line);
  return `${text}${text && !text.endsWith('\n') ? '\n' : ''}${line}\n`;
}

function passwordProblem(password) {
  if (password.length < 12) return 'Use at least 12 characters.';
  if (/lookman/i.test(password)) return 'Do not use "lookman" in the password; it is too easy to guess.';
  return '';
}

async function main() {
  const envFile = process.argv[2] || path.join(__dirname, '../.env');
  // Muted output so the password is never shown on screen
  const rl = readline.createInterface({
    input: process.stdin,
    output: new Writable({ write: (chunk, encoding, done) => done() }),
    terminal: Boolean(process.stdin.isTTY)
  });
  const lines = rl[Symbol.asyncIterator]();
  const ask = async (question) => {
    process.stdout.write(question);
    const { value = '' } = await lines.next();
    process.stdout.write('\n');
    return value;
  };

  const password = await ask('New admin password (typing is hidden): ');
  const problem = passwordProblem(password) || (await ask('Type it again: ') === password ? '' : 'The passwords do not match.');
  rl.close();
  if (problem) {
    console.error(problem);
    process.exitCode = 1;
    return;
  }

  let env = fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8') : '';
  env = setEnv(env, 'ADMIN_PASSWORD_HASH', bcrypt.hashSync(password, 12));
  if (!/^JWT_SECRET=.{32,}$/m.test(env)) env = setEnv(env, 'JWT_SECRET', crypto.randomBytes(32).toString('hex'));
  fs.writeFileSync(envFile, env);
  console.log(`Saved to ${envFile}. Restart the backend.`);
  console.log('For your live server, copy ADMIN_PASSWORD_HASH and JWT_SECRET from that file into its environment settings.');
}

module.exports = { setEnv, passwordProblem };
if (require.main === module) main();
