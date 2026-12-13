/**
 * @vitest-environment happy-dom
 */
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { PullToRefresh } from "./PullToRefresh";
import { DEFAULT_PLACE } from "../lib/types";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function installTouch() {
  if (typeof Touch !== "undefined" && typeof TouchEvent !== "undefined") return;
  class FakeTouch {
    identifier: number;
    target: EventTarget;
    clientX: number;
    clientY: number;
    constructor(init: { identifier: number; target: EventTarget; clientX: number; clientY: number }) {
      this.identifier = init.identifier;
      this.target = init.target;
      this.clientX = init.clientX;
      this.clientY = init.clientY;
    }
  }
  class FakeTouchEvent extends Event {
    touches: FakeTouch[];
    changedTouches: FakeTouch[];
    constructor(type: string, init: { touches?: FakeTouch[]; changedTouches?: FakeTouch[]; bubbles?: boolean; cancelable?: boolean }) {
      super(type, { bubbles: init.bubbles, cancelable: init.cancelable });
      this.touches = init.touches ?? [];
      this.changedTouches = init.changedTouches ?? [];
    }
  }
  vi.stubGlobal("Touch", FakeTouch);
  vi.stubGlobal("TouchEvent", FakeTouchEvent);
}

function finger(type: string, x: number, y: number) {
  const touch = new Touch({ identifier: 1, target: document.body, clientX: x, clientY: y });
  window.dispatchEvent(
    new TouchEvent(type, {
      touches: type === "touchend" || type === "touchcancel" ? [] : [touch],
      changedTouches: [touch],
      bubbles: true,
      cancelable: true,
    }),
  );
}

describe("header and pull to refresh", () => {
  let host: HTMLDivElement;
  let root: Root;
  let scrollY = 0;

  beforeEach(() => {
    installTouch();
    scrollY = 0;
    Object.defineProperty(window, "scrollY", { configurable: true, get: () => scrollY });
    localStorage.clear();
    localStorage.setItem("dayline.placeMode", "pinned");
    localStorage.setItem("dayline.place", JSON.stringify({ ...DEFAULT_PLACE, name: "Bushnell" }));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 503 })),
    );
    if (typeof window.matchMedia !== "function") {
      window.matchMedia = (() => ({
        matches: false,
        media: "",
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {},
        dispatchEvent() {
          return false;
        },
        onchange: null,
      })) as typeof window.matchMedia;
    }
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    host.remove();
    vi.unstubAllGlobals();
    document.documentElement.classList.remove("standalone");
  });

  it("renders the top bar under a safe-area shield with every control inside the header", async () => {
    await act(async () => {
      root.render(createElement(App));
    });
    const header = host.querySelector("header.top");
    expect(header?.querySelector(".status-shield")).toBeTruthy();
    expect(header?.querySelector(".place")?.textContent).toContain("Bushnell");
    const labels = [...(header?.querySelectorAll("button") ?? [])].map((button) => button.getAttribute("aria-label") ?? button.textContent ?? "");
    expect(labels.some((label) => label.includes("Change location"))).toBe(true);
    expect(labels).toContain("Now");
    expect(labels.some((label) => label.startsWith("Text size"))).toBe(true);
    expect(labels).toContain("Add event");
    expect(labels).toContain("Refresh forecast and calendar");
    const refresh = header?.querySelector('[aria-label="Refresh forecast and calendar"]');
    expect(refresh?.tagName).toBe("BUTTON");
    expect(header?.contains(refresh ?? null)).toBe(true);
    expect(host.querySelector(".pull-cue")).toBeTruthy();
  });

  async function mountPull(sheetOpen = false) {
    let refreshes = 0;
    function Harness() {
      const [busy, setBusy] = useState(false);
      return createElement(PullToRefresh, {
        disabled: sheetOpen,
        busy,
        onRefresh: () => {
          refreshes += 1;
          setBusy(true);
        },
      });
    }
    await act(async () => {
      root.render(createElement(Harness));
    });
    return {
      refreshes: () => refreshes,
      cue: () => host.querySelector(".pull-cue")?.textContent ?? "",
    };
  }

  async function drag(dy: number) {
    await act(async () => {
      finger("touchstart", 40, 10);
      finger("touchmove", 40, 10 + dy);
    });
  }

  it("does not refresh when the pull stays under the threshold", async () => {
    const pull = await mountPull();
    await drag(40);
    expect(pull.cue()).toContain("Pull to refresh");
    await act(async () => {
      finger("touchend", 40, 50);
    });
    expect(pull.refreshes()).toBe(0);
    expect(pull.cue()).toBe("");
  });

  it("refreshes after a pull past the threshold and shows that it is working", async () => {
    const pull = await mountPull();
    await drag(80);
    expect(pull.cue()).toContain("Release to refresh");
    await act(async () => {
      finger("touchend", 40, 90);
    });
    expect(pull.refreshes()).toBe(1);
    expect(pull.cue()).toContain("Refreshing…");
  });

  it("does not refresh when the page is scrolled or a dialog is open", async () => {
    scrollY = 40;
    const scrolled = await mountPull();
    await drag(90);
    await act(async () => {
      finger("touchend", 40, 100);
    });
    expect(scrolled.refreshes()).toBe(0);
    expect(scrolled.cue()).toBe("");

    await act(async () => {
      root.unmount();
    });
    root = createRoot(host);
    scrollY = 0;
    const blocked = await mountPull(true);
    await drag(90);
    await act(async () => {
      finger("touchend", 40, 100);
    });
    expect(blocked.refreshes()).toBe(0);
    expect(blocked.cue()).toBe("");
  });
});
