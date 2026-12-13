import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");

describe("top bar chrome", () => {
  it("keeps the status bar translucent so the green can sit behind it", () => {
    expect(html).toContain("viewport-fit=cover");
    expect(html).toContain('name="theme-color" content="#14382b"');
    expect(html).toContain('name="apple-mobile-web-app-status-bar-style" content="black-translucent"');
  });

  it("paints a solid header below the safe area and keeps the tools from overflowing", () => {
    const top = css.slice(css.indexOf(".top {"), css.indexOf(".top button"));
    expect(top).toContain("position: fixed");
    expect(top).toContain("background-color: #14382b");
    expect(top).toContain("z-index: 12");
    expect(top).not.toContain("backdrop-filter");
    expect(top).toContain("env(safe-area-inset-left");
    expect(top).toContain("env(safe-area-inset-right");
    expect(css).toContain(".status-shield");
    expect(css).toContain("env(safe-area-inset-top, 0px)");
    expect(css).toContain("max(env(safe-area-inset-top, 0px), 3.4rem)");
    expect(css).toContain("html.standalone .status-shield");
    expect(css).toContain("touch-action: manipulation");
    const place = css.slice(css.indexOf(".place {"), css.indexOf(".tools {"));
    expect(place).toContain("min-width: 0");
    expect(place).toContain("overflow: hidden");
    expect(place).toContain("text-overflow: ellipsis");
    const tool = css.slice(css.indexOf(".tool {"), css.indexOf(".text-tool"));
    expect(tool).toContain("min-height: 2.5rem");
    expect(tool).toContain("min-width: 2.5rem");
    expect(tool).toContain("flex: 0 0 auto");
  });
});
