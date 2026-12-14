import {
  collectPastedImageSources,
  looksLikeHtml,
  prepareRichTextHtml,
  rewritePastedImages,
  sanitizePastedHtml,
} from "../src/lib/imagor/paste";
import { sanitizeDescriptionHtml } from "../src/lib/imagor/render";

describe("imagor paste rewriting", () => {
  it("prefers lazy sources and rewrites them to signed URLs", () => {
    const html = `
      <p>Intro</p>
      <img
        src="data:image/gif;base64,R0lGODlhAQABAAAAACw="
        data-src="https://cdn.example.org/photo.jpg"
        alt="Photo"
        width="800"
        height="600"
        srcset="https://cdn.example.org/photo-2x.jpg 2x"
      >
    `;

    expect(collectPastedImageSources(html)).to.deep.equal([
      "https://cdn.example.org/photo.jpg",
    ]);

    const rewritten = rewritePastedImages(
      html,
      new Map([
        ["https://cdn.example.org/photo.jpg", "/images/sig/path"],
      ]),
    );

    expect(rewritten).to.contain('src="/images/sig/path"');
    expect(rewritten).to.contain(
      'data-imagor-source="https://cdn.example.org/photo.jpg"',
    );
    expect(rewritten).to.contain('alt="Photo"');
    expect(rewritten).to.contain('width="800"');
    expect(rewritten).to.contain('loading="lazy"');
    expect(rewritten).not.to.contain("srcset");
    expect(rewritten).not.to.contain("data-src");
    expect(rewritten).not.to.contain("data:image");
  });

  it("uses protocol-relative and srcset sources", () => {
    const html = `
      <img src="//cdn.example.org/a.jpg">
      <img srcset="https://cdn.example.org/small.jpg 400w, https://cdn.example.org/large.jpg 1200w">
    `;

    expect(collectPastedImageSources(html)).to.have.members([
      "https://cdn.example.org/a.jpg",
      "https://cdn.example.org/large.jpg",
    ]);
  });

  it("removes images that could not be signed", () => {
    const html = `<p>Text</p><img src="https://cdn.example.org/missing.jpg">`;

    const rewritten = rewritePastedImages(html, new Map());

    expect(rewritten).to.contain("Text");
    expect(rewritten).not.to.contain("<img");
    expect(rewritten).not.to.contain("cdn.example.org");
  });

  it("drops frames, scripts and inline styles from pasted HTML", () => {
    const sanitized = sanitizePastedHtml(`
      <iframe src="https://example.org/embed"></iframe>
      <script>alert(1)</script>
      <p style="background-image:url(https://example.org/track.png)">Text</p>
    `);

    expect(sanitized).to.contain("Text");
    expect(sanitized).not.to.contain("iframe");
    expect(sanitized).not.to.contain("script");
    expect(sanitized).not.to.contain("style=");
    expect(sanitized).not.to.contain("example.org");
  });

  it("keeps only same-origin images when rendering stored HTML", () => {
    const sanitized = sanitizeDescriptionHtml(`
      <img src="/images/sig/path" srcset="https://example.org/a.jpg 2x">
      <img src="https://example.org/external.jpg">
      <img src="/api/uploader/download/id/file.png">
    `);

    expect(sanitized).to.contain('src="/images/sig/path"');
    expect(sanitized).to.contain('src="/api/uploader/download/id/file.png"');
    expect(sanitized).to.not.contain("external.jpg");
    expect(sanitized).not.to.contain("srcset");
  });
});

describe("prepareRichTextHtml", () => {
  const signer = async (sources: string[]) =>
    sources.map((source) => ({
      source,
      url: source.includes("missing") ? null : "/images/sig/image",
    }));

  it("drops failed images by default and reports the count", async () => {
    const prepared = await prepareRichTextHtml(
      `
        <p>Intro</p>
        <img src="https://cdn.example.org/good.jpg">
        <img src="https://cdn.example.org/missing.jpg">
      `,
      signer,
    );

    expect(prepared.failed).to.equal(1);
    expect(prepared.skipped).to.equal(0);
    expect(prepared.html).to.contain("cdn.example.org/good.jpg");
    expect(prepared.html).to.contain('src="/images/sig/image"');
    expect(prepared.html).not.to.contain("missing.jpg");
  });

  it("can keep failed images for raw HTML editing", async () => {
    const prepared = await prepareRichTextHtml(
      `<img src="https://cdn.example.org/missing.jpg">`,
      signer,
      { dropUnsigned: false },
    );

    expect(prepared.failed).to.equal(1);
    expect(prepared.html).to.contain("missing.jpg");
    expect(prepared.html).to.contain("<img");
  });

  it("reports images over the per-paste limit", async () => {
    const prepared = await prepareRichTextHtml(
      `
        <img src="https://cdn.example.org/one.jpg">
        <img src="https://cdn.example.org/two.jpg">
      `,
      signer,
      { maxImages: 1 },
    );

    expect(prepared.failed).to.equal(1);
    expect(prepared.skipped).to.equal(1);
  });
});

describe("looksLikeHtml", () => {
  it("recognises HTML fragments and images", () => {
    expect(looksLikeHtml("<div><p>Hello</p></div>")).to.equal(true);
    expect(looksLikeHtml("<p>Hello</p>")).to.equal(true);
    expect(looksLikeHtml('<img src="https://example.org/a.jpg">')).to.equal(
      true,
    );
  });

  it("leaves plain text and bare tags alone", () => {
    expect(looksLikeHtml("Hello world")).to.equal(false);
    expect(looksLikeHtml("<div>")).to.equal(false);
    expect(looksLikeHtml("a < b and c > d")).to.equal(false);
  });
});

describe("imagor signing endpoint", () => {
  it("returns a padded signature and rejects private hosts per item", () => {
    cy.request({
      method: "POST",
      url: "/api/trpc/imagor.signImages?batch=1",
      failOnStatusCode: false,
      body: {
        "0": {
          json: {
            sources: [
              "https://example.com/image.png?x=1&y=2",
              "http://127.0.0.1/private.png",
            ],
          },
        },
      },
    }).then((response) => {
      const payload = response.body?.[0];

      if (payload?.error?.data?.code === "PRECONDITION_FAILED") {
        cy.log("IMAGOR_SECRET is not configured; skipping signature assertion");
        return;
      }

      const images = payload?.result?.data?.json?.images;
      if (!Array.isArray(images)) {
        throw new Error(
          `Unexpected imagor sign response: ${JSON.stringify(response.body)}`,
        );
      }

      expect(images[0].url).to.match(/^\/images\/[A-Za-z0-9_-]+=\//);
      expect(images[0].url).to.contain(
        "fit-in/1600x0/filters:quality(80)/b64:",
      );
      expect(images[1].url).to.equal(null);
      expect(images[1].error).to.be.a("string");
    });
  });
});
