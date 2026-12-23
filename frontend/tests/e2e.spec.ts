import { test, expect } from "@playwright/test";

test("landing page renders VideoMind AI brand and key sections", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Understand Any Video.")).toBeVisible();
  await expect(page.getByText("In Your Language.")).toBeVisible();
  await expect(page.getByPlaceholder("Paste a YouTube video URL (with captions)...")).toBeVisible();
  await expect(page.getByText("Local AI Privacy by Architecture")).toBeVisible();
});

test("register, login, and navigate protected pages", async ({ page }) => {
  const email = `e2e_${Date.now()}@example.com`;
  await page.goto("/register");
  await page.getByPlaceholder("Alex Kumar").fill("E2E Student");
  await page.getByPlaceholder("you@example.com").fill(email);
  await page.getByPlaceholder("••••••••").fill("SecurePass123!");
  await page.getByRole("button", { name: /Create Account/i }).click();

  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByText(/Welcome back, E2E Student/i)).toBeVisible();

  await page.goto("/process");
  await expect(page.getByText("New Video Analysis")).toBeVisible();

  await page.goto("/history");
  await expect(page.getByText("Processing History")).toBeVisible();

  await page.goto("/settings");
  await expect(page.getByText("Local AI Engine Status")).toBeVisible();
});
