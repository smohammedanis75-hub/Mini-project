import { NextResponse } from "next/server";

/**
 * Server-side part lookup.
 *
 * DigiKey's Product Information API needs an OAuth2 client id and secret. Both
 * live in server environment variables and never reach the browser:
 *
 *   DIGIKEY_CLIENT_ID=...
 *   DIGIKEY_CLIENT_SECRET=...
 *
 * Until those are set, this route reports `configured: false` and the UI shows
 * the supplier search links instead. It never invents a price or a stock count.
 */

interface DigikeyToken {
  access_token: string;
  expires_in: number;
}

interface CachedEntry {
  at: number;
  body: unknown;
}

const CACHE_TTL_MS = 1000 * 60 * 15;
const cache = new Map<string, CachedEntry>();

let token: { value: string; expiresAt: number } | null = null;

async function getToken(): Promise<string | null> {
  const clientId = process.env.DIGIKEY_CLIENT_ID;
  const clientSecret = process.env.DIGIKEY_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;
  if (token && token.expiresAt > Date.now() + 30_000) return token.value;

  try {
    const response = await fetch("https://api.digikey.com/services/oauth2/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: clientId,
        client_secret: clientSecret,
      }),
      cache: "no-store",
    });
    if (!response.ok) return null;
    const data = (await response.json()) as DigikeyToken;
    token = { value: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
    return token.value;
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const mpn = (url.searchParams.get("mpn") ?? "").trim();
  if (!mpn) {
    return NextResponse.json({ ok: false, configured: false, error: "A part number is required." }, { status: 400 });
  }

  const cached = cache.get(mpn);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return NextResponse.json(cached.body);
  }

  const accessToken = await getToken();
  if (!accessToken) {
    return NextResponse.json({
      ok: false,
      configured: false,
      mpn,
      error:
        "Live pricing is not configured. Set DIGIKEY_CLIENT_ID and DIGIKEY_CLIENT_SECRET on the server to enable it.",
    });
  }

  try {
    const response = await fetch("https://api.digikey.com/products/v4/search/keyword", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "X-DIGIKEY-Client-Id": process.env.DIGIKEY_CLIENT_ID!,
        Authorization: `Bearer ${accessToken}`,
        "X-DIGIKEY-Locale-Site": "US",
        "X-DIGIKEY-Locale-Currency": "USD",
        "X-DIGIKEY-Locale-Language": "en",
      },
      body: JSON.stringify({ Keywords: mpn, RecordCount: 5, RecordStartPosition: 0 }),
      cache: "no-store",
    });

    if (!response.ok) {
      return NextResponse.json({
        ok: false,
        configured: true,
        mpn,
        error: `DigiKey returned ${response.status}. Use the supplier links.`,
      });
    }

    const data = (await response.json()) as {
      Products?: {
        ManufacturerProductNumber?: string;
        Manufacturer?: { Value?: string };
        Description?: { ProductDescription?: string };
        QuantityAvailable?: number;
        ProductVariations?: { StandardPricing?: { BreakQuantity: number; UnitPrice: number; Currency?: string }[] }[];
      }[];
    };

    const best = data.Products?.[0];
    const pricing = best?.ProductVariations?.[0]?.StandardPricing?.[0];
    const body = {
      ok: true,
      configured: true,
      mpn: best?.ManufacturerProductNumber ?? mpn,
      manufacturer: best?.Manufacturer?.Value ?? null,
      description: best?.Description?.ProductDescription ?? null,
      availability: typeof best?.QuantityAvailable === "number" ? best.QuantityAvailable : null,
      price: pricing ? { amount: pricing.UnitPrice, currency: pricing.Currency ?? "USD", quantity: pricing.BreakQuantity } : null,
      supplier: "DigiKey",
      at: Date.now(),
    };
    cache.set(mpn, { at: Date.now(), body });
    return NextResponse.json(body);
  } catch {
    return NextResponse.json({
      ok: false,
      configured: true,
      mpn,
      error: "The supplier request failed. Use the supplier links.",
    });
  }
}
