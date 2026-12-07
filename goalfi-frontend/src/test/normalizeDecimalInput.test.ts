import { describe, expect, it } from "vitest";
import { normalizeDecimalInput } from "@/lib/tokenAmount";

describe("normalizeDecimalInput", () => {
  it.each([
    ["1,5", "1.5"],
    ["1,25", "1.25"],
    ["1,", "1."],
    ["5,000", "5000"],
    ["1,234,567", "1234567"],
    ["1 000", "1000"],
    ["1.5", "1.5"],
    ["1.2.3", "1.23"],
    ["-5", "5"],
    ["1e3", "13"],
    ["abc", ""],
    ["", ""],
  ])("%j -> %j", (input, expected) => {
    expect(normalizeDecimalInput(input)).toBe(expected);
  });
});
