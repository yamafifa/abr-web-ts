import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EMPTY_CRITERIA } from "@/domain/rsdt/rsdt-repository";
import { SearchIndexError } from "@/domain/rsdt/rsdt-search-index";
import { fold } from "@/infrastructure/elasticsearch/fold";
import { buildFilters, ElasticsearchRsdtSearchIndex } from "./elasticsearch-rsdt-search-index";

describe("fold", () => {
  it("全角と半角、大文字と小文字をそろえる", () => expect(fold("３丁目ＡＢｃ")).toBe("3丁目abc"));
  it("カタカナをひらがなにして、濁点・半濁点を消す", () => expect(fold("パガあ")).toBe("はかあ"));
  it("小さい仮名を大きくする", () => expect(fold("ヶヵっ")).toBe("けかつ"));
  it("CJK 互換漢字はそのまま残す（MySQL は別の文字として扱う）", () => {
    const compat = String.fromCodePoint(0xfa10); // 塚（互換漢字）
    expect(fold(compat)).toBe(compat);
  });
});

describe("buildFilters", () => {
  it("空の条件は使わない", () => expect(buildFilters(EMPTY_CRITERIA)).toEqual([]));

  it("部分一致は wildcard（文字をそろえ、* ? \\ はただの文字にする）、完全一致は term", () => {
    expect(buildFilters({ ...EMPTY_CRITERIA, city: "ア*", blkNum: "１" })).toEqual([
      {
        bool: {
          should: [{ wildcard: { "fold.city": { value: "*あ\\**" } } }, { wildcard: { "fold.ward": { value: "*あ\\**" } } }],
          minimum_should_match: 1,
        },
      },
      { term: { "fold.blk_num": "1" } },
    ]);
  });
});

describe("ElasticsearchRsdtSearchIndex のエラー（偽のサーバーを使う）", () => {
  let close = () => {};
  afterEach(() => {
    close();
    vi.restoreAllMocks();
  });

  /** 偽のサーバーに検索を 1 回送り、投げられたエラーを返す */
  async function searchError(listener: RequestListener): Promise<unknown> {
    const server = createServer(listener);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    close = () => {
      server.closeAllConnections();
      server.close();
    };
    const index = new ElasticsearchRsdtSearchIndex(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    return index.page(EMPTY_CRITERIA, { size: 1 }).then(
      () => null,
      (e: unknown) => e,
    );
  }

  it.each([200, 500])("応答（%i）が途中で切れたら SearchIndexError", async (status) => {
    const e = await searchError((_, res) => {
      res.writeHead(status, { "Content-Length": "999" });
      res.write('{"hits"', () => res.destroy());
    });
    expect(e).toBeInstanceOf(SearchIndexError);
    expect((e as Error).message).toContain(`Elasticsearch の応答（${status}）を読めませんでした`);
  });

  it("応答の途中で時間切れになったら SearchIndexError", async () => {
    // 本番の 10 秒を待たないように、応答の頭が届いてから時間切れにする
    const timeout = new AbortController();
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeout.signal);
    const realFetch = globalThis.fetch;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (...args) => {
      const res = await realFetch(...args);
      timeout.abort(new DOMException("時間切れ（テスト）", "TimeoutError"));
      return res;
    });
    const e = await searchError((_, res) => {
      res.writeHead(200);
      res.write('{"hits"');
    });
    expect(e).toBeInstanceOf(SearchIndexError);
    expect((e as Error).message).toBe("Elasticsearch の応答（200）を読めませんでした: 時間切れ（テスト）");
  });

  it("応答が JSON でなければ SearchIndexError", async () => {
    const e = await searchError((_, res) => res.end("<html>"));
    expect(e).toBeInstanceOf(SearchIndexError);
    expect((e as Error).message).toContain("Elasticsearch の応答（200）を読めませんでした");
  });

  it("404 と、本文のあるエラーの文は、それぞれの文のまま（包み直さない）", async () => {
    const notFound = await searchError((_, res) => res.writeHead(404).end("{}"));
    expect((notFound as Error).message).toBe(
      "Elasticsearch にインデックス rsdt がありません。abr-batch で npm run es:index を実行してください",
    );
    close();
    const failed = await searchError((_, res) => res.writeHead(500).end("だめ"));
    expect((failed as Error).message).toBe("Elasticsearch が 500 を返しました: だめ");
  });
});
