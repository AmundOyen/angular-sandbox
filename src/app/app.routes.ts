import { Routes } from '@angular/router';
import { authGuard, signedOutGuard } from './auth/auth';
import { Home } from './pages/home/home';

/**
 * Routes with `data.navIcon` appear in the app navigator, labelled by their `title`.
 * Add a page here and it shows up in the navigator, even for users with a saved layout.
 */
const pages: Routes = [
  { path: '', component: Home, title: 'Home', data: { navIcon: 'home' } },
  {
    path: 'accordion',
    loadComponent: () => import('./pages/accordion/accordion').then((m) => m.Accordion),
    title: 'Accordion',
    data: { navIcon: 'view_agenda' },
  },
  {
    path: 'browser',
    loadComponent: () => import('./pages/browser/browser').then((m) => m.Browser),
    title: 'Browser',
    data: { navIcon: 'public' },
  },
  {
    path: 'grid-lanes',
    loadComponent: () => import('./pages/grid-lanes/grid-lanes').then((m) => m.GridLanesPage),
    title: 'Grid lanes',
    data: { navIcon: 'dashboard' },
  },
  {
    path: 'image-mask',
    loadComponent: () => import('./pages/image-mask/image-mask').then((m) => m.ImageMask),
    title: 'Image mask',
    data: { navIcon: 'crop' },
  },
  {
    path: 'kanban',
    loadComponent: () => import('./pages/kanban/board-list-page').then((m) => m.KanbanBoardList),
    title: 'Kanban',
    data: { navIcon: 'view_kanban' },
  },
  {
    path: 'kanban/:boardId',
    loadComponent: () => import('./pages/kanban/board-page').then((m) => m.KanbanBoardPage),
    title: 'Kanban',
  },
  {
    path: 'material-icons',
    loadComponent: () =>
      import('./pages/material-icons/material-icons').then((m) => m.MaterialIcons),
    title: 'Material icons',
    data: { navIcon: 'interests' },
  },
  {
    path: 'navigator',
    loadComponent: () => import('./pages/navigator/navigator').then((m) => m.Navigator),
    title: 'Navigator',
    data: { navIcon: 'drag_indicator' },
  },
  {
    path: 'shapes',
    loadComponent: () => import('./pages/shapes/shapes').then((m) => m.Shapes),
    title: 'Shapes',
    data: { navIcon: 'shapes' },
  },
];

/** Every page requires sign-in; the sign-in page is only for signed-out users. */
export const routes: Routes = [
  {
    path: 'sign-in',
    loadComponent: () => import('./pages/sign-in/sign-in').then((m) => m.SignIn),
    title: 'Sign in',
    canActivate: [signedOutGuard],
  },
  ...pages.map((page) => ({ ...page, canActivate: [authGuard] })),
  { path: '**', redirectTo: '' },
];
