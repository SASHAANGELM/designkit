const id = "[a-zA-Z0-9][a-zA-Z0-9_-]*";
const destinationPattern = {
  home: /^$/,
  project: new RegExp(`^${id}(?:/${id}(?:/${id}(?:@${id})?(?:/${id})?)?)?$`),
  page: new RegExp(`^${id}/${id}(?:/${id}(?:/${id})?)?$`),
  frame: new RegExp(`^${id}/${id}/${id}(?:@${id})?(?:/${id})?$`),
};

export function studioRoute(search: string) {
  if (search.length > 4096) return;
  const params = new URLSearchParams(search);
  const view = params.get("view");
  if (
    view !== "home" &&
    view !== "project" &&
    view !== "page" &&
    view !== "frame"
  )
    return;
  if (
    params.getAll("view").length !== 1 ||
    [...params.keys()].some((key) => key !== "view" && key !== "frame")
  )
    return;
  const selectors = params.getAll("frame");
  if (
    view === "home"
      ? selectors.length !== 0
      : view === "page"
        ? selectors.length === 0
        : selectors.length !== 1
  )
    return;
  if (!selectors.every((selector) => destinationPattern[view].test(selector)))
    return;
  return "?" + params.toString();
}
