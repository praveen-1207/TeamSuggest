import { isIP } from 'node:net';

function isLoopbackHost(hostname) {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  return host === 'localhost' || host === '::1' || (isIP(host) === 4 && host.split('.')[0] === '127');
}

export function assertLoopbackUrl(value, label) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${label} must be a local loopback URL`);
  }

  const loopback = isLoopbackHost(url.hostname);
  if (
    !['http:', 'https:'].includes(url.protocol)
    || url.username
    || url.password
    || !loopback
  ) {
    throw new Error(`${label} must target localhost or a loopback IP; remote targets are blocked`);
  }
  return url;
}

export function assertLoopbackDatabaseUrl(value, label) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${label} must be a local PostgreSQL URL`);
  }
  if (
    !['postgres:', 'postgresql:', 'postgresql+psycopg:'].includes(url.protocol)
    || !isLoopbackHost(url.hostname)
  ) {
    throw new Error(`${label} must target a loopback PostgreSQL server; remote targets are blocked`);
  }
  return url;
}
