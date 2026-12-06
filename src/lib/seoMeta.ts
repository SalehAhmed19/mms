import type { WebsiteSettings } from "../types/mms";
import { DEFAULT_WEBSITE_SETTINGS } from "./publicWebsite";

export interface PublicSeoMetadata {
  title: string;
  description: string;
  ogTitle: string;
  ogDescription: string;
  siteName: string;
  addressEn: string;
  addressBn: string;
  telephone: string;
  email: string;
  jsonLd: string;
}

export const PUBLIC_BRAND_EN = "Mentorium: Institute of Excellence";
export const PUBLIC_BRAND_BN = "মেন্টরিয়াম: ইন্সটিটিউট অফ এক্সেলেন্স";

export function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeJsonForScriptTag(json: string): string {
  return json
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

export function buildPublicSeoMetadata(
  websiteSettings?: Partial<WebsiteSettings> | null,
  canonicalUrl?: string,
): PublicSeoMetadata {
  const addressEn =
    (websiteSettings?.addressEn || "").trim() ||
    DEFAULT_WEBSITE_SETTINGS.addressEn;
  const addressBn =
    (websiteSettings?.addressBn || "").trim() ||
    DEFAULT_WEBSITE_SETTINGS.addressBn;
  const telephone =
    (websiteSettings?.helplinePhone || "").trim() ||
    DEFAULT_WEBSITE_SETTINGS.helplinePhone;
  const email =
    (websiteSettings?.email || "").trim() ||
    DEFAULT_WEBSITE_SETTINGS.email ||
    "";

  const title = `${PUBLIC_BRAND_EN} | ${PUBLIC_BRAND_BN}`;
  const ogTitle = `${PUBLIC_BRAND_EN} — ${PUBLIC_BRAND_BN}`;
  const description = `${PUBLIC_BRAND_BN} (${PUBLIC_BRAND_EN}) — ৬ষ্ঠ–১২শ শ্রেণি, এসএসসি ও এইচএসসি একাডেমিক কোচিং ও মেন্টরশিপ। ঠিকানা: ${addressBn} (${addressEn})।`;
  const ogDescription = `${PUBLIC_BRAND_BN} — ঠিকানা: ${addressBn}। ৬ষ্ঠ–১২শ শ্রেণি, এসএসসি ও এইচএসসি একাডেমিক কোচিং ও মেন্টরশিপ।`;

  const schemaObj: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "EducationalOrganization",
    name: PUBLIC_BRAND_EN,
    alternateName: PUBLIC_BRAND_BN,
    description,
    telephone,
    email,
    address: {
      "@type": "PostalAddress",
      streetAddress: addressEn,
      addressCountry: "BD",
    },
  };
  if (canonicalUrl) {
    schemaObj.url = canonicalUrl;
  }

  return {
    title,
    description,
    ogTitle,
    ogDescription,
    siteName: PUBLIC_BRAND_EN,
    addressEn,
    addressBn,
    telephone,
    email,
    jsonLd: escapeJsonForScriptTag(JSON.stringify(schemaObj)),
  };
}

/**
 * Replaces the SEO/OpenGraph/Twitter meta tags & JSON-LD block in index.html
 * so social link previews (WhatsApp, Facebook, Messenger, X, Google) always
 * render "Mentorium: Institute of Excellence" + the live campus address.
 */
export function injectPublicSeoIntoHtml(
  html: string,
  websiteSettings?: Partial<WebsiteSettings> | null,
  canonicalUrl?: string,
): string {
  const meta = buildPublicSeoMetadata(websiteSettings, canonicalUrl);
  const t = escapeHtmlAttr(meta.title);
  const d = escapeHtmlAttr(meta.description);
  const ogT = escapeHtmlAttr(meta.ogTitle);
  const ogD = escapeHtmlAttr(meta.ogDescription);
  const site = escapeHtmlAttr(meta.siteName);

  let out = html;
  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${t}</title>`);
  out = out.replace(
    /<meta\s+name="description"[\s\S]*?\/?>/i,
    `<meta name="description" content="${d}" />`,
  );
  out = out.replace(
    /<meta\s+property="og:title"[\s\S]*?\/?>/i,
    `<meta property="og:title" content="${ogT}" />`,
  );
  out = out.replace(
    /<meta\s+property="og:description"[\s\S]*?\/?>/i,
    `<meta property="og:description" content="${ogD}" />`,
  );
  out = out.replace(
    /<meta\s+property="og:site_name"[\s\S]*?\/?>/i,
    `<meta property="og:site_name" content="${site}" />`,
  );
  out = out.replace(
    /<meta\s+name="twitter:title"[\s\S]*?\/?>/i,
    `<meta name="twitter:title" content="${ogT}" />`,
  );
  out = out.replace(
    /<meta\s+name="twitter:description"[\s\S]*?\/?>/i,
    `<meta name="twitter:description" content="${ogD}" />`,
  );
  out = out.replace(
    /<script\s+type="application\/ld\+json">[\s\S]*?<\/script>/i,
    `<script type="application/ld+json">${meta.jsonLd}</script>`,
  );

  return out;
}
