'use strict';

const fs = require('node:fs');
const path = require('node:path');

/**
 * Minimal .env loader (no dependencies). Supports comments, quotes and "=" inside values.
 * Variables already set in the environment win. A Windows BOM is stripped.
 */
function loadEnvFile(file) {
  if (!fs.existsSync(file)) return false;
  const lines = fs.readFileSync(file, 'utf8').replace(/^﻿/, '').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim().replace(/^export\s+/, '');
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    } else {
      const hash = value.indexOf(' #');
      if (hash !== -1) value = value.slice(0, hash).trim();
    }
    if (!process.env[key]) process.env[key] = value;
  }
  return true;
}

// Look for .env next to index.js and in the working directory (hosting panels run from /home/container).
const PROJECT_DIR = path.join(__dirname, '..');
const ENV_CANDIDATES = [...new Set([path.join(PROJECT_DIR, '.env'), path.join(process.cwd(), '.env')])];
// HS_NO_DOTENV=1: no .env at all – `npm run check` runs its tests that way, so the server's real settings (GUILD_ID…)
// and secrets never reach them.
const loadedEnvFiles = process.env.HS_NO_DOTENV === '1' ? [] : ENV_CANDIDATES.filter((file) => loadEnvFile(file));

/** All 17–20 digit IDs from a variable (commas, spaces, mentions – anything works). */
function ids(name) {
  const names = [name, name.replace(/_IDS(?=$|_)/, '_ID')];
  const found = [];
  for (const key of new Set(names)) {
    const raw = process.env[key];
    if (!raw) continue;
    const list = raw.match(/\d{17,20}/g) ?? [];
    if (!list.length && raw.trim()) console.warn(`[.env] ${key}: nie znaleziono prawidłowego ID (17–20 cyfr).`);
    found.push(...list);
  }
  return [...new Set(found)];
}

function bool(name, fallback) {
  const v = process.env[name]?.trim().toLowerCase();
  if (!v) return fallback;
  return ['1', 'true', 'yes', 'y', 'on', 'tak'].includes(v);
}

const env = {
  token: (process.env.DISCORD_TOKEN || '').trim(),
  /** With a server ID, slash commands appear instantly on that server. */
  guildId: ids('GUILD_ID')[0] ?? null,
  autoDeployCommands: bool('AUTO_DEPLOY_COMMANDS', true),
  /** Extra bot owners (user IDs) – they can use every command, including /build. */
  ownerIds: ids('OWNER_IDS'),
  /** Optional extra admin / support roles (the roles created by /build are used automatically). */
  adminRoleIds: ids('ADMIN_ROLE_IDS'),
  supportRoleIds: ids('SUPPORT_ROLE_IDS'),
  openRoleIds: ids('OPEN_ROLE_IDS'),
  blockedRoleIds: ids('BLOCKED_ROLE_IDS'),
  discordAdminsAreAdmins: bool('DISCORD_ADMINS_ARE_ADMINS', true),
  staffCanDelete: bool('STAFF_CAN_DELETE', true),
  ownerCanClose: bool('OWNER_CAN_CLOSE', true),
  /** Stripe secret (or restricted) key – card payment links in order tickets (src/features/stripe.js). */
  stripeKey: (process.env.STRIPE_SECRET_KEY || '').trim(),
  /** PayPal REST app – PayPal payment links that confirm themselves (src/features/paypal.js). */
  paypalClientId: (process.env.PAYPAL_CLIENT_ID || '').trim(),
  paypalSecret: (process.env.PAYPAL_CLIENT_SECRET || '').trim(),
  paypalSandbox: bool('PAYPAL_SANDBOX', false),
  /** Hammer+ (Hammer Launcher): the Ed25519 key that signs the codes – base64 of the PKCS#8 DER private key (src/lib/plus.js). */
  plusPrivateKey: (process.env.HAMMER_PLUS_PRIVATE_KEY || '').trim(),
  /** The store website (src/web, src/features/website.js) – served by the bot itself on this port. */
  web: webSettings(),
  /** E-mail from the website: contact messages and purchases go to the contact address (src/lib/mail.js). */
  mail: mailSettings(),
  ids,
};

/**
 * Only what .env says – '' / null where it says nothing. The defaults (the contact address from config.json,
 * smtp.gmail.com, port 465) are filled in by src/lib/mail.js: the config is read after this file, not before.
 */
function mailSettings(source = process.env) {
  const str = (name) => (source[name] || '').trim();
  // Google shows an app password as four groups ("abcd efgh ijkl mnop") – pasted like that, it is meant without the spaces.
  const pass = str('MAIL_PASS');
  return {
    pass: /^[a-z]{4}( [a-z]{4}){3}$/i.test(pass) ? pass.replace(/ /g, '') : pass,
    user: str('MAIL_USER'),
    to: str('MAIL_TO'),
    host: str('MAIL_HOST'),
    port: Number(str('MAIL_PORT')) || null,
  };
}

function webSettings() {
  const str = (name) => (process.env[name] || '').trim();
  // WEB_PORT, or the port a hosting panel gives the server (Pterodactyl: SERVER_PORT, most others: PORT).
  const port = Number(str('WEB_PORT') || str('SERVER_PORT') || str('PORT')) || null;
  const guessed = port && str('SERVER_IP') && str('SERVER_IP') !== '0.0.0.0' ? `http://${str('SERVER_IP')}:${port}` : '';
  return {
    enabled: bool('WEB_ENABLED', true) && Boolean(port),
    port,
    /** The address people open, e.g. https://hammershop.pl (for Discord sign-in and the Stripe return links). */
    publicUrl: (str('PUBLIC_URL') || guessed).replace(/\/+$/, ''),
    /** WEB_ANY_HOST=1: answer on any address. By default, with an https PUBLIC_URL, other addresses (the hosting's own
     *  subdomain, the bare IP:port, www.) are sent to PUBLIC_URL – the site works on its own domain only. */
    anyHost: bool('WEB_ANY_HOST', false),
    /** OAuth2 → Client Secret of the bot's application (Discord sign-in). The client ID is the bot's own. */
    clientId: str('DISCORD_CLIENT_ID'),
    clientSecret: str('DISCORD_CLIENT_SECRET'),
    stripeWebhookSecret: str('STRIPE_WEBHOOK_SECRET'),
    /** The server whose shop the website sells (default: GUILD_ID, or the one server the bot is in). */
    guildId: str('WEB_GUILD_ID') || null,
    /** Invite for the Support / community buttons – empty: the bot makes a permanent one itself. */
    invite: str('DISCORD_INVITE_URL'),
    /** The hosting's own proxy, when it connects from a public address – src/web/server.js (clientIp). */
    trustedProxies: str('TRUSTED_PROXIES').split(',').map((p) => p.trim()).filter(Boolean),
    // Tests point these at local fakes.
    discordApi: str('DISCORD_API_BASE') || 'https://discord.com/api',
    discordAuthorize: str('DISCORD_AUTHORIZE_URL') || 'https://discord.com/oauth2/authorize',
    stripeApi: str('STRIPE_API_BASE') || 'https://api.stripe.com/v1',
  };
}

function validateEnv() {
  const problems = [];
  if (!env.token || env.token === 'YOUR_BOT_TOKEN') {
    problems.push(loadedEnvFiles.length
      ? `Brak tokenu bota. Uzupełnij DISCORD_TOKEN w: ${loadedEnvFiles.join(', ')}`
      : `Brak tokenu bota i nie znaleziono pliku .env. Utwórz plik .env (skopiuj .env.example) w: ${ENV_CANDIDATES.join(' lub ')}`);
  } else if (env.token.split('.').length !== 3) {
    problems.push('DISCORD_TOKEN wygląda na nieprawidłowy – skopiuj go jeszcze raz z Discord Developer Portal (zakładka Bot → Reset Token).');
  }
  return problems;
}

module.exports = { env, validateEnv, loadEnvFile, loadedEnvFiles, mailSettings };
