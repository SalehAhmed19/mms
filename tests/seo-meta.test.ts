import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  PUBLIC_BRAND_BN,
  PUBLIC_BRAND_EN,
  buildPublicSeoMetadata,
  injectPublicSeoIntoHtml,
} from "../src/lib/seoMeta";

describe("Public Website Link-Share SEO & OpenGraph Metadata", () => {
  it("never exposes Mentorium Management System in index.html or generated public metadata", () => {
    const indexHtml = fs.readFileSync(
      path.resolve(process.cwd(), "index.html"),
      "utf-8",
    );
    assert.ok(
      !/Management System/i.test(indexHtml),
      "index.html must not contain Management System",
    );
    assert.ok(
      indexHtml.includes(PUBLIC_BRAND_EN),
      "index.html must include Mentorium: Institiute of Excellence",
    );
    assert.ok(
      indexHtml.includes(PUBLIC_BRAND_BN),
      "index.html must include Bangla Institiute of Excellence title",
    );
    assert.ok(
      indexHtml.includes("og:description"),
      "index.html must include og:description",
    );
    assert.ok(
      indexHtml.includes("twitter:description"),
      "index.html must include twitter:description",
    );
    assert.ok(
      indexHtml.includes("application/ld+json"),
      "index.html must include JSON-LD structured data",
    );
  });

  it("dynamically injects updated campus address and safely escapes special HTML characters", () => {
    const indexHtml = fs.readFileSync(
      path.resolve(process.cwd(), "index.html"),
      "utf-8",
    );
    const injected = injectPublicSeoIntoHtml(
      indexHtml,
      {
        addressBn: "বাড়ি ১২, রোড ৫, ধানমন্ডি, ঢাকা",
        addressEn: "House 12, Road 5, Dhanmondi, Dhaka <Main Campus>",
        helplinePhone: "01410-419239",
      },
      "https://mentorium.example/",
    );

    assert.ok(injected.includes("বাড়ি ১২, রোড ৫, ধানমন্ডি, ঢাকা"));
    assert.ok(
      injected.includes(
        "House 12, Road 5, Dhanmondi, Dhaka &lt;Main Campus&gt;",
      ),
    );
    assert.ok(
      !injected.includes("<Main Campus>"),
      "raw angle brackets must be escaped in HTML attributes",
    );
    assert.ok(!/Management System/i.test(injected));

    const meta = buildPublicSeoMetadata({ addressBn: "উত্তরা সেক্টর ৭, ঢাকা" });
    assert.ok(meta.ogDescription.includes("উত্তরা সেক্টর ৭, ঢাকা"));
    assert.ok(meta.ogDescription.includes(PUBLIC_BRAND_BN));
  });
});
