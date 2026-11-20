import { describe, expect, it } from "vitest";
import { equals, initialCalc, inputDigit, percent, pinCandidate, setOperator, type CalcState } from "@/lib/calculator";
import { isValidPin, passwordStrength, validateUsername } from "@/lib/validation";

const type = (s: CalcState, keys: string) => [...keys].reduce((acc, k) => inputDigit(acc, k), s);

describe("secret PIN rules", () => {
  it("accepts 4 to 8 digits only", () => {
    expect(isValidPin("1234")).toBe(true);
    expect(isValidPin("12345678")).toBe(true);
    expect(isValidPin("123")).toBe(false);
    expect(isValidPin("123456789")).toBe(false);
    expect(isValidPin("12a4")).toBe(false);
  });

  it("treats a bare 4–8 digit entry as a PIN attempt", () => {
    expect(pinCandidate(type(initialCalc, "4821"))).toBe("4821");
  });

  it("never treats a calculation as a PIN attempt", () => {
    const s = type(setOperator(type(initialCalc, "12"), "+"), "3456");
    expect(pinCandidate(s)).toBeNull();
    expect(pinCandidate(type(initialCalc, "123"))).toBeNull();
  });
});

describe("calculator still calculates", () => {
  it("adds and divides", () => {
    expect(equals(type(setOperator(type(initialCalc, "12"), "+"), "30")).display).toBe("42");
    expect(equals(type(setOperator(type(initialCalc, "9"), "÷"), "4")).display).toBe("2.25");
  });
  it("shows Error on divide by zero", () => {
    expect(equals(type(setOperator(type(initialCalc, "5"), "÷"), "0")).display).toBe("Error");
  });
  it("percent of a number", () => {
    expect(percent(type(initialCalc, "50")).display).toBe("0.5");
  });
});

describe("account rules", () => {
  it("usernames are 3–20 lowercase letters, numbers or underscores", () => {
    expect(validateUsername("shafaq")).toBeNull();
    expect(validateUsername("@Rahul_99")).toBeNull();
    expect(validateUsername("ab")).not.toBeNull();
    expect(validateUsername("has space")).not.toBeNull();
    expect(validateUsername("a".repeat(21))).not.toBeNull();
  });
  it("passwords need 8+ characters with letters and numbers", () => {
    expect(passwordStrength("abcdefgh").ok).toBe(false);
    expect(passwordStrength("abc123").ok).toBe(false);
    expect(passwordStrength("abcd1234").ok).toBe(true);
  });
});
