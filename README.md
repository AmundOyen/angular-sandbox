# angular-sandbox

A sandbox for trying out Angular 22 and Angular Material (Material 3), with Google sign-in and Firestore, deployed to Firebase Hosting.

**Live site:** https://angular-sandbox-de45f.web.app/

Every page requires signing in with a Google account.

## Pages

| Route             | What it shows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/`               | Home.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `/accordion`      | A `mat-accordion` with three panels of mock data. Drag a panel by its handle to reorder it; the order is saved in `localStorage`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `/browser`        | A basic web browser: an address bar with back, forward and reload buttons to its left, and the page in an `iframe` below. Type an address (`https://` is added if left out, `http://` for `localhost`) and press Enter; Escape puts the current address back. Reload loads the current entry's address again. The back and forward list is the page's own, and the frame is loaded with `location.replace`, so the browser tab's history is left alone. Links clicked inside the page are not added to the list, because a page from another site does not reveal its address. Many sites (such as Google or GitHub) refuse to be shown in a frame; the browser then shows an error in its place.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `/grid-lanes`     | A playground for the `gridLanes` masonry directive: lay out boxes, texts, cards and pictures in lanes, change every setting, and add, remove, shuffle and change items.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `/image-mask`     | Upload an image and mark the visible area with a rectangle, a circle or a free-form shape whose nodes are sharp, smooth or rounded, with aspect-ratio presets, snapping, and undo and redo. Preview it as a **crop** (the area scaled to fill its container) or **clip in place** (`clip-path: inset(...)`, `ellipse(...)` or `shape(...)`), and copy the CSS. Export the mask as JSON and import it again later. The image is kept in memory for the session only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `/kanban`         | Your kanban boards, listed by name. Create a board (you start with **My board**), and rename or delete one from its menu; deleting asks first. Each board opens at its own URL, `/kanban/<board id>`, so it can be bookmarked or opened directly, and the page title is the board's name. A board starts with **To do**, **In progress** and **Done**. Add, rename (click the name), clear (remove all tasks) and delete columns, and drag them by their handle to reorder. Add tasks with a title and description, click one to edit it or move it to another column, and drag tasks within and between columns. Deletes and clears can be undone from the snackbar. Boards and their names are saved to your account in Firestore and syncs live across tabs and devices, with `localStorage` as a cache. Each board can also be exported to a JSON file. Importing a file, like syncing, merges it into the open board: columns and tasks are matched by id, the one with the newer `updatedAt` wins (including its position), and deletions are recorded so they carry over. Deletions are forgotten after 90 days, so the list doesn't grow forever; a device that was offline for longer can bring back items deleted elsewhere in the meantime.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `/material-icons` | All Material Symbols as a searchable grid, filterable by category. Shows the picker both standalone and as an overlay below a form field, each with a single/multiple switch.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `/navigator`      | A drag-and-drop navigation rail (migrated from [dnd-nav](https://github.com/AmundOyen/dnd-nav)). Reorder items, drop one item on another to group them, drag between groups, rename groups with double-click or F2, and toggle between rail and drawer. The tree is saved in `localStorage`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `/shapes`         | Draw rectangles, circles and free-form shapes on an artboard of any size (800 × 600 px to start), edited like the image mask: aspect-ratio presets, orientation, and free-form nodes that are sharp, smooth or rounded. Moved and drawn shapes snap to the artboard's and each other's edges and centres, with a guide line (hold Alt to skip). Each shape has a fill, a stroke colour and a stroke width. With the **Images** switch on, add pictures as layers with the Image button or the I key, or drop image files on the artboard; an image can be masked with a rectangle, circle or free-form outline (double-click it to edit the mask), with a stroke around the mask. An image is moved and resized at its own aspect ratio by the box around what it shows, which stays on the artboard while the rest of the image can reach past the edges and is cut off there; snap that box to an edge to line the mask up with it. Drag an image past an edge to cut what shows of it there: its mask (or the whole image) loses the part off the artboard, so the cut lines up with the edge; a circle mask becomes a free-form one that keeps its curve. Arrow keys and resizing stop at the edges. Shift-click shapes or drag a box around them to select several, then move, restyle, duplicate, delete or restack them together. The layers panel lists the shapes top first: click, Shift-click or Ctrl-click layers to select them, double-click a layer or press F2 to rename it, drag a layer to restack it, or bring shapes forward or send them backward with the buttons or Ctrl+] and Ctrl+[ (with Shift, to the front or back). Every change can be undone. Preview the whole artboard or just the shapes, copy the SVG, download it as SVG or PNG, and export or import the drawing as JSON. The drawing is saved in `localStorage`, with a warning if its images make it too big to save. |

Feature pages are lazy-loaded from `src/app/pages/`.

The app's main navigation is a drag & drop navigator on the left, below the toolbar. A route appears in it when it has `data: { navIcon: '<icon>' }` in `src/app/app.routes.ts`, labelled by its `title`. You can reorder the pages, group them, rename groups and switch between the rail and the drawer. That layout is saved in `localStorage`. New pages are added at the end of a saved layout, and pages that were removed are dropped from it.

### Grid lanes (masonry)

The `gridLanes` directive lives in `src/app/grid-lanes/` and is exported from its `index.ts`. It lays out the children of any element as a masonry layout: in lanes, each child going where it ends up highest.

```html
<ul gridLanes gridLanesMinWidth="240" gridLanesGap="16">
  @for (photo of photos(); track photo.id) {
  <li><img [src]="photo.url" alt="" /></li>
  }
</ul>
```

- Inputs: `gridLanesCount` (a fixed number of lanes; leave it out for as many as fit), `gridLanesMinWidth` (the narrowest lane, px, default 200), `gridLanesGap` (px, default 16), `gridLanesRowGap` (px, defaults to the gap), `gridLanesTolerance` (px, default 16) and `gridLanesMode` (`auto`, `native` or `fallback`). A child spans lanes with `grid-column: span 2`.
- Where the browser supports CSS `display: grid-lanes` it is used. Elsewhere the directive positions the children itself (`grid-lanes-layout.ts`), and lays them out again when the host or a child is resized, when children come or go, or when a child's `style` or `class` changes how it shows or spans. Both give the same positions, right-to-left too, checked against Chrome's implementation. Call `relayout()` (`#lanes="gridLanes"`) for any other change.
- The tolerance is set as both `flow-tolerance` (Safari) and `fit-tolerance` (Chrome), as its name isn't settled yet.

### Drag & drop navigator

The reusable component lives in `src/app/dnd-navigator/` and is exported from its `index.ts`:

```html
<dnd-navigator
  aria-label="Main"
  [(items)]="items"
  [(expanded)]="expanded"
  [activeId]="activeId()"
  (itemSelect)="activeId.set($event.id)"
/>
```

| API            | Type                        | Description                                                                          |
| -------------- | --------------------------- | ------------------------------------------------------------------------------------ |
| `items`        | `model<readonly NavNode[]>` | The tree. Every change emits a new, immutable tree via `itemsChange`.                |
| `expanded`     | `model<boolean>`            | `true` shows the wide drawer, `false` the rail. Toggled by the built-in menu button. |
| `activeId`     | `input<string \| null>`     | Highlights the selected item.                                                        |
| `groupFactory` | `input<GroupFactory>`       | Creates a group when two items are combined (id and default label).                  |
| `itemSelect`   | `output<NavItem>`           | Emitted when an item is clicked (not after a drag).                                  |

Colours come from the Material 3 system tokens (`--mat-sys-*`). The widths can be changed with `--dnd-nav-width` (rail, default `88px`) and `--dnd-nav-drawer-width` (drawer, default `240px`). The tree operations (`moveNode`, `canDrop`, `normalize`, `renameGroup`) are pure functions in `nav-tree.ts`.

### Material icon picker

`src/app/material-icon-picker/` (exported from its `index.ts`) has an index of the Material Symbols and two components to pick from it.

`MATERIAL_ICONS` lists about 4,000 icons, each with a `name` (the ligature, e.g. `arrow_back`), `displayName` (`Arrow Back`), `category` (one of the 17 Google Fonts categories) and search `aliases` (`previous`, `return`, …). `filterIcons(icons, { query, categories })` searches display names and aliases and ranks the best matches first.

The index is generated by `npm run generate:icons` (`scripts/generate-material-icons.mjs`):

- **Names** come from `@material-symbols/metadata`.
- **Categories** come from `@iconify-json/material-symbols`.
- **Aliases** come from `scripts/material-icon-aliases.mjs`: synonyms for the words in icon names, plus hand-written aliases for common icons. Older ligature names that draw the same glyph (e.g. `push_pin` for `keep`) are added as aliases too.

To change the aliases, edit that file and run the script again.

```html
<!-- Standalone grid with search and category chips -->
<material-icon-list [multiple]="true" [(selected)]="names" />

<!-- Form field control; the grid opens in an overlay below the field -->
<mat-form-field>
  <mat-label>Icon</mat-label>
  <material-icon-input [formControl]="icon" />
</mat-form-field>
```

| API                       | Type                                     | Description                                                                      |
| ------------------------- | ---------------------------------------- | -------------------------------------------------------------------------------- |
| `multiple`                | `input<boolean>`                         | Allows more than one icon. Default `false`.                                      |
| `icons`                   | `input<readonly MaterialIcon[]>`         | Icons to choose from. Default `MATERIAL_ICONS`.                                  |
| `categories`              | `model<readonly MaterialIconCategory[]>` | Category filter. Empty shows all.                                                |
| `selected` (list only)    | `model<readonly string[]>`               | Selected names.                                                                  |
| `query` (list only)       | `model<string>`                          | Search text.                                                                     |
| `iconSelect` (list only)  | `output<MaterialIcon>`                   | Emitted when the user selects or deselects an icon.                              |
| `formControl` / `ngModel` | `string \| string[] \| null`             | Both components are form controls: a name, or an array of names with `multiple`. |

The grid uses CDK virtual scroll, so only the rows near the visible area are rendered. Set its height with `--material-icon-list-height`.

Keyboard support:

- **Grid and search field:** the arrow keys move, Home/End jump to the first or last icon, and Enter selects.
- **Input:** typing or ArrowDown opens the overlay. Escape closes it, and Backspace in an empty field removes the last chip.
- **Single mode:** picking an icon closes the overlay. With `multiple`, it stays open.

### Shape designer

`src/app/shape-designer/` (exported from its `index.ts`) has an editor and a viewer for drawings made of shapes, and functions to export them.

```html
<!-- Tools, artboard, layers and properties; [images] adds the Image button -->
<shape-designer
  [(drawing)]="drawing"
  [(history)]="history"
  [(selected)]="selected"
  [images]="true"
  (imageError)="showError($event)"
/>

<!-- Read-only; scales to its width -->
<shape-viewer [drawing]="drawing()" fit="content" label="Logo">
  <p>Shown while there are no shapes to fit to.</p>
</shape-viewer>
```

| API                | Type                           | Description                                                                                                                                                                            |
| ------------------ | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `drawing`          | `model<Drawing>`               | The artboard (`width` and `height` in pixels, `background` colour or `null`) and its `shapes`, bottom first. Every edit emits a new, immutable drawing.                                |
| `history`          | `model<DrawingHistory>`        | The undo and redo stacks, up to 100 steps. Bind it to keep the history when the designer is recreated.                                                                                 |
| `selected`         | `model<readonly string[]>`     | The ids of the selected shapes, the one selected last at the end. Fill and stroke changes apply to all of them.                                                                        |
| `snap`             | `model<boolean>`               | Whether moved and drawn shapes and free-form nodes snap to the artboard's and the other shapes' edges and centres. Default `true`.                                                     |
| `images`           | `input<boolean>`               | Whether images can be added as layers: the Image button, the I key and dropping files on the artboard. Images already in the drawing are shown and edited either way. Default `false`. |
| `imageError`       | `output<string>`               | A message for an image file that couldn't be read.                                                                                                                                     |
| `drawing` (viewer) | `input<Drawing>`               | The drawing to show.                                                                                                                                                                   |
| `fit` (viewer)     | `input<'canvas' \| 'content'>` | The whole artboard, or only the part the shapes cover. Default `'canvas'`.                                                                                                             |
| `label` (viewer)   | `input<string>`                | The accessible name. Default: "Drawing with N shapes".                                                                                                                                 |

For a page's own buttons, the designer has `setDrawing(drawing)` (replaces the drawing as one step that can be undone, e.g. after an import), `undo()`, `redo()`, `select(id)` (one shape, or `null` for none), `setSelection(ids)`, `selectAll()`, `rename(id, name)`, `addImage(source, at?)` (adds an `ImageSource`, a `data:` URL with its size, as a layer), `addImageFiles(files, at?)`, `pickImages()`, `setMask('rect' | 'circle' | 'free' | null)` and `editMask(editing)` for the selected image, `arrange('front' | 'forward' | 'backward' | 'back')`, `duplicate()`, `deleteSelected()` and `resize(width, height)`. Arranging, duplicating and deleting act on every selected shape.

Shape positions are in percent of the artboard, as a mask's are in percent of its image; stroke widths and corner radii are in pixels. An image layer has `kind: 'image'` and an `image` with its `src`, its size in pixels and its `mask` (or `null` to show all of it); its `rect` is where the whole image lies, and the mask is in percent of the image, so it moves and scales with it. What an image shows, its mask or all of it without one, stays on the artboard; the rest of it may reach past the edges, so its `rect` can go below 0 or above 100. A mask is edited on the part of the image that is on the artboard, and an image whose mask is removed moves onto the artboard, shrinking if it has to. `moveShapes(drawing, ids, dx, dy, { cut: true })`, which the canvas uses for drags, lets images go past the edges and cuts them with `cutImageAtArtboard`, leaving at least 1% on the artboard. Images are kept as `data:` URLs, so a drawing holds everything it shows: a PNG, JPEG, GIF or WebP file up to 1 MB is kept as it is, and anything bigger or of another type is scaled down to at most 2048 px and stored as WebP (PNG where the browser can't write WebP). Resizing the artboard keeps every shape's position and size in pixels, and it can't be made smaller than the shapes reach (for an image, what it shows). Turning a rectangle or circle into a free-form shape gives it the same outline, to edit node by node; turning a free-form shape into a rectangle or circle fills the box around it.

`drawingToSvg(drawing, fit)` writes a standalone SVG document. `drawingToJson` and `drawingFromJson` save and read a drawing (`"format": "shape-drawing"`, version 1); `drawingFromJson` checks every field and throws a `DrawingJsonError` that says which one is wrong; it only accepts images as PNG, JPEG, GIF or WebP `data:` URLs, so a file can't make the page fetch anything.

Keyboard shortcuts, while the focus is in the designer but not in a text field (Cmd works as Ctrl on a Mac):

| Keys                           | Action                                                                                            |
| ------------------------------ | ------------------------------------------------------------------------------------------------- |
| V, R, O, P                     | The Select, Rectangle, Circle and Free form tools                                                 |
| I                              | Add an image, with `images` on                                                                    |
| Shift-click, Ctrl-click        | Add a shape or layer to the selection, or take it out (Shift-click in the layers selects a range) |
| Ctrl+A                         | Select every shape                                                                                |
| Ctrl+] / Ctrl+[                | Bring forward / send backward                                                                     |
| Ctrl+Shift+] / Ctrl+Shift+[    | Bring to front / send to back                                                                     |
| Ctrl+D                         | Duplicate                                                                                         |
| Delete or Backspace            | Delete the selected shapes (or, in a free-form shape, the selected node)                          |
| Arrow keys                     | Move the selected shapes or node                                                                  |
| Alt while dragging             | Don't snap                                                                                        |
| F2 or double-click on a layer  | Rename it                                                                                         |
| Ctrl+Z; Ctrl+Shift+Z or Ctrl+Y | Undo; redo                                                                                        |
| Double-click an image          | Edit its mask                                                                                     |
| Escape                         | Stop editing an image's mask; then go back to the Select tool, with nothing selected              |

The editing comes from `src/app/shape-core/`, which the image mask uses too: the rectangle and free-form editors (`RectSelector` and `PathSelector`; without a `src` they lie over other content instead of an image, and a `RectSelector` that isn't `movable` leaves dragging it to the page), the node toolbar, the slider field, and the geometry of rectangles, ratios and free-form paths, including `clipPath`, which cuts a free-form shape to a rectangle and keeps its curves. Its `snap` module lines a point or a rectangle up with lines in percent (`snapPoint`, `snapRect`); the editors take extra lines to snap to in `snapLines`, which the shape designer fills with the other shapes' edges and centres.

## Tech stack

- Angular 22: standalone components, signals, zoneless change detection
- Angular Material and CDK 22 with a Material 3 theme (`src/styles.scss`) and Material Symbols icons
- Light and dark mode: the toolbar switch overrides the system setting and is remembered in `localStorage` (`src/app/color-scheme.ts`)
- Firebase (the plain `firebase` SDK): Google sign-in with Firebase Auth, and Firestore for the kanban boards. Both are loaded in their own chunks, outside the initial bundle.
- Vitest with jsdom for unit tests
- Prettier for formatting

## Getting started

Angular CLI 22 needs Node.js `^22.22.3`, `^24.15.0` or `>=26`. The repo pins Node 24 in `.nvmrc`:

```bash
nvm use
npm ci
npm start
```

Then open http://localhost:4200/.

## Scripts

| Command                    | Description                                                        |
| -------------------------- | ------------------------------------------------------------------ |
| `npm start`                | Dev server with live reload.                                       |
| `npm test`                 | Unit tests in watch mode. Add `-- --watch=false` for a single run. |
| `npm run build`            | Production build to `dist/angular-sandbox/browser`.                |
| `npm run generate:icons`   | Regenerate the Material icon index from the icon packages.         |
| `npx prettier --check src` | Check formatting.                                                  |

## Firebase

The app uses the Firebase project `angular-sandbox-de45f`. Its web config is in `src/app/firebase/firebase-app.ts`. Those values identify the project and are not secrets; access to data is controlled by the security rules.

- **Sign-in** (`src/app/auth/`): every page except `/sign-in` is behind `authGuard`. Users sign in with Google in a popup. Signing out reloads the app, so nothing of one user's data stays in memory for the next. In the Firebase console, **Authentication → Sign-in method → Google** must be enabled, and every domain the app runs on must be listed under **Authentication → Settings → Authorized domains** (`localhost` and the project's `web.app` and `firebaseapp.com` domains are there by default).
- **Kanban boards** (`src/app/pages/kanban/`): each board is one Firestore document, `users/{uid}/boards/{boardId}`, with the columns and the deletions. The list of boards, with their names and the deleted boards, is `users/{uid}/boardLists/kanban`. Both are kept in sync the same way (`synced-state.ts`): the document is merged into the local copy when it changes, and saved shortly after each local change. The board that existed before there could be several keeps its document, `boards/kanban`, and shows up as **My board**. Deleting a board records the deletion in the list and deletes the board's document.
- **Security rules** (`firestore.rules`): users can read and write only their own boards and list of boards. The deploy workflow does not deploy the rules. After changing them, deploy them with the Firebase CLI:

  ```bash
  npx firebase-tools deploy --only firestore:rules
  ```

  or paste the file into **Firestore Database → Rules** in the console.

## Deployment

Every push to `main` runs `.github/workflows/deploy-firebase.yml`, which:

1. installs dependencies with the Node version from `.nvmrc`,
2. runs the unit tests,
3. builds with `npm run build`,
4. deploys `dist/angular-sandbox/browser` to the live channel of Firebase Hosting (configured in `firebase.json`, which also rewrites every path to `index.html` so deep links work).

The workflow can also be started by hand from the Actions tab. It needs a repository secret named `FIREBASE_SERVICE_ACCOUNT_ANGULAR_SANDBOX_DE45F` that holds a service account key with permission to deploy to Hosting. `firebase init hosting:github` creates the account and the secret for you.
