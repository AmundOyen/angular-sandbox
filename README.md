# angular-sandbox

A sandbox for trying out Angular 22 and Angular Material (Material 3), with Google sign-in and Firestore, deployed to Firebase Hosting.

**Live site:** https://angular-sandbox-de45f.web.app/

Every page requires signing in with a Google account.

## Pages

| Route             | What it shows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`               | Home.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `/accordion`      | A `mat-accordion` with three panels of mock data. Drag a panel by its handle to reorder it; the order is saved in `localStorage`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `/image-mask`     | Upload an image and drag a rectangle to mark the visible area. Preview it as a **crop** (the area scaled to fill its container) or **clip in place** (`clip-path: inset(...)`), with aspect-ratio presets and copyable CSS. The image is kept in memory for the session only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `/kanban`         | A kanban board that starts with **To do**, **In progress** and **Done**. Add, rename (click the name), clear (remove all tasks) and delete columns, and drag them by their handle to reorder. Add tasks with a title and description, click one to edit it or move it to another column, and drag tasks within and between columns. Deletes and clears can be undone from the snackbar. The board is saved to your account in Firestore and syncs live across tabs and devices, with `localStorage` as a cache. It can also be exported to a JSON file. Importing a file, like syncing, merges it into the board: columns and tasks are matched by id, the one with the newer `updatedAt` wins (including its position), and deletions are recorded so they carry over. Deletions are forgotten after 90 days, so the list doesn't grow forever; a device that was offline for longer can bring back items deleted elsewhere in the meantime. |
| `/material-icons` | All Material Symbols as a searchable grid, filterable by category. Shows the picker both standalone and as an overlay below a form field, each with a single/multiple switch.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `/navigator`      | A drag-and-drop navigation rail (migrated from [dnd-nav](https://github.com/AmundOyen/dnd-nav)). Reorder items, drop one item on another to group them, drag between groups, rename groups with double-click or F2, and toggle between rail and drawer. The tree is saved in `localStorage`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

Feature pages are lazy-loaded from `src/app/pages/`.

The app's main navigation is a drag & drop navigator on the left, below the toolbar. A route appears in it when it has `data: { navIcon: '<icon>' }` in `src/app/app.routes.ts`, labelled by its `title`. You can reorder the pages, group them, rename groups and switch between the rail and the drawer. That layout is saved in `localStorage`. New pages are added at the end of a saved layout, and pages that were removed are dropped from it.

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

## Tech stack

- Angular 22: standalone components, signals, zoneless change detection
- Angular Material and CDK 22 with a Material 3 theme (`src/styles.scss`) and Material Symbols icons
- Light and dark mode: the toolbar switch overrides the system setting and is remembered in `localStorage` (`src/app/color-scheme.ts`)
- Firebase (the plain `firebase` SDK): Google sign-in with Firebase Auth, and Firestore for the kanban board. Both are loaded in their own chunks, outside the initial bundle.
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
- **Kanban board** (`src/app/pages/kanban/`): each user's board is one Firestore document, `users/{uid}/boards/kanban`, with the columns and the deletions. The store merges the document into the board when it changes, and saves the board shortly after each local change.
- **Security rules** (`firestore.rules`): users can read and write only their own board. The deploy workflow does not deploy the rules. After changing them, deploy them with the Firebase CLI:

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
