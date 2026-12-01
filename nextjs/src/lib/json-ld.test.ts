import { describe, it, expect } from "vitest";
import { jsonLd } from "./json-ld";

describe("jsonLd", () => {
  it("is JSON that parses back to the same data", () => {
    const data = { "@type": "BreadcrumbList", name: "Gênesis", n: 3, list: [1, "a"] };
    expect(JSON.parse(jsonLd(data))).toEqual(data);
  });

  it("never lets a value close the script tag or open a comment", () => {
    const out = jsonLd({ name: "</script><script>alert(1)</script>", note: "<!--" });
    expect(out).not.toContain("<");
    expect(JSON.parse(out)).toEqual({ name: "</script><script>alert(1)</script>", note: "<!--" });
  });
});
