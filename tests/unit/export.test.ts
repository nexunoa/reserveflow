import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { toCsv } from "../../src/lib/export/csv";
import { crc32, createZip } from "../../src/lib/export/zip";
import { senderAddress } from "../../src/lib/notifications/adapters";

describe("CSV", () => {
  it("BOM・CRLF・必要な値だけ囲む・数式にしない", () => {
    const csv = toCsv(["a", "b", "c"], [
      { a: "普通", b: 'カンマ,と"引用"', c: null },
      { a: "=SUM(A1)", b: -120, c: new Date("2026-12-22T00:00:00Z") },
    ]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv.slice(1).split("\r\n")).toEqual([
      "a,b,c",
      '普通,"カンマ,と""引用""",',
      "'=SUM(A1),-120,2026-12-22T00:00:00.000Z",
      "",
    ]);
  });
});

describe("ZIP", () => {
  it("CRC32 が標準の値と一致する", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("unzip で壊れていないと判定され、日本語のファイル名と中身が戻る", () => {
    const zip = createZip([{ name: "01_店舗.csv", data: "\uFEFFid,name\r\n1,美容室\r\n" }, { name: "readme.txt", data: "hello" }]);
    const dir = mkdtempSync(path.join(tmpdir(), "rf-zip-"));
    const file = path.join(dir, "out.zip");
    writeFileSync(file, zip);
    expect(execFileSync("unzip", ["-t", file]).toString()).toContain("No errors detected");
    expect(execFileSync("unzip", ["-p", file, "01_店舗.csv"]).toString()).toBe("\uFEFFid,name\r\n1,美容室\r\n");
  });
});

describe("差出人", () => {
  it("アドレスだけなら店舗名を表示名にする", () => {
    expect(senderAddress("noreply@example.com", "ヘアサロン \"A\"")).toBe('"ヘアサロン A" <noreply@example.com>');
    expect(senderAddress("Nexunoa <noreply@example.com>", "店")).toBe("Nexunoa <noreply@example.com>");
    expect(senderAddress("noreply@example.com", null)).toBe("noreply@example.com");
  });
});
