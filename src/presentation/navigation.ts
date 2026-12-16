/** パスを URL として読むための仮の基準。結果にはパスとクエリしか使わない */
const BASE = "http://localhost";

/**
 * 戻り先は、このサイトの中のパスだけを許す（外のサイトへ飛ばされないように）。許すときは、元の文字列のまま返す
 * ブラウザは「\」を「/」と読み、タブと改行を読み飛ばし、「/./」「/x/../」を縮めるので、// で始まるかを見るだけでは足りない
 */
export function safeBack(back: unknown): string {
  if (typeof back !== "string" || /[\t\r\n]/.test(back) || !/^\/(?![\\/])/.test(back)) return "/";
  // 例：「/.//evil.example」のパスは「//evil.example」になり、redirect に渡すと外のサイトへ飛ぶ
  return new URL(back, BASE).pathname.startsWith("//") ? "/" : back;
}

export type Done = "updated" | "deleted";

/**
 * 更新・削除のあとに戻る URL。お知らせを出すために ?done= を付ける
 * n はお知らせを出し直すための目印（続けて同じ操作をしても出るように、Flash の key に使う）
 */
export function backWithDone(back: string, done: Done, now: number = Date.now()): string {
  const url = new URL(safeBack(back), BASE);
  url.searchParams.set("done", done);
  url.searchParams.set("n", String(now));
  return `${url.pathname}${url.search}`;
}
