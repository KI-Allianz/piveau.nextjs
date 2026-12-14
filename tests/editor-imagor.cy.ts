describe("editor imagor integration", () => {
  beforeEach(() => {
    cy.visit("/en/editor?catalogueId=catalog1");
  });

  it("inserts a linked image through the image button", () => {
    cy.get('button[aria-label="Insert image"]:visible', {
      timeout: 15000,
    }).click();

    cy.get('input[placeholder="https://example.org/image.jpg"]').type(
      "https://example.com/image.png",
    );
    cy.get('input[placeholder="Describe the image (optional)"]').type(
      "Example image",
    );
    cy.contains("button", "Insert").click();

    cy.get('#description-en img[src^="/images/"]', { timeout: 15000 })
      .should("exist")
      .and("have.attr", "alt", "Example image");
  });

  it("disables saving while raw HTML is open and applies it on switch back", () => {
    cy.get('button[aria-label="Edit raw HTML"]:visible').click();

    cy.get('textarea[aria-label="Raw HTML"]:visible').should("be.visible");
    cy.contains("Saving is disabled while raw HTML is open").should(
      "be.visible",
    );
    cy.get('button[type="submit"]').should("be.disabled");
    cy.contains("button", "Publish").should("be.disabled");

    const html =
      '<div><p>First</p><p>Second <strong>bold</strong></p><img src="https://example.com/image.png" alt="Raw image"></div>';

    cy.get('textarea[aria-label="Raw HTML"]:visible')
      .clear()
      .type(html, { parseSpecialCharSequences: false });

    cy.get('button[aria-label="Edit raw HTML"]:visible').click();

    cy.get('textarea[aria-label="Raw HTML"]:visible', {
      timeout: 15000,
    }).should("not.exist");

    cy.get('button[type="submit"]').should("not.be.disabled");
    cy.get("#description-en").should("contain", "First");
    cy.get("#description-en").should("contain", "Second");
    cy.get('#description-en img[src^="/images/"]').should("exist");
  });
});
