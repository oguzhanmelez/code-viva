const PAGES: Record<string, string> = {
  projeler: "projects",
  proje: "project",
  sozlu: "viva",
  analiz: "analysis",
};
const PARAMETERS: Record<string, string> = { ornek: "sample", dal: "branch" };

/** Page addresses were Turkish at first. Links that were shared then still lead somewhere. */
export function currentAddress(address: string): string {
  const url = new URL(`http://page${address}`);
  const [, page = "", ...rest] = url.pathname.split("/");
  if (!Object.hasOwn(PAGES, page)) return address;
  const query = [...url.searchParams].map(([name, value]) => {
    const now = PARAMETERS[name] ?? name;
    return value ? `${now}=${encodeURIComponent(value)}` : now;
  });
  return `/${[PAGES[page], ...rest].join("/")}${query.length > 0 ? `?${query.join("&")}` : ""}`;
}
