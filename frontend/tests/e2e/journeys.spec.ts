import { expect, test, type Page } from "@playwright/test";

const PASSENGER_EMAIL = "passenger@e2e.lelaku.example.com";
const PASSWORD = "lelaku123";

async function loginAsPassenger(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(PASSENGER_EMAIL);
  await page.getByLabel("Kata sandi", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: /masuk|login/i }).click();
  await page.waitForURL("/");
}

test("TC-07 halaman terlindungi tanpa login diarahkan ke /login", async ({ page }) => {
  await page.goto("/trips");
  await expect(page).toHaveURL(/\/login$/);
});

test("TC-13 pencarian tanpa hasil menampilkan empty state", async ({ page }) => {
  // Jangan bergantung pada Nominatim saat CI; koordinat dikembalikan oleh route mock.
  await page.route("https://nominatim.openstreetmap.org/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([{ lat: "-8.5000", lon: "115.2000" }]),
    });
  });

  await loginAsPassenger(page);
  await page.goto("/trips");
  await page.getByLabel("Asal").fill("Lokasi tanpa trip");
  await page.getByLabel("Tujuan").fill("Lokasi tanpa trip");
  await page.getByRole("button", { name: "Cari perjalanan" }).click();

  await expect(page.getByRole("heading", { name: "Belum ada perjalanan" })).toBeVisible();
  await expect(page.getByText("Tidak ada perjalanan yang cocok dengan pencarianmu.")).toBeVisible();
});

test("TC-17 detail trip menampilkan kategori risiko dan faktor", async ({ page }) => {
  await loginAsPassenger(page);
  await page.goto("/trips");
  await page.getByRole("link", { name: "Lihat detail" }).first().click();
  await page.waitForURL(/\/trips\/[0-9a-f-]{36}$/);

  await expect(page.getByRole("heading", { name: "Perkiraan risiko" })).toBeVisible();
  await expect(page.getByText(/^Risiko (rendah|sedang|tinggi)$/)).toBeVisible();
  await expect(page.getByText(/Skor \d+\/100/)).toBeVisible();
});
