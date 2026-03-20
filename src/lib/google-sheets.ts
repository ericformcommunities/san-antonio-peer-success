/**
 * Google Sheets data fetcher for San Antonio Peer Success.
 *
 * Uses a Google Cloud Service Account to authenticate with the Sheets API v4.
 * Built on fetch() + Web Crypto API — fully compatible with Cloudflare Workers,
 * Node.js, and edge runtimes (no googleapis npm dependency needed).
 *
 * Setup:
 *  1. Create a Google Cloud project and enable the Sheets API.
 *  2. Create a Service Account and download the JSON key file.
 *  3. Set GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY, and GOOGLE_SHEET_ID in .env
 *  4. Share the Google Sheet with the service account email (Viewer access).
 */

const SHEET_ID = import.meta.env.GOOGLE_SHEET_ID;
const SERVICE_ACCOUNT_EMAIL = import.meta.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;

// Handle private key from various environments:
// - .env files: literal \n characters that need replacing
// - Cloudflare secrets: may already have real newlines
const _rawKey = import.meta.env.GOOGLE_PRIVATE_KEY ?? "";
const PRIVATE_KEY_RAW = _rawKey.includes("\\n") ? _rawKey.replace(/\\n/g, "\n") : _rawKey;

// Build-time diagnostics (visible in Cloudflare build logs)
console.log(`[google-sheets] SHEET_ID: ${SHEET_ID ? "set" : "MISSING"}`);
console.log(`[google-sheets] SERVICE_ACCOUNT_EMAIL: ${SERVICE_ACCOUNT_EMAIL ? "set" : "MISSING"}`);
console.log(`[google-sheets] PRIVATE_KEY: ${PRIVATE_KEY_RAW ? `set (${PRIVATE_KEY_RAW.length} chars, starts with ${PRIVATE_KEY_RAW.substring(0, 20)}...)` : "MISSING"}`);

// ── JWT + OAuth token generation (Web Crypto API) ─────────────

/**
 * Base64url encode a Uint8Array or string.
 */
function base64url(input: Uint8Array | string): string {
  const bytes =
    typeof input === "string" ? new TextEncoder().encode(input) : input;
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/**
 * Import a PEM-encoded PKCS#8 private key for RS256 signing.
 * Handles various input formats: JSON-escaped, raw PEM, with/without markers.
 */
async function importPrivateKey(pem: string): Promise<CryptoKey> {
  // Strip surrounding quotes if present (from JSON copy-paste)
  let cleaned = pem.trim();
  if (cleaned.startsWith('"') && cleaned.endsWith('"')) {
    cleaned = cleaned.slice(1, -1);
  }
  // Replace any remaining literal \n sequences with real newlines
  cleaned = cleaned.replace(/\\n/g, "\n");

  // Remove PEM headers/footers and all whitespace
  const pemBody = cleaned
    .replace(/-----BEGIN [A-Z ]+-----/g, "")
    .replace(/-----END [A-Z ]+-----/g, "")
    .replace(/\s/g, "");

  const binaryString = atob(pemBody);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }

  return crypto.subtle.importKey(
    "pkcs8",
    bytes.buffer,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
}

/**
 * Create a signed JWT and exchange it for a Google OAuth2 access token.
 */
async function getAccessToken(scope: string): Promise<string> {
  if (!SERVICE_ACCOUNT_EMAIL || !PRIVATE_KEY_RAW) {
    throw new Error("Missing Google service account credentials");
  }

  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT" };
  const payload = {
    iss: SERVICE_ACCOUNT_EMAIL,
    scope,
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  };

  const headerB64 = base64url(JSON.stringify(header));
  const payloadB64 = base64url(JSON.stringify(payload));
  const signingInput = `${headerB64}.${payloadB64}`;

  const key = await importPrivateKey(PRIVATE_KEY_RAW);
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(signingInput)
  );

  const jwt = `${signingInput}.${base64url(new Uint8Array(signature))}`;

  // Exchange JWT for access token
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });

  if (!tokenRes.ok) {
    const errorBody = await tokenRes.text();
    throw new Error(
      `Token exchange failed (${tokenRes.status}): ${errorBody}`
    );
  }

  const tokenData = (await tokenRes.json()) as { access_token: string };
  return tokenData.access_token;
}

// ── Token cache (reuse within a single build) ─────────────────

let cachedToken: string | null = null;
let tokenExpiry = 0;

async function getCachedToken(scope: string): Promise<string> {
  const now = Date.now();
  if (cachedToken && now < tokenExpiry) return cachedToken;

  cachedToken = await getAccessToken(scope);
  tokenExpiry = now + 50 * 60 * 1000; // refresh 10 min before expiry
  return cachedToken;
}

// ── Sheet fetcher ─────────────────────────────────────────────

interface SheetRow {
  [key: string]: string;
}

/**
 * Fetches a named tab from the Google Sheet and returns rows as objects.
 * The first row is treated as column headers.
 */
async function fetchSheet(tabName: string): Promise<SheetRow[]> {
  try {
    if (!SHEET_ID) {
      console.warn(`Skipping sheet "${tabName}" — GOOGLE_SHEET_ID not set`);
      return [];
    }

    const token = await getCachedToken(
      "https://www.googleapis.com/auth/spreadsheets.readonly"
    );
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${encodeURIComponent(tabName)}`;

    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!response.ok) {
      const errorBody = await response.text();
      console.error(
        `Failed to fetch sheet "${tabName}": ${response.status} — ${errorBody}`
      );
      return [];
    }

    const data = (await response.json()) as { values?: string[][] };
    const rows: string[][] = data.values ?? [];

    if (rows.length < 2) return [];

    const headers = rows[0].map((h: string) =>
      h.trim().toLowerCase().replace(/\s+/g, "_")
    );

    return rows.slice(1).map((row: string[]) => {
      const obj: SheetRow = {};
      headers.forEach((header: string, i: number) => {
        obj[header] = row[i]?.trim() ?? "";
      });
      return obj;
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Failed to fetch sheet "${tabName}": ${message}`);
    return [];
  }
}

/**
 * Appends a row to a sheet tab. Used by the form submission API route.
 * Requires the spreadsheets (read/write) scope.
 */
export async function appendToSheet(
  tabName: string,
  values: string[]
): Promise<boolean> {
  try {
    if (!SHEET_ID) {
      console.error("Cannot append — GOOGLE_SHEET_ID not set");
      return false;
    }

    const token = await getAccessToken(
      "https://www.googleapis.com/auth/spreadsheets"
    );
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${encodeURIComponent(tabName)}!A:A:append?valueInputOption=USER_ENTERED`;

    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ values: [values] }),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      console.error(
        `Failed to append to "${tabName}": ${response.status} — ${errorBody}`
      );
      return false;
    }

    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Failed to append to "${tabName}": ${message}`);
    return false;
  }
}

// ── Typed interfaces ──────────────────────────────────────────

export interface Partner {
  name: string;
  logo_filename: string;
  email: string;
  phone: string;
  address: string;
  website: string;
  lat: number;
  lng: number;
  description: string;
}

export interface ServiceLocation {
  name: string;
  address: string;
  phone: string;
  website: string;
  email: string;
  lat: number;
  lng: number;
  category: string;
}

export interface EventItem {
  type: string;
  title: string;
  description: string;
  frequency: string;
  datetime: string;
  location: string;
  zoom_link: string;
  map_embed_url: string;
  active: boolean;
}

export interface Testimonial {
  quote: string;
  name: string;
  title: string;
  page: string;
}

export interface FAQItem {
  question: string;
  answer: string;
  order: number;
}

export interface PROSEService {
  title: string;
  description: string;
  icon: string;
  order: number;
}

// ── Data fetchers ─────────────────────────────────────────────

export async function getPartners(): Promise<Partner[]> {
  const rows = await fetchSheet("Partners");
  return rows.map((r) => ({
    name: r.name,
    logo_filename: r.logo_filename,
    email: r.email,
    phone: r.phone,
    address: r.address,
    website: r.website,
    lat: parseFloat(r.lat) || 0,
    lng: parseFloat(r.lng) || 0,
    description: r.description ?? "",
  }));
}

export async function getServices(): Promise<ServiceLocation[]> {
  const rows = await fetchSheet("Services");
  return rows.map((r) => ({
    name: r.name,
    address: r.address,
    phone: r.phone,
    website: r.website,
    email: r.email,
    lat: parseFloat(r.lat) || 0,
    lng: parseFloat(r.lng) || 0,
    category: r.category,
  }));
}

export async function getEvents(): Promise<EventItem[]> {
  const rows = await fetchSheet("Events");
  return rows.map((r) => ({
    type: r.type,
    title: r.title,
    description: r.description,
    frequency: r.frequency,
    datetime: r.datetime,
    location: r.location,
    zoom_link: r.zoom_link,
    map_embed_url: r.map_embed_url,
    active: r.active?.toLowerCase() === "yes",
  }));
}

export async function getTestimonials(): Promise<Testimonial[]> {
  const rows = await fetchSheet("Testimonials");
  return rows.map((r) => ({
    quote: r.quote,
    name: r.name,
    title: r.title,
    page: r.page,
  }));
}

export async function getFAQ(): Promise<FAQItem[]> {
  const rows = await fetchSheet("FAQ");
  return rows
    .map((r) => ({
      question: r.question,
      answer: r.answer,
      order: parseInt(r.order, 10) || 0,
    }))
    .sort((a, b) => a.order - b.order);
}

export async function getPROSEServices(): Promise<PROSEService[]> {
  const rows = await fetchSheet("PROSE_Services");
  return rows
    .map((r) => ({
      title: r.title,
      description: r.description,
      icon: r.icon ?? "",
      order: parseInt(r.order, 10) || 0,
    }))
    .sort((a, b) => a.order - b.order);
}
