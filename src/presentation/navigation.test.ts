import { describe, expect, it } from "vitest";
import { backWithDone, safeBack } from "./navigation";

/** ブラウザや new URL が、外のサイト（または // で始まるパス）と読む値 */
const OUTSIDE = [
  "//evil.example",
  "/\\evil.example",
  "/\t/evil.example",
  "/\n/evil.example",
  "/\r\\evil.example",
  "\t//evil.example",
  "/.//evil.example",
  "/x/..//evil.example",
  "/x/..\\\\evil.example",
  "/%2e//evil.example",
  "/x/%2e%2e//evil.example",
  "/x/%2E.//evil.example",
  "/..//evil.example",
  "//localhost/x",
  "/\\localhost/x",
  "//",
  "/\\",
];

describe("safeBack", () => {
  it.each([
    "/",
    "/?city=x&page=2",
    "/es?town=%E4%B8%8A%E5%8C%97%E6%B2%A2&per=30&after=131016_0001001_006_001_",
    "/?city=//x",
    "/?city=a\\b",
    "/?city=世田谷",
  ])("サイトの中のパスはそのまま（%j）", (back) => {
    expect(safeBack(back)).toBe(back);
  });

  it.each(OUTSIDE)("外のサイトと読まれる書き方は / にする（%j）", (back) => {
    expect(safeBack(back)).toBe("/");
  });

  it.each([["//evil.example"], ["https://evil.example"], ["javascript:alert(1)"], [""], [undefined], [["/"]]])(
    "外のサイトや、おかしな値は / にする（%s）",
    (back) => {
      expect(safeBack(back)).toBe("/");
    },
  );
});

describe("backWithDone", () => {
  it("今のクエリを残して done と n を付ける", () => {
    expect(backWithDone("/?city=x&page=2", "updated", 123)).toBe("/?city=x&page=2&done=updated&n=123");
  });

  it("外のサイトは / にしてから付ける", () => {
    expect(backWithDone("//evil.example", "deleted", 1)).toBe("/?done=deleted&n=1");
  });

  it.each(OUTSIDE)("外のサイトと読まれる書き方でも、外へは向かない（%j）", (back) => {
    expect(backWithDone(back, "deleted", 1)).toBe("/?done=deleted&n=1");
  });
});
