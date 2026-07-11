import { parseCsv } from "../src/services/csvParser";

describe("CSV Parser", () => {
  it("should parse a standard CSV with comma delimiter", () => {
    const csv = `name,email,phone
John Doe,john@example.com,9876543210
Jane Smith,jane@example.com,9876543211`;
    const result = parseCsv(Buffer.from(csv));
    expect(result.totalRows).toBe(2);
    expect(result.headers).toEqual(["name", "email", "phone"]);
    expect(result.records[0]["name"]).toBe("John Doe");
  });

  it("should handle CSV with semicolon delimiter", () => {
    const csv = `name;email;phone\nJohn;john@test.com;123456789`;
    const result = parseCsv(Buffer.from(csv));
    expect(result.totalRows).toBe(1);
    expect(result.records[0]["email"]).toBe("john@test.com");
  });

  it("should handle CSV with BOM character", () => {
    const csv = `\uFEFFname,email\nTest,test@test.com`;
    const result = parseCsv(Buffer.from(csv));
    expect(result.headers[0]).toBe("name");
  });

  it("should handle quoted fields with commas", () => {
    const csv = `name,note\nJohn,"Busy, will call later"`;
    const result = parseCsv(Buffer.from(csv));
    expect(result.records[0]["note"]).toBe("Busy, will call later");
  });

  it("should throw error for empty CSV", () => {
    expect(() => parseCsv(Buffer.from(""))).toThrow();
  });
});
