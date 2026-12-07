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
  // Frontend memanggil backend /geocode (bukan Nominatim langsung), jadi mock di level itu.
  // Koordinat dikembalikan di Jakarta, jauh dari trip seed di Yogyakarta.
  await page.route("**/geocode*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        lat: -6.2,
        lng: 106.8,
        label: "Lokasi tanpa trip",
        title: "Lokasi tanpa trip",
        subtitle: null,
        city: null,
      }),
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
  // Geocode dimock ke Malioboro agar hasil pencarian memuat trip seed E2E.
  await page.route("**/geocode*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        lat: -7.7925,
        lng: 110.3658,
        label: "Malioboro, Yogyakarta",
        title: "Malioboro",
        subtitle: "Kota Yogyakarta",
        city: "Kota Yogyakarta",
      }),
    });
  });

  await loginAsPassenger(page);
  await page.goto("/trips");
  await page.getByLabel("Tujuan").fill("Malioboro");
  await page.getByRole("button", { name: "Cari perjalanan" }).click();
  await page.getByRole("link", { name: "Lihat detail" }).first().click();
  await page.waitForURL(/\/trips\/[0-9a-f-]{36}$/);

  await expect(page.getByRole("heading", { name: "Perkiraan risiko" })).toBeVisible();
  await expect(page.getByText(/^Risiko (rendah|sedang|tinggi)$/)).toBeVisible();
  await expect(page.getByText(/Skor \d+\/100/)).toBeVisible();
});

test("TC-36 halaman fallback offline tampil saat koneksi terputus", async ({ page, context }) => {
  await page.goto("/login");

  // Tunggu service worker aktif, mengontrol halaman, dan menyimpan /offline di cache.
  await page.waitForFunction(async () => {
    if (!("serviceWorker" in navigator) || !navigator.serviceWorker.controller) {
      return false;
    }
    return Boolean(await caches.match("/offline"));
  });

  try {
    await context.setOffline(true);
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Kamu sedang offline" })).toBeVisible();
    await expect(
      page.getByText("Koneksi internet terputus. Periksa jaringanmu, lalu coba lagi."),
    ).toBeVisible();
  } finally {
    await context.setOffline(false);
  }
});
