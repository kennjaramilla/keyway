import { csvFileName, toCsv } from "./csv";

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
