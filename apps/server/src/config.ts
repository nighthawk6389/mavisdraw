/**
 * Server configuration, read once from the environment.
 *
 * In production every secret must be set explicitly: the server refuses to
 * start rather than run with a guessable development default (a known JWT
 * secret would let anyone mint tokens for any user). In development the
 * defaults keep `pnpm dev` working with no setup.
 */

import { resolve as resolvePath } from 'node:path';

export interface GitHubHostConfig {
  /** Web origin, e.g. https://github.com or https://github.acme.com */
  url: string;
  clientId: string;
  clientSecret: string;
}

export interface Config {
  isProduction: boolean;
  databaseUrl: string;
  jwtSecret: string;
  cookieSecret: string;
  corsOrigin: string;
  /** Fastify trustProxy: false, true, a hop count, or a list of addresses/CIDRs. */
  trustProxy: boolean | number | string;
  logLevel: string;
  /** Public URL of the web app (links in emails). */
  appUrl: string;
  /**
   * The built web app (apps/web/dist) when this server serves it too, so
   * app and API share one address (Render); null when something else serves
   * the app (nginx in the self-hosted image, Vite in development).
   */
  webDist: string | null;
  /**
   * Send the session cookie only over HTTPS. Follows APP_URL (a self-hosted
   * instance on plain http:// would otherwise lose its session on reload);
   * COOKIE_SECURE=true|false overrides.
   */
  cookieSecure: boolean;
  mail: {
    provider: 'resend' | 'postmark' | 'smtp' | 'log' | 'outbox' | 'none';
    from: string;
    apiKey: string;
    /** smtp(s)://user:pass@host:port, for MAIL_PROVIDER=smtp. */
    smtpUrl: string;
  };
  github: {
    redirectUri: string;
    /** github.com OAuth app (empty when not configured). */
    cloud: GitHubHostConfig;
    /** One GitHub Enterprise Server, if configured. Only this host is ever contacted besides github.com. */
    enterprise: GitHubHostConfig | null;
  };
  /** Reading people's Miro boards: with a token they paste, or by signing in with an app there. */
  miro: {
    apiUrl: string;
    webUrl: string;
    /** The Miro app people sign in with (empty: they can only paste a token). */
    clientId: string;
    clientSecret: string;
    redirectUri: string;
  };
  /** The GitHub App behind pull-request map checks (null when not set up). */
  githubApp: GitHubAppConfig | null;
  /** Single sign-on through an OpenID Connect provider (null when not set up). */
  oidc: OidcConfig | null;
}

export interface OidcConfig {
  /** The provider's issuer URL (its discovery document is under it). */
  issuer: string;
  clientId: string;
  clientSecret: string;
  /** On the button: "Sign in with <name>". */
  name: string;
  scopes: string;
  /** Only these email domains may sign in (empty: any the provider vouches for). */
  allowedDomains: string[];
  /**
   * Accept addresses the provider doesn't mark `email_verified` (e.g. Entra ID,
   * which leaves the claim out). Only for providers whose addresses come from
   * your directory, never ones where people choose their own.
   */
  trustEmail: boolean;
  /** Set to the provider's callback when it must differ from <request origin>/api/auth/oidc/callback. */
  redirectUri: string | null;
  /** Everyone signs in with the provider: no passwords, no sign-up form. */
  ssoOnly: boolean;
}

export interface GitHubAppConfig {
  appId: string;
  /** PEM private key, for signing the app's JWTs. */
  privateKey: string;
  /** Shared secret GitHub signs webhook deliveries with. */
  webhookSecret: string;
  /** The app's URL name, for "install the app" links. */
  slug: string | null;
  /** REST API base (github.com's by default; Enterprise or a test double otherwise). */
  apiUrl: string;
  /** Web origin, for install links. */
  webUrl: string;
}

const DEV = {
  databaseUrl: 'postgresql://mavisdraw:mavisdraw_dev@localhost:5432/mavisdraw',
  jwtSecret: 'mavisdraw-dev-secret-change-in-production',
  cookieSecret: 'mavisdraw-cookie-secret-dev-only',
};

/** Parse TRUST_PROXY: "true"/"false", a hop count, or addresses/CIDRs. */
export function parseTrustProxy(value: string | undefined): boolean | number | string {
  if (!value) return false;
  const v = value.trim().toLowerCase();
  if (v === 'true') return true;
  if (v === 'false' || v === '0') return false;
  if (/^\d+$/.test(v)) return Number(v);
  return value.trim();
}

/** Normalise a configured or user-supplied GitHub URL to its origin ("" if invalid). */
export function originOf(url: string | undefined | null): string {
  if (!url) return '';
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    return u.origin;
  } catch {
    return '';
  }
}

export function loadConfig(env: Record<string, string | undefined> = process.env): {
  config: Config;
  problems: string[];
} {
  const isProduction = env.NODE_ENV === 'production';
  const problems: string[] = [];

  const secret = (name: string, devDefault: string, minLength = 32): string => {
    const value = env[name];
    if (value && (!isProduction || value.length >= minLength)) return value;
    if (isProduction) {
      problems.push(`${name} must be set to a random value of at least ${minLength} characters`);
      return '';
    }
    return value || devDefault;
  };
  const required = (name: string, devDefault: string): string => {
    const value = env[name];
    if (value) return value;
    if (isProduction) problems.push(`${name} must be set`);
    return devDefault;
  };

  const enterpriseUrl = originOf(env.GITHUB_ENTERPRISE_URL);
  if (env.GITHUB_ENTERPRISE_URL && !enterpriseUrl)
    problems.push('GITHUB_ENTERPRISE_URL is not a valid URL');
  if (isProduction && enterpriseUrl && !enterpriseUrl.startsWith('https://')) {
    problems.push('GITHUB_ENTERPRISE_URL must use https');
  }
  const enterprise =
    enterpriseUrl && env.GITHUB_ENTERPRISE_CLIENT_ID && env.GITHUB_ENTERPRISE_CLIENT_SECRET
      ? {
          url: enterpriseUrl,
          clientId: env.GITHUB_ENTERPRISE_CLIENT_ID,
          clientSecret: env.GITHUB_ENTERPRISE_CLIENT_SECRET,
        }
      : null;
  if (enterpriseUrl && !enterprise) {
    problems.push(
      'GITHUB_ENTERPRISE_URL needs GITHUB_ENTERPRISE_CLIENT_ID and GITHUB_ENTERPRISE_CLIENT_SECRET',
    );
  }

  const githubConfigured = !!(env.GITHUB_CLIENT_ID || enterprise);
  if (
    isProduction &&
    githubConfigured &&
    !/^[0-9a-f]{64}$/i.test(env.GITHUB_TOKEN_ENCRYPTION_KEY ?? '')
  ) {
    problems.push(
      'GITHUB_TOKEN_ENCRYPTION_KEY must be 64 hex characters when GitHub is configured',
    );
  }

  if (!env.MIRO_CLIENT_ID !== !env.MIRO_CLIENT_SECRET) {
    problems.push('Signing in with Miro needs MIRO_CLIENT_ID and MIRO_CLIENT_SECRET together');
  }
  const miroUrl = (name: string, usual: string): string => {
    const url = originOf(env[name]);
    if (env[name] && !url) problems.push(`${name} is not a valid URL`);
    if (isProduction && url && !url.startsWith('https://')) problems.push(`${name} must use https`);
    return url || usual;
  };

  // GitHub App (PR checks): all three secrets, or none
  const appParts = [env.GITHUB_APP_ID, env.GITHUB_APP_PRIVATE_KEY, env.GITHUB_APP_WEBHOOK_SECRET];
  let githubApp: GitHubAppConfig | null = null;
  if (appParts.some(Boolean)) {
    if (!appParts.every(Boolean)) {
      problems.push(
        'The GitHub App needs GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY and GITHUB_APP_WEBHOOK_SECRET together',
      );
    } else {
      // Render and .env files often hold the PEM on one line with \n escapes
      const privateKey = env.GITHUB_APP_PRIVATE_KEY!.replace(/\\n/g, '\n');
      if (!/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(privateKey)) {
        problems.push('GITHUB_APP_PRIVATE_KEY must be the PEM private key GitHub generated');
      }
      if (isProduction && env.GITHUB_APP_WEBHOOK_SECRET!.length < 16) {
        problems.push('GITHUB_APP_WEBHOOK_SECRET must be at least 16 characters');
      }
      const apiUrl = (env.GITHUB_APP_API_URL || 'https://api.github.com').replace(/\/+$/, '');
      if (isProduction && !apiUrl.startsWith('https://')) {
        problems.push('GITHUB_APP_API_URL must use https');
      }
      githubApp = {
        appId: env.GITHUB_APP_ID!,
        privateKey,
        webhookSecret: env.GITHUB_APP_WEBHOOK_SECRET!,
        slug: env.GITHUB_APP_SLUG || null,
        apiUrl,
        webUrl: originOf(env.GITHUB_APP_WEB_URL) || 'https://github.com',
      };
    }
  }

  const trustProxy = parseTrustProxy(env.TRUST_PROXY);
  // "true" trusts every hop, so the client address becomes whatever the client
  // put first in X-Forwarded-For: every rate limit could be dodged
  if (isProduction && trustProxy === true) {
    problems.push(
      'TRUST_PROXY=true trusts any X-Forwarded-For a client sends: set the number of proxies in front of the API (usually 1) or their addresses',
    );
  }

  const provider = (env.MAIL_PROVIDER ?? (isProduction ? 'none' : 'log')).toLowerCase();
  if (!['resend', 'postmark', 'smtp', 'log', 'outbox', 'none'].includes(provider)) {
    problems.push('MAIL_PROVIDER must be resend, postmark, smtp, log, outbox or none');
  }
  const smtpUrl = env.SMTP_URL ?? '';
  if (provider === 'smtp') {
    let valid: boolean;
    try {
      valid = ['smtp:', 'smtps:'].includes(new URL(smtpUrl).protocol);
    } catch {
      valid = false;
    }
    if (!valid) {
      problems.push(
        'MAIL_PROVIDER=smtp needs SMTP_URL, e.g. smtp://user:password@smtp.example.com:587',
      );
    }
  }
  const mailKey =
    provider === 'resend'
      ? env.RESEND_API_KEY
      : provider === 'postmark'
        ? env.POSTMARK_SERVER_TOKEN
        : '';
  if ((provider === 'resend' || provider === 'postmark') && !mailKey) {
    problems.push(
      `MAIL_PROVIDER=${provider} needs ${provider === 'resend' ? 'RESEND_API_KEY' : 'POSTMARK_SERVER_TOKEN'}`,
    );
  }
  if ((provider === 'resend' || provider === 'postmark' || provider === 'smtp') && !env.MAIL_FROM) {
    problems.push('MAIL_FROM must be set (e.g. "MavisDraw <notifications@yourdomain.com>")');
  }

  // Serving the app too: its address is this server's (Render says what that
  // is). CORS_ORIGIN then only names another site allowed to call the API (a
  // static site left from a two-site setup), never where the app is
  const webDist = env.WEB_DIST?.trim() ? resolvePath(env.WEB_DIST.trim()) : null;
  const appAddress = webDist
    ? (env.APP_URL ?? env.RENDER_EXTERNAL_URL)
    : (env.APP_URL ?? env.CORS_ORIGIN);
  if (webDist && isProduction && !appAddress) {
    problems.push('WEB_DIST needs APP_URL: the address people open the app at');
  }
  const appUrl = (appAddress ?? 'http://localhost:3000').replace(/\/+$/, '');

  // ── Single sign-on (OpenID Connect) ──────────────────────
  let oidc: OidcConfig | null = null;
  const oidcParts = [env.OIDC_ISSUER, env.OIDC_CLIENT_ID, env.OIDC_CLIENT_SECRET];
  if (oidcParts.some(Boolean)) {
    if (!oidcParts.every(Boolean)) {
      problems.push(
        'Single sign-on needs OIDC_ISSUER, OIDC_CLIENT_ID and OIDC_CLIENT_SECRET together',
      );
    } else {
      const issuer = env.OIDC_ISSUER!.trim().replace(/\/+$/, '');
      let issuerOk: boolean;
      try {
        issuerOk = ['https:', 'http:'].includes(new URL(issuer).protocol);
      } catch {
        issuerOk = false;
      }
      if (!issuerOk) problems.push("OIDC_ISSUER must be the provider's issuer URL");
      else if (isProduction && !issuer.startsWith('https://')) {
        problems.push('OIDC_ISSUER must use https');
      }
      oidc = {
        issuer,
        clientId: env.OIDC_CLIENT_ID!.trim(),
        clientSecret: env.OIDC_CLIENT_SECRET!,
        name: env.OIDC_NAME?.trim() || 'single sign-on',
        scopes: env.OIDC_SCOPES?.trim() || 'openid email profile',
        allowedDomains: (env.OIDC_ALLOWED_DOMAINS ?? '')
          .split(',')
          .map((d) => d.trim().toLowerCase().replace(/^@/, ''))
          .filter(Boolean),
        redirectUri: env.OIDC_REDIRECT_URI?.trim() || null,
        trustEmail: env.OIDC_TRUST_EMAIL?.trim().toLowerCase() === 'true',
        ssoOnly: env.SSO_ONLY?.trim().toLowerCase() === 'true',
      };
    }
  } else if (env.SSO_ONLY?.trim().toLowerCase() === 'true') {
    problems.push(
      'SSO_ONLY=true needs single sign-on set up (OIDC_ISSUER, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET)',
    );
  }
  const config: Config = {
    isProduction,
    databaseUrl: required('DATABASE_URL', DEV.databaseUrl),
    jwtSecret: secret('JWT_SECRET', DEV.jwtSecret),
    cookieSecret: secret('COOKIE_SECRET', DEV.cookieSecret),
    // The app on this server's own address needs no CORS
    corsOrigin: webDist
      ? (env.CORS_ORIGIN ?? appUrl)
      : required('CORS_ORIGIN', 'http://localhost:3000'),
    trustProxy,
    logLevel: env.LOG_LEVEL ?? 'info',
    appUrl,
    webDist,
    cookieSecure:
      env.COOKIE_SECURE !== undefined
        ? env.COOKIE_SECURE.trim().toLowerCase() === 'true'
        : appUrl.startsWith('https://'),
    mail: {
      provider: provider as Config['mail']['provider'],
      from: env.MAIL_FROM ?? 'MavisDraw <notifications@localhost>',
      apiKey: mailKey ?? '',
      smtpUrl,
    },
    github: {
      redirectUri: env.GITHUB_REDIRECT_URI ?? `${appUrl}/oauth/github/callback.html`,
      cloud: {
        url: 'https://github.com',
        clientId: env.GITHUB_CLIENT_ID ?? '',
        clientSecret: env.GITHUB_CLIENT_SECRET ?? '',
      },
      enterprise,
    },
    miro: {
      apiUrl: miroUrl('MIRO_API_URL', 'https://api.miro.com'),
      webUrl: miroUrl('MIRO_WEB_URL', 'https://miro.com'),
      clientId: env.MIRO_CLIENT_ID ?? '',
      clientSecret: env.MIRO_CLIENT_SECRET ?? '',
      redirectUri: env.MIRO_REDIRECT_URI ?? `${appUrl}/oauth/miro/callback.html`,
    },
    githubApp,
    oidc,
  };
  return { config, problems };
}

const loaded = loadConfig();
export const config = loaded.config;

/** Stop the server from starting with an unsafe production configuration. */
export function assertValidConfig(): void {
  if (loaded.problems.length > 0) {
    throw new Error(`Invalid configuration:\n  - ${loaded.problems.join('\n  - ')}`);
  }
}
