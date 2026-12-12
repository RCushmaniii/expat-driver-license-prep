import { describe, it, expect } from "vitest";
import {
  TransferError,
  buildPayload,
  decodeInput,
  encodeCode,
  hasStudyProgress,
  parsePayload,
} from "../progress-transfer";

const entries = {
  expatdrive_progress: JSON.stringify({ srCards: { "jalisco-001": { ease: 2.5 } }, examHistory: [], vocabProgress: {}, lastStudyDate: null }),
  "expatdrive:question-outcomes": JSON.stringify({ "jalisco-002": { correct: false, at: 1 } }),
  "expatdrive:display-mode": JSON.stringify("translated"),
  "some-other-site": "x",
};

describe("progress transfer", () => {
  it("keeps only ExpatDrive keys", () => {
    const p = buildPayload(entries, new Date("2026-12-12T00:00:00Z"));
    expect(Object.keys(p.data).sort()).toEqual(["expatdrive:display-mode", "expatdrive:question-outcomes", "expatdrive_progress"]);
    expect(p.exportedAt).toBe("2026-12-12T00:00:00.000Z");
  });

  it("round-trips through a compressed transfer code", async () => {
    const p = buildPayload(entries);
    const code = await encodeCode(p);
    expect(code.startsWith("ED1.")).toBe(true);
    expect(code).toMatch(/^ED1\.[A-Za-z0-9_-]+$/);
    const back = await decodeInput(code);
    expect(back.data).toEqual(p.data);
  });

  it("tolerates whitespace and line breaks from messaging apps", async () => {
    const code = await encodeCode(buildPayload(entries));
    const mangled = `  ${code.slice(0, 20)}\n${code.slice(20)}  `;
    expect((await decodeInput(mangled)).data).toEqual(buildPayload(entries).data);
  });

  it("accepts the raw JSON of a backup file", async () => {
    const json = JSON.stringify(buildPayload(entries));
    expect(Object.keys((await decodeInput(json)).data)).toHaveLength(3);
  });

  it("rejects junk, truncated codes and foreign JSON with a readable message", async () => {
    await expect(decodeInput("hello")).rejects.toBeInstanceOf(TransferError);
    const code = await encodeCode(buildPayload(entries));
    await expect(decodeInput(code.slice(0, code.length - 10))).rejects.toBeInstanceOf(TransferError);
    expect(() => parsePayload(JSON.stringify({ app: "other", v: 1, data: {} }))).toThrow(TransferError);
    expect(() => parsePayload("[1,2]")).toThrow(TransferError);
  });

  it("drops non-ExpatDrive keys and corrupt values from an uploaded backup", () => {
    const p = parsePayload(
      JSON.stringify({ app: "expatdrive", v: 1, exportedAt: "", data: { expatdrive_progress: "{}", evil: "{}", "expatdrive:x": "not json" } }),
    );
    expect(Object.keys(p.data)).toEqual(["expatdrive_progress"]);
  });

  it("refuses a backup with no progress in it", () => {
    expect(() => parsePayload(JSON.stringify({ app: "expatdrive", v: 1, data: { other: "{}" } }))).toThrow(/doesn't contain/);
  });

  it("refuses a backup from a newer format version", () => {
    expect(() => parsePayload(JSON.stringify({ app: "expatdrive", v: 99, data: { expatdrive_progress: "{}" } }))).toThrow(/newer version/);
  });

  it("treats settings alone as nothing to back up", () => {
    expect(hasStudyProgress({ "expatdrive:display-mode": '"es"' })).toBe(false);
    expect(hasStudyProgress(entries)).toBe(true);
  });
});
