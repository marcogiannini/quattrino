#!/usr/bin/env node
// Crea l'hash della password per l'accesso a Quattrino (secret LOGIN_HASH su Cloudflare).
// Uso:  node scripts/hash-password.mjs
// La password si digita nel terminale senza essere mostrata e non viene salvata da nessuna parte.
import { pbkdf2Sync, randomBytes } from 'node:crypto';

const ITERATIONS = 100_000; // limite massimo accettato da Cloudflare Workers

function ask(prompt) {
  return new Promise((resolve) => {
    process.stdout.write(prompt);
    const stdin = process.stdin;
    let value = '';
    if (stdin.isTTY) stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const onData = (ch) => {
      for (const c of ch) {
        if (c === '\r' || c === '\n' || c === '\u0004') {
          if (stdin.isTTY) stdin.setRawMode(false);
          stdin.pause();
          stdin.removeListener('data', onData);
          process.stdout.write('\n');
          return resolve(value);
        }
        if (c === '\u0003') process.exit(130);
        if (c === '\u007f' || c === '\b') value = value.slice(0, -1);
        else value += c;
      }
    };
    stdin.on('data', onData);
  });
}

const p1 = await ask('Password (almeno 12 caratteri): ');
if (p1.length < 12) {
  console.error('Troppo corta: servono almeno 12 caratteri.');
  process.exit(1);
}
const p2 = await ask('Ripeti la password: ');
if (p1 !== p2) {
  console.error('Le due password non coincidono.');
  process.exit(1);
}
const salt = randomBytes(16);
const hash = pbkdf2Sync(p1, salt, ITERATIONS, 32, 'sha256');
console.log('\nValore per LOGIN_HASH (copialo per intero):\n');
console.log(`pbkdf2-sha256$${ITERATIONS}$${salt.toString('base64')}$${hash.toString('base64')}`);
