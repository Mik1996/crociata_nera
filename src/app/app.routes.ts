import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import {
  adminGuard,
  authGuard,
  clanGuard,
  guestGuard,
} from './core/backend/auth.guards';

/**
 * Route `title`s are translation keys, resolved by `PageTitleStrategy`.
 *
 * Public pages: the welcome page (home), "Join us", settings, sign-in and sign-up. Every other page (including
 * the 404) lives under a group protected by `authGuard`: signed-out users are sent to the
 * welcome page, from which "Sign in" brings them back to the page they asked for.
 *
 * The clans' data (wars, CWL, raids, players, statistics, base arsenal) is further restricted by `clanGuard` to
 * administrators and members of Crociata Nera, Crociata Rossa or Crociata d'Oro with a verified
 * linked account; the other signed-in users only reach their profile. The backend enforces the
 * same rule on its data routes.
 */
export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'nav.welcome',
    data: { seo: 'seo.home' },
    loadComponent: () => import('./features/welcome/welcome-page').then((m) => m.WelcomePage),
  },
  {
    path: 'join',
    title: 'nav.join',
    data: { seo: 'seo.join' },
    loadComponent: () => import('./features/recruitment/join-page').then((m) => m.JoinPage),
  },
  {
    path: 'settings',
    title: 'nav.settings',
    loadComponent: () => import('./features/settings/settings-page').then((m) => m.SettingsPage),
  },
  {
    path: 'sign-in',
    title: 'nav.signIn',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/sign-in-page').then((m) => m.SignInPage),
  },
  {
    path: 'sign-up',
    title: 'nav.signUp',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/sign-up-page').then((m) => m.SignUpPage),
  },
  {
    path: 'forgot-password',
    title: 'nav.forgotPassword',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./features/auth/forgot-password-page').then((m) => m.ForgotPasswordPage),
  },
  {
    // Public: the link arrives by email, signed in or not.
    path: 'reset-password',
    title: 'nav.resetPassword',
    loadComponent: () =>
      import('./features/auth/reset-password-page').then((m) => m.ResetPasswordPage),
  },
  {
    path: 'verify-email',
    title: 'nav.verifyEmail',
    loadComponent: () => import('./features/auth/verify-email-page').then((m) => m.VerifyEmailPage),
  },
  {
    path: '',
    canActivateChild: [authGuard],
    children: [
      {
        path: '',
        canActivateChild: [clanGuard],
        children: [
          {
            path: 'dashboard',
            title: 'nav.dashboard',
            loadComponent: () =>
              import('./features/dashboard/dashboard-page').then((m) => m.DashboardPage),
          },
          {
            path: 'current-war',
            title: 'nav.currentWar',
            loadComponent: () =>
              import('./features/wars/current-war-page').then((m) => m.CurrentWarPage),
          },
          {
            path: 'cwl',
            title: 'nav.cwl',
            loadComponent: () => import('./features/cwl/cwl-page').then((m) => m.CwlPage),
          },
          {
            // Every member reads it; what each may do besides reading comes from the backend.
            path: 'cwl-selection',
            title: 'nav.cwlSelection',
            loadComponent: () =>
              import('./features/cwl-selection/cwl-selection-page').then((m) => m.CwlSelectionPage),
          },
          {
            path: 'raids',
            title: 'nav.raids',
            loadComponent: () => import('./features/raids/raids-page').then((m) => m.RaidsPage),
          },
          {
            path: 'wars',
            title: 'nav.history',
            loadComponent: () =>
              import('./features/wars/war-history-page').then((m) => m.WarHistoryPage),
          },
          {
            path: 'wars/:id',
            title: 'nav.warDetail',
            loadComponent: () =>
              import('./features/wars/war-detail-page').then((m) => m.WarDetailPage),
          },
          {
            path: 'players',
            title: 'nav.players',
            loadComponent: () =>
              import('./features/players/players-page').then((m) => m.PlayersPage),
          },
          {
            path: 'players/:tag',
            title: 'nav.player',
            loadComponent: () =>
              import('./features/players/player-detail-page').then((m) => m.PlayerDetailPage),
          },
          {
            path: 'bases',
            title: 'nav.bases',
            loadComponent: () => import('./features/bases/bases-page').then((m) => m.BasesPage),
          },
          {
            path: 'statistics',
            title: 'nav.statistics',
            loadComponent: () =>
              import('./features/statistics/statistics-page').then((m) => m.StatisticsPage),
          },
        ],
      },
      {
        path: 'profile',
        title: 'nav.profile',
        loadComponent: () => import('./features/profile/profile-page').then((m) => m.ProfilePage),
      },
      {
        path: 'admin',
        title: 'nav.admin',
        canActivate: [adminGuard],
        loadComponent: () => import('./features/admin/admin-page').then((m) => m.AdminPage),
      },
      {
        path: 'admin/publishing',
        title: 'nav.publishing',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./features/admin/publishing/publishing-page').then((m) => m.PublishingPage),
      },
      {
        path: 'admin/clans',
        title: 'nav.clans',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./features/admin/clans/clans-page').then((m) => m.ClansPage),
      },
      {
        path: 'admin/site',
        title: 'nav.site',
        canActivate: [adminGuard],
        loadComponent: () => import('./features/admin/site/site-page').then((m) => m.SitePage),
      },
      // Old addresses: base moderation and Telegram are tabs of the Publications page.
      {
        path: 'admin/bases',
        redirectTo: ({ queryParams }) =>
          inject(Router).createUrlTree(['/admin/publishing'], {
            queryParams: { status: queryParams['tab'] },
          }),
      },
      {
        path: 'admin/telegram',
        redirectTo: ({ queryParams }) =>
          inject(Router).createUrlTree(['/admin/publishing'], {
            queryParams: {
              tab: queryParams['tab'] === 'announcements' ? 'announcements' : 'channels',
            },
          }),
      },
      {
        path: 'admin/announcements',
        redirectTo: () =>
          inject(Router).createUrlTree(['/admin/publishing'], {
            queryParams: { tab: 'announcements' },
          }),
      },
      {
        path: '**',
        title: 'nav.notFound',
        loadComponent: () =>
          import('./features/not-found/not-found-page').then((m) => m.NotFoundPage),
      },
    ],
  },
];
