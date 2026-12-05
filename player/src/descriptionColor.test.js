import { describe, expect, it } from "vitest";

import { colorMarker, renderSwatch } from "./descriptionColor";

describe("colorMarker", () => {
  it("reads the colour code and the name off a bullet", () => {
    expect(colorMarker("   - $COLOR:#FFBF00 Amber")).toEqual({
      hex: "#FFBF00",
      name: "Amber",
      text: "#FFBF00 Amber",
    });
  });

  it("takes a short code, a name of several words, or no name", () => {
    expect(colorMarker("- $COLOR:#fc0").hex).toBe("#FC0");
    expect(colorMarker("- $COLOR:#B5381F  dying  ember").name).toBe(
      "dying ember",
    );
    expect(colorMarker("$COLOR: #222232 ").name).toBe("");
  });

  it("gives no colour for something that is not a colour code", () => {
    expect(colorMarker("- $COLOR:Amber").hex).toBeNull();
    expect(colorMarker("- $COLOR:#FFBF0").hex).toBeNull();
    expect(colorMarker("- $COLOR:").hex).toBeNull();
    expect(colorMarker('- $COLOR:#FFF" onclick="x').hex).toBeNull();
  });

  it("returns null for any other line", () => {
    expect(colorMarker("   - $AC")).toBeNull();
    expect(colorMarker("   - $KIND:remix")).toBeNull();
    expect(colorMarker("1. $T:Amber of Waiting")).toBeNull();
    expect(colorMarker("a $COLOR:#FFBF00 mid-sentence")).toBeNull();
  });
});

describe("renderSwatch", () => {
  it("renders the colour as a custom property, the name as a tooltip", () => {
    expect(renderSwatch({ hex: "#FFBF00", name: "Amber" })).toBe(
      '<span class="description-song-swatch" style="--song-color: #FFBF00" title="Amber" aria-hidden="true"></span>',
    );
  });

  it("leaves the tooltip out without a name, and escapes one that needs it", () => {
    expect(renderSwatch({ hex: "#222232", name: "" })).not.toContain("title=");
    expect(renderSwatch({ hex: "#222232", name: 'Raven "black"' })).toContain(
      'title="Raven &quot;black&quot;"',
    );
  });
});
