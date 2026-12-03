import { describe, expect, it } from "vitest";

import type { Trip } from "../../src/lib/api/types";
import { buildTripChanges, toDateTimeLocal } from "../../src/lib/trips";
import { normalizePlate, vehicleLabel } from "../../src/lib/vehicles";

describe("normalizePlate", () => {
  it("menormalkan huruf kecil dan spasi seperti backend", () => {
    expect(normalizePlate("ab1234cd")).toBe("AB 1234 CD");
    expect(normalizePlate("  b  99   xy ")).toBe("B 99 XY");
    expect(normalizePlate("AB 1")).toBe("AB 1");
  });

  it("menolak format yang bukan pelat Indonesia", () => {
    expect(normalizePlate("bukan pelat!")).toBeNull();
    expect(normalizePlate("ABC 1234")).toBeNull();
    expect(normalizePlate("AB 12345")).toBeNull();
    expect(normalizePlate("")).toBeNull();
  });
});

describe("vehicleLabel", () => {
  it("menampilkan merek, model, pelat, dan kapasitas", () => {
    expect(vehicleLabel({ brand: "Toyota", model: "Avanza", plate_number: "AB 1 A", capacity: 4 })).toBe(
      "Toyota Avanza · AB 1 A · 4 kursi",
    );
  });
});

const trip: Trip = {
  trip_id: "trip-1",
  driver_id: "driver-1",
  vehicle_id: "vehicle-1",
  origin: { lat: -7.7713, lng: 110.3776 },
  destination: { lat: -7.7925, lng: 110.3658 },
  origin_label: null,
  origin_subtitle: null,
  destination_label: null,
  destination_subtitle: null,
  departure_time: "2030-01-01T00:30:00Z",
  available_seats: 3,
  status: "published",
  estimated_total_cost: 30000,
  cost_per_seat: 10000,
};

describe("buildTripChanges", () => {
  it("tidak mengirim apa pun bila nilai sama dengan trip", () => {
    expect(
      buildTripChanges(trip, {
        vehicle_id: "vehicle-1",
        origin: null,
        destination: { ...trip.destination },
        departure: toDateTimeLocal(trip.departure_time),
        available_seats: 3,
        cost_per_seat: 10000,
      }),
    ).toEqual({});
  });

  it("hanya mengirim field yang berubah", () => {
    const departure = "2030-01-02T09:15";
    expect(
      buildTripChanges(trip, {
        vehicle_id: "vehicle-2",
        destination: { lat: -7.752, lng: 110.4915 },
        departure,
        available_seats: 2,
        cost_per_seat: 10000,
      }),
    ).toEqual({
      vehicle_id: "vehicle-2",
      destination: { lat: -7.752, lng: 110.4915 },
      departure_time: new Date(departure).toISOString(),
      available_seats: 2,
    });
  });

  it("mengabaikan field yang tidak diisi (form saat ada penumpang)", () => {
    expect(buildTripChanges(trip, { available_seats: 0 })).toEqual({ available_seats: 0 });
  });

  it("mengirim label saat rute berubah", () => {
    expect(
      buildTripChanges(trip, {
        origin: { lat: -7.78, lng: 110.38 },
        origin_label: "Gerbang UGM, Sleman",
      }),
    ).toEqual({
      origin: { lat: -7.78, lng: 110.38 },
      origin_label: "Gerbang UGM, Sleman",
    });
  });

  it("mengirim subtitle saat label berubah", () => {
    expect(
      buildTripChanges(trip, {
        origin: { ...trip.origin },
        origin_label: "Pakuwon Mall Jogja",
        origin_subtitle: "Condongcatur, Depok, Sleman, DIY",
      }),
    ).toEqual({
      origin: { lat: -7.7713, lng: 110.3776 },
      origin_label: "Pakuwon Mall Jogja",
      origin_subtitle: "Condongcatur, Depok, Sleman, DIY",
    });
  });
});

describe("toDateTimeLocal", () => {
  it("bolak-balik dengan new Date() tanpa menggeser waktu", () => {
    const local = toDateTimeLocal(trip.departure_time);
    expect(local).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(new Date(local).toISOString()).toBe(new Date(trip.departure_time).toISOString());
  });
});
