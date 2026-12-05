import { describe, expect, it } from "vitest";

import { readView } from "./previewView";

describe("readView", () => {
  it("keeps a known theme, whatever its case and spacing", () => {
    expect(readView({ theme: " Garnet " })).toEqual({ theme: "garnet" });
  });

  it("drops an unknown theme", () => {
    expect(readView({ theme: "sleve" })).toEqual({});
  });

  it("reads the flags from URL strings and from booleans", () => {
    expect(readView({ timeline: "1", dark: "0", mobile: true })).toEqual({
      timeline: true,
      dark: false,
      mobile: true,
    });
  });

  it("leaves out a flag that is neither true nor false", () => {
    expect(readView({ dark: "maybe", timeline: null })).toEqual({});
  });

  it("ignores everything else", () => {
    expect(
      readView({ theme: "<img src=x onerror=alert(1)>", content: "<b>x</b>" })
    ).toEqual({});
    expect(readView(null)).toEqual({});
    expect(readView("theme=neon")).toEqual({});
  });
});
