import { describe, expect, it } from "vitest";

import type { TripMember } from "../../src/lib/api/types";
import { ratingTargets } from "../../src/lib/ratings";

function member(user_id: string, role: "driver" | "passenger", name = user_id): TripMember {
  return { user_id, name, profile_photo: null, role, trip_member_id: `${user_id}-m`, status: "active" };
}

const DRIVER = member("d1", "driver", "Deddy");
const P1 = member("p1", "passenger", "Penny");
const P2 = member("p2", "passenger", "Popy");
const ALL = [DRIVER, P1, P2];

describe("ratingTargets", () => {
  it("driver menilai seluruh penumpang, tanpa dirinya", () => {
    expect(ratingTargets(ALL, "d1").map((m) => m.user_id)).toEqual(["p1", "p2"]);
  });

  it("penumpang hanya menilai driver", () => {
    expect(ratingTargets(ALL, "p1").map((m) => m.user_id)).toEqual(["d1"]);
  });

  it("tidak ada target bila hanya diri sendiri", () => {
    expect(ratingTargets([DRIVER], "d1")).toEqual([]);
  });
});
