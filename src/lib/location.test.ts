import { describe, expect, it } from "vitest";
import { DEFAULT_PLACE } from "./types";
import {
  placeFromBigDataCloud,
  placeFromNominatim,
  readPlaceChoice,
  requestCoordinates,
} from "./location";

describe("readPlaceChoice", () => {
  it("follows the phone until a city is pinned", () => {
    expect(readPlaceChoice(null, null)).toEqual({ mode: "current", place: DEFAULT_PLACE });
    expect(readPlaceChoice("current", DEFAULT_PLACE).mode).toBe("current");
    const pinned = { ...DEFAULT_PLACE, id: "29.1800,-82.1400", name: "Ocala" };
    expect(readPlaceChoice(null, pinned)).toEqual({ mode: "pinned", place: pinned });
    expect(readPlaceChoice("pinned", pinned).mode).toBe("pinned");
  });
});

describe("reverse geocode names", () => {
  it("reads a city from BigDataCloud and falls back when the body is empty", () => {
    const named = placeFromBigDataCloud(28.5, -81.4, { city: "Kissimmee", principalSubdivision: "Florida", countryName: "United States" }, "America/New_York");
    expect(named?.name).toBe("Kissimmee");
    expect(named?.region).toBe("Florida");
    expect(placeFromBigDataCloud(1, 2, { locality: "" }, "America/New_York")).toBeNull();
  });

  it("reads a town from Nominatim", () => {
    const named = placeFromNominatim(
      28.9,
      -81.9,
      { address: { village: "The Villages", state: "Florida", country: "United States" } },
      "America/New_York",
    );
    expect(named?.name).toBe("The Villages");
  });
});

describe("requestCoordinates", () => {
  it("returns null when the phone has no geolocation", async () => {
    await expect(requestCoordinates(undefined)).resolves.toBeNull();
  });

  it("returns null when the phone refuses", async () => {
    const geo = {
      getCurrentPosition(_success: PositionCallback, error: PositionErrorCallback) {
        error({ code: 1, message: "denied", PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
      },
    } as Geolocation;
    await expect(requestCoordinates(geo)).resolves.toBeNull();
  });

  it("returns the coordinates the phone shares", async () => {
    const geo = {
      getCurrentPosition(success: PositionCallback) {
        success({
          coords: { latitude: 40.7, longitude: -74, accuracy: 1, altitude: null, altitudeAccuracy: null, heading: null, speed: null },
          timestamp: 0,
        } as GeolocationPosition);
      },
    } as Geolocation;
    await expect(requestCoordinates(geo)).resolves.toEqual({ latitude: 40.7, longitude: -74 });
  });
});
