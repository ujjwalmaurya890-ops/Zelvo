import { test, expect } from "@playwright/test";

test.describe("ZELVO Jaipur Homepage & Minimap", () => {
  test("renders ZELVO branding, Jaipur zones, AI button, and expands minimap", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /Your neighbourhood, reimagined/i })
    ).toBeVisible();
    await expect(page.getByText("ZELVO").first()).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Open ZELVO AI Assistant/i })
    ).toBeVisible();

    await page.getByRole("button", { name: /Vaishali Nagar/i }).first().click();
    await expect(page.getByText(/302021/).first()).toBeVisible();

    await page.getByRole("button", { name: /Expand Full Map/i }).click();
    await expect(
      page.getByRole("button", { name: /Close Full Map/i })
    ).toBeVisible();
  });
});
