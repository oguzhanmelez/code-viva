import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { asksAboutListing, findListings } from "../../src/agent/listing.ts";
import { wholeFiles } from "../../src/core/change.ts";

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "code-viva-listing-"));
});
afterEach(() => rm(root, { recursive: true, force: true }));

const find = async (file: string, source: string) => {
  await writeFile(join(root, file), source);
  return findListings(root, await wholeFiles(root, [file]));
};

test.each([
  ["a.ts", "db.post.findMany({\n  where,\n  take: 10,\n});", 3, true],
  ["a.ts", "const all = await db.post.findMany({ where });", 1, false],
  ["a.ts", "db.select()\n  .from(posts)\n  .limit(20);", 3, true],
  ["a.js", "Post.find({ draft: false })\n  .skip(from)\n  .limit(20);", 2, true],
  ["a.py", "rows = Post.objects.filter(draft=False)", 1, false],
  ["a.py", 'cur.execute("SELECT * FROM posts LIMIT %s", (n,))', 1, true],
  ["A.java", "return posts.findAll(PageRequest.of(page, 20));", 1, true],
  ["A.cs", "var posts = await db.Posts.ToListAsync();", 1, false],
])("finds how %s fetches a list: %s", async (file, source, line, paged) => {
  expect(await find(file, source)).toMatchObject([{ line, paged }]);
});

test.each([
  ["one record", "db.select().from(posts).where(eq(posts.id, id)).limit(1);"],
  ["an array", "const limit = 3;\nitems.find(({ id }) => id === limit);"],
  ["a comment", "// db.post.findMany({ take: 10 })"],
  ["another limit", "const upload = { limit: 10 };"],
])("stays silent for %s", async (_name, source) => {
  expect(await find("a.ts", source)).toEqual([]);
});

test("only looks at queries the change touches", async () => {
  await writeFile(join(root, "a.ts"), "db.post.findMany({\n  take: 10,\n});\nconst a = 1;\n");
  const changedLine = (line: number) => ({
    diff: "",
    files: [{ path: "a.ts", ranges: [{ start: line, end: line }] }],
  });
  expect(await findListings(root, changedLine(4))).toEqual([]);
  expect(await findListings(root, changedLine(2))).toMatchObject([{ line: 2, paged: true }]);
});

test("a question about who sees the list does not count", () => {
  const listings = [
    { file: "a.ts", line: 3, text: "skip,", proof: ["skip,", "take: 10,"], paged: true },
  ];
  const evidence = [{ file: "a.ts", text: "  take: 10,\n" }];
  const ask = (question: string, quotes = evidence) =>
    asksAboutListing(listings, { aspect: "choice", question, evidence: quotes });
  expect(ask("Do we fetch the records page by page, or all at once?")).toBe(true);
  expect(ask("Does everybody see all records, or only their own?")).toBe(false);
  const paging = "Kayıtlar sayfa sayfa mı geliyor, yoksa hepsi birden mi?";
  expect(ask(paging)).toBe(true);
  expect(ask("Listede herkes aynı kayıtları mı görüyor, yoksa kişiye göre değişiyor mu?")).toBe(
    false,
  );
  expect(ask(paging, [{ file: "a.ts", text: "  where," }])).toBe(false);
});
