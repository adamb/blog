import { describe, it, expect } from "vitest";
import { searchPosts, tokenize, makeSnippet } from "../lib/search.js";

const posts = [
  {
    title: "The Puerto Rico Gas Station Credit Card Hack",
    excerpt: "Most gas stations in Puerto Rico don't have pay-at-the-pump.",
    text: "Now the routine is: put $100 on a rewards card, take whatever gas I need, and get the rest back in cash.",
    date: "2026-08-05",
    url: "/2026/08/puerto-rico-gas-station-credit-card-hack/",
  },
  {
    title: "Paris Travel Tips",
    excerpt: "Notes from wandering Paris.",
    text: "The metro is the fastest way around the city, and bakeries open early.",
    date: "2025-06-02",
    url: "/2025/06/paris-travel-tips/",
  },
  {
    title: "Building a Thread network for Home Assistant",
    excerpt: "A practical Thread mesh at the finca.",
    text: "Home Assistant needs a stable Thread border router and a few sleepy sensors.",
    date: "2026-07-24",
    url: "/2026/07/building-thread-network-home-assistant/",
  },
];

describe("full-text search ranking", () => {
  it("tokenizes queries and ignores punctuation", () => {
    expect(tokenize("Gas-station, Puerto Rico!")).toEqual(["gas", "station", "puerto", "rico"]);
    expect(tokenize("   ")).toEqual([]);
  });

  it("requires every query term to match somewhere in the post", () => {
    const hits = searchPosts(posts, "paris metro");
    expect(hits.map((p) => p.url)).toEqual(["/2025/06/paris-travel-tips/"]);
  });

  it("ranks title matches above body-only matches", () => {
    const hits = searchPosts(posts, "thread");
    expect(hits[0].url).toBe("/2026/07/building-thread-network-home-assistant/");
  });

  it("searches full post text, not only titles", () => {
    const hits = searchPosts(posts, "rewards card");
    expect(hits.map((p) => p.url)).toEqual(["/2026/08/puerto-rico-gas-station-credit-card-hack/"]);
  });

  it("returns no results for an empty query", () => {
    expect(searchPosts(posts, "")).toEqual([]);
  });

  it("builds a snippet around the first matching term", () => {
    const snippet = makeSnippet(posts[1].text, "bakeries");
    expect(snippet.toLowerCase()).toContain("bakeries");
  });
});
