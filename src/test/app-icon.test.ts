import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APP_ICONS, iconFiles, secretNotification, type AppIconKey } from "@/lib/theme";

const expected: Record<AppIconKey, string> = {
  hush: "Hush",
  calculator: "Calculator",
  digital_clock: "Clock",
  classic_clock: "Clock",
};

describe("home-screen name follows the chosen app icon", () => {
  for (const key of Object.keys(expected) as AppIconKey[]) {
    it(`${key} installs as "${expected[key]}" with its own icon`, () => {
      const files = iconFiles(key);
      const manifest = JSON.parse(readFileSync(`public${files.manifest}`, "utf8"));
      expect(APP_ICONS[key].name).toBe(expected[key]);
      expect(manifest.name).toBe(expected[key]);
      expect(manifest.short_name).toBe(expected[key]);
      for (const icon of manifest.icons) {
        expect(icon.src).toContain(`/icons/${key}-`);
        expect(existsSync(`public${icon.src}`)).toBe(true);
      }
    });
  }
});

describe("phone notifications stay secret", () => {
  it("look like the disguise app and never include sender or message", () => {
    expect(secretNotification("calculator")).toMatchObject({ title: "Calculator", body: "New result saved" });
    expect(secretNotification("digital_clock")).toMatchObject({ title: "Clock", body: "Reminder" });
    expect(secretNotification("classic_clock")).toMatchObject({ title: "Clock", body: "Reminder" });
    expect(secretNotification("hush").title).toBe("Hush");
    expect(secretNotification("calculator").icon).toBe("/icons/calculator-192.png");
  });
  it("falls back to Hush for an unknown icon", () => {
    expect(secretNotification("nope").title).toBe("Hush");
    expect(secretNotification(undefined).title).toBe("Hush");
  });
});
