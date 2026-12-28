import { expect, test } from "vitest";
import { currentAddress } from "../../web/src/old-addresses.ts";

test.each([
  ["/projeler", "/projects"],
  ["/sozlu/1bfcc554-1a88", "/viva/1bfcc554-1a88"],
  ["/analiz?ornek", "/analysis?sample"],
  ["/proje/ab12?dal=fix%2Fcart", "/project/ab12?branch=fix%2Fcart"],
  ["/proje/ab12?pr=53", "/project/ab12?pr=53"],
])("an address from before the change still works: %s", (old, now) => {
  expect(currentAddress(old)).toBe(now);
});

test.each(["/", "/projects", "/analysis?sample", "/constructor", "//evil.example/projeler"])(
  "leaves other addresses alone: %s",
  (address) => {
    expect(currentAddress(address)).toBe(address);
  },
);
