# Frame relationships in Studio

**Status:** Implemented following UI review.

A Studio page can show how its frames connect. In Flow view, Login leads to Dashboard, which branches to Overview, Activity, Members, and Settings. Login and Login · SSO are separate frames placed next to each other as siblings. Their relationship appears as a dashed line, while navigation uses solid arrows.

## Page canvas

- Show **Flow** and **Grid** on pages with valid relationships. Open these pages in Flow by default and remember a Grid choice for that page while Studio stays open. Grid uses the existing automatic placement and authored `x`/`y` coordinates. Pages without relationships open in their existing layout.
- Show all declared relationships in Flow. When one frame is selected, emphasize its direct links and keep the rest visible. Keep a fitted overview when selection opens the inspector. During closer inspection, pan to reveal a selected frame at the current zoom when it fits. Use a small legend for navigation and sibling links. Keep lines behind artwork and outside the pointer and keyboard interaction layers.
- Add **Leads from**, **Leads to**, and **Siblings** to the single-frame page inspector when applicable. Selecting a row selects and reveals that frame using Studio’s existing canvas transition. The inspector works in both layouts. Its source action shows the declaration location when available and falls back to the workspace entry path. Source edits control the relationships.
- Reuse existing frame selection, keyboard navigation, pan, zoom, fitting, previews, and variant badges. Opening a frame still takes the user to its focused view and history. Frame relationships reference top-level frames, including separate alternatives with their own history and export selector.

## Source API

Add an optional `relationships` prop to `<Page>` and export its TypeScript input type. Each endpoint is a top-level frame ID from that page.

```tsx
<Page
  id="product"
  name="Product"
  relationships={[
    { kind: "flow", from: "login", to: "dashboard" },
    { kind: "flow", from: "dashboard", to: "overview" },
    { kind: "flow", from: "dashboard", to: "activity" },
    { kind: "flow", from: "dashboard", to: "members" },
    { kind: "flow", from: "dashboard", to: "settings" },
    { kind: "sibling", from: "login", to: "login-sso" },
  ]}
>
  {/* The corresponding Frame declarations. */}
</Page>
```

Flow edges are directed. Sibling edges are symmetric, and a chain of siblings keeps those frames adjacent as a group. The canvas draws the declared edges. Cycles between different frames are valid, such as Settings providing a way back to Dashboard.

Validate relationships during discovery after collecting the page’s frames, so declaration order and composition through imported components work. Report malformed entries, unknown IDs, self-links, duplicate directed edges, and repeated sibling pairs in either order. Include the page selector, offending endpoints, and source location when available. Keep Studio previews available and omit invalid edges from the graph. Expose valid relations in the page’s `list --json` result and use the existing failure reporting for `check` and export discovery. Frame selectors, presets, rendering, and output naming follow the current pipeline.

## Implementation slices

### 1. Discover and validate the declarations

Extend `PageProps` and `PageInfo`, carry the metadata through `catalog.tsx`, and validate references against the discovered frame IDs in `render.tsx`. Include the field in JSON reports only when the prop is present. Keep metadata out of the artwork render path. Add tests for legacy pages, imported frames, missing or renamed IDs, nested and variant endpoint rejection, reversed sibling duplicates, and cycles.

### 2. Calculate placements and connector paths

Add a pure layout function for Flow. Group siblings and rank each connected flow separately. Traverse from groups without incoming navigation first, then from any remaining groups in declaration order. Set aside edges that point back to an ancestor during traversal so a return link can leave the forward stages in separate columns. Place groups without incoming ranking edges in the first column and put each subsequent group one column past its furthest predecessor. Stack siblings and branches vertically within their columns. Use frame declaration order to break ties and actual frame dimensions to size gaps and avoid overlaps. Put disconnected flows in separate bands and place unlinked frames below them using the existing grid logic with automatic coordinates.

Flow derives all positions from relationships. Grid retains authored positions. Route arrows in the gaps between frames. For a branch into the same column, use a shared connector segment with a separate arrowhead at each destination. Reserve outside lanes for backward links, links within a column, and links that skip obstructed columns. Include the connector extents in page fit. Unit-test fan-out, convergence, cycles, siblings of different sizes, disconnected components, isolated frames, authored Grid coordinates, and deterministic output.

### 3. Wire the canvas and inspector

Reuse the existing canvas world transform for the connector SVG and existing artboard components for previews. Feed the active layout into selection bounds, directional navigation, and fitting. Apply the first fit immediately. Animate subsequent fitting and layout switches through the existing camera transition, with reduced-motion support and responsive drag and wheel gestures.

Frame pins follow the artboard. Page pins use canvas coordinates, so mark new Flow pins with an optional layout field and interpret records without that field as Grid pins. Opening a page pin from the sidebar switches to its layout before revealing it. If source edits remove Flow from a page, keep its Flow threads available for reattachment. Older Studio releases have a strict thread schema and will skip new Flow page-pin records. Test existing pin files, new Flow pins, and frame pin alignment across both layouts.

### 4. Verify and document

Add a small example and document authoring, Grid coordinates, and the difference between separate sibling frames and a frame’s revision history in `docs/SDK.md`. Add focused Chromium coverage for default Flow, Grid toggle, selection from the inspector, keyboard navigation, zoom and pan alignment, fit and reduced motion, hot reload, and variant history. Run `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test`. Run real CLI and Studio exports of the same fixture frame, verify dimensions and artwork parity, and inspect the generated images. Record commands, results, and deviations in `docs/DECISIONS.md`.

## UI review

In `my-designs`, open **DesignKit → Studio Relationships** and focus **Flow · Dashboard selected** or **Flow · Sibling selected**. To try the controls, run `npm run studio` and open `/render/designkit/studio-relationships/flow-overview` on the local origin printed by Studio. Review the readability of the four-way branch, the distinction between siblings and arrows, the Flow/Grid control, and the related-frame inspector. The first release covers links between frames on one Studio page. Cross-page links and interactive prototypes can be scoped separately.

To run the feature with the [Northstar example](../examples/basic/src/relationships.example.tsx), use `src/relationships.example.tsx` as the `entry` in a local copy of the basic example’s `designkit.config.ts`. Use the CLI from the built checkout to open Studio or export `northstar/product/dashboard`.
