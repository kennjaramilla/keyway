import { csvFileName, downloadCsv, toCsv } from "./csv";

describe("toCsv", () => {
  it("writes a header and one CRLF line per row", () => {
    expect(
      toCsv(
        ["Urgency", "Overdue"],
        [
          ["High", 2],
          ["Low", 0],
        ],
      ),
    ).toBe("Urgency,Overdue\r\nHigh,2\r\nLow,0\r\n");
  });

  it("quotes cells with commas, quotes and line breaks", () => {
    expect(toCsv(["Name"], [["Linden, The"], ['Say "hi"'], ["two\nlines"]])).toBe(
      'Name\r\n"Linden, The"\r\n"Say ""hi"""\r\n"two\nlines"\r\n',
    );
  });

  it("stops text cells from running as spreadsheet formulas", () => {
    expect(toCsv(["Name"], [["=SUM(A1)"], ["@cmd"], ["+1"]])).toBe(
      "Name\r\n'=SUM(A1)\r\n'@cmd\r\n'+1\r\n",
    );
  });

  it("leaves negative numbers alone", () => {
    expect(toCsv(["Change"], [[-3]])).toBe("Change\r\n-3\r\n");
  });
});

describe("csvFileName", () => {
  it("slugs the title", () => {
    expect(csvFileName("Request volume, last 7 days")).toBe(
      "keyway-request-volume-last-7-days.csv",
    );
    expect(csvFileName("Avg time to resolve by building")).toBe(
      "keyway-avg-time-to-resolve-by-building.csv",
    );
  });

  it("falls back when nothing is left", () => {
    expect(csvFileName("—")).toBe("keyway-export.csv");
  });
});

describe("downloadCsv", () => {
  const createObjectURL = vi.fn<(blob: Blob) => string>(() => "blob:keyway/1");
  const revokeObjectURL = vi.fn<(url: string) => void>();
  const original = { createObjectURL: URL.createObjectURL, revokeObjectURL: URL.revokeObjectURL };

  beforeEach(() => {
    vi.useFakeTimers();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
  });
  afterEach(() => {
    vi.useRealTimers();
    Object.assign(URL, original);
  });

  it("clicks a hidden link to the file, then cleans up", async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      expect(this.download).toBe("keyway-test.csv");
      expect(this.href).toBe("blob:keyway/1");
      expect(this.isConnected).toBe(true);
    });

    downloadCsv("keyway-test.csv", "A,B\r\n1,2\r\n");

    expect(click).toHaveBeenCalledOnce();
    expect(document.querySelector("a[download]")).toBeNull();
    const blob = createObjectURL.mock.calls[0]![0];
    expect(blob.type).toBe("text/csv;charset=utf-8");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(bytes)).toBe("A,B\r\n1,2\r\n");
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:keyway/1");
  });
});
