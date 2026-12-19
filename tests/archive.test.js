import { expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  copyFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";

it("indexes full published text and excludes private listings even in draft builds", () => {
  const cwd = mkdtempSync(join(tmpdir(), "blog-"));
  try {
    mkdirSync(join(cwd, "posts_src"));
    copyFileSync("index_template.html", join(cwd, "index_template.html"));
    for (const [slug, flags] of [
      ["listed", ""],
      ["secret", "unlisted: true"],
      ["unfinished", "draft: true"],
    ]) {
      writeFileSync(
        join(cwd, "posts_src", slug + ".md"),
        `---
title: ${slug}
date: 2025-01-01
${flags}
---
# ${slug}

Opening paragraph.

A **deep** match & "quotes".

<script>ignoreThis()</script>`,
      );
    }
    execFileSync(process.execPath, [resolve("build.js"), "--buildDrafts"], {
      cwd,
      env: { ...process.env, TZ: "America/Puerto_Rico" },
      stdio: "pipe",
    });
    const read = (file) => readFileSync(join(cwd, "dist", file), "utf8");
    for (const file of ["archive.html", "index.html", "sitemap.xml"]) {
      expect(read(file)).toContain("/2025/01/listed/");
      expect(read(file)).not.toMatch(/secret|unfinished/);
    }
    expect(read("archive.html")).toContain(
      "deep match &amp; &quot;quotes&quot;",
    );
    expect(read("archive.html")).not.toContain("ignoreThis");
    expect(read("2025/01/secret/index.html")).toContain("Opening paragraph.");
    expect(read("2025/01/unfinished/index.html")).toContain("DRAFT");
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
