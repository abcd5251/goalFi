import { describe, expect, it } from "vitest";
import { normalizeAddress, walletAddressMatches } from "@/lib/walletAddress";

const CHECKSUM = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
const LOWER = CHECKSUM.toLowerCase();
const UPPER_HEX = `0x${CHECKSUM.slice(2).toUpperCase()}`;
const OTHER = "0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359";

describe("normalizeAddress", () => {
  it("lowercases and maps nullish to null", () => {
    expect(normalizeAddress(CHECKSUM)).toBe(LOWER);
    expect(normalizeAddress(undefined)).toBeNull();
    expect(normalizeAddress(null)).toBeNull();
    expect(normalizeAddress("")).toBe("");
  });
});

describe("walletAddressMatches", () => {
  it("matches checksummed, lowercase and uppercase-hex forms of the same address", () => {
    expect(walletAddressMatches(CHECKSUM, LOWER)).toBe(true);
    expect(walletAddressMatches(LOWER, CHECKSUM)).toBe(true);
    expect(walletAddressMatches(UPPER_HEX, CHECKSUM)).toBe(true);
    expect(walletAddressMatches(CHECKSUM, CHECKSUM)).toBe(true);
  });

  it("does not match different addresses", () => {
    expect(walletAddressMatches(CHECKSUM, OTHER)).toBe(false);
    // Off by the last nibble only.
    expect(walletAddressMatches(LOWER, `${LOWER.slice(0, -1)}e`)).toBe(false);
  });

  it("is false when either side is missing or empty", () => {
    expect(walletAddressMatches(undefined, CHECKSUM)).toBe(false);
    expect(walletAddressMatches(CHECKSUM, null)).toBe(false);
    expect(walletAddressMatches(null, null)).toBe(false);
    expect(walletAddressMatches("", "")).toBe(false);
    expect(walletAddressMatches("", CHECKSUM)).toBe(false);
  });

  it("matches a truncated `0x5aae...beaed` display form by prefix and suffix, case-insensitively", () => {
    expect(walletAddressMatches("0x5AAE...BeAed", CHECKSUM)).toBe(true);
    expect(walletAddressMatches("0x5aae...beaed", LOWER)).toBe(true);
    expect(walletAddressMatches("0x5aae...0000", CHECKSUM)).toBe(false);
    expect(walletAddressMatches("0xffff...beaed", CHECKSUM)).toBe(false);
  });

  it("rejects a truncated form missing its prefix or suffix", () => {
    expect(walletAddressMatches("...beaed", CHECKSUM)).toBe(false);
    expect(walletAddressMatches("0x5aae...", CHECKSUM)).toBe(false);
    expect(walletAddressMatches("...", CHECKSUM)).toBe(false);
  });

  it("only treats the first argument as a possibly truncated form", () => {
    expect(walletAddressMatches(CHECKSUM, "0x5aae...beaed")).toBe(false);
  });
});
