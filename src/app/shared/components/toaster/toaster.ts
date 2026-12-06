import { LiveAnnouncer } from '@angular/cdk/a11y';
import { createGlobalPositionStrategy, createOverlayRef, OverlayRef } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import { DestroyRef, inject, Injectable, Injector, signal } from '@angular/core';
import { Observable, Subject } from 'rxjs';
import { ToastStack } from './toast-stack';

/** `success` green, `error` red, `warning` gold, `info` neutral iron. */
export type ToastTone = 'success' | 'error' | 'warning' | 'info';

export interface ToastOptions {
  /** Default `info`. */
  tone?: ToastTone;
  /** Text of a button (already translated): {@link ToastRef.action} emits when it is pressed. */
  action?: string;
  /**
   * Milliseconds on screen; `null` keeps it until it is closed or its action pressed. Default: 4 s
   * for success and info, 6 s for warnings and errors, 10 s with an action.
   */
  duration?: number | null;
}

/** A toast on screen. */
export interface Toast {
  readonly id: number;
  readonly message: string;
  readonly tone: ToastTone;
  readonly action: string | null;
}

/** Handle of a shown toast. */
export interface ToastRef {
  /** Emits once when the action button is pressed (the toast closes), completes when it closes. */
  readonly action: Observable<void>;
  /** Closes it now. */
  dismiss(): void;
}

interface Entry {
  toast: Toast;
  duration: number | null;
  timer: ReturnType<typeof setTimeout> | null;
  action: Subject<void>;
}

/** Toasts shown at the same time: a new one pushes the oldest out. */
export const MAX_TOASTS = 3;

const DEFAULT_DURATION: Record<ToastTone, number> = { success: 4000, info: 4000, warning: 6000, error: 6000 };
const ACTION_DURATION = 10_000;
/** Length of the fade-out of a toast (`toast-stack.scss`). */
const LEAVE_MS = 250;

/**
 * Short notices at the bottom of the screen, in the iron look of the site: "Saved", "Copied", "A new
 * version is ready — Update", "Too many requests, try again in 5 minutes". Every page and service
 * shows them through this service (never `MatSnackBar`).
 *
 * Up to {@link MAX_TOASTS} stack up; the same text with the same tone is not shown twice (the one on
 * screen starts its time again). A toast waits while the pointer or the focus is on it. Screen
 * readers hear the text (errors at once, the others politely). The stack lives in an overlay of its
 * own, created with the first toast and removed with the last, so it sits above the dialogs opened
 * before it and is not hidden from assistive technology by them.
 */
@Injectable({ providedIn: 'root' })
export class Toaster {
  private readonly injector = inject(Injector);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly entries = new Map<number, Entry>();
  private readonly shown = signal<readonly Toast[]>([]);
  private overlay: OverlayRef | null = null;
  private disposal: ReturnType<typeof setTimeout> | null = null;
  private nextId = 1;

  /** The toasts on screen, oldest first. */
  readonly toasts = this.shown.asReadonly();

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      for (const id of [...this.entries.keys()]) this.close(id);
      if (this.disposal) clearTimeout(this.disposal);
      this.overlay?.dispose();
    });
  }

  show(message: string, options: ToastOptions = {}): ToastRef {
    const tone = options.tone ?? 'info';
    const action = options.action ?? null;
    const duration =
      options.duration === undefined ? (action ? ACTION_DURATION : DEFAULT_DURATION[tone]) : options.duration;

    const same = [...this.entries.values()].find(
      (e) => e.toast.message === message && e.toast.tone === tone && e.toast.action === action,
    );
    if (same) {
      same.duration = duration;
      this.startTimer(same);
      return this.refOf(same);
    }

    const entry: Entry = {
      toast: { id: this.nextId++, message, tone, action },
      duration,
      timer: null,
      action: new Subject<void>(),
    };
    this.entries.set(entry.toast.id, entry);
    while (this.entries.size > MAX_TOASTS) this.close(this.entries.keys().next().value!);
    this.startTimer(entry);
    this.publish();
    void this.announcer.announce(message, tone === 'error' ? 'assertive' : 'polite');
    return this.refOf(entry);
  }

  success(message: string, options: Omit<ToastOptions, 'tone'> = {}): ToastRef {
    return this.show(message, { ...options, tone: 'success' });
  }

  error(message: string, options: Omit<ToastOptions, 'tone'> = {}): ToastRef {
    return this.show(message, { ...options, tone: 'error' });
  }

  warning(message: string, options: Omit<ToastOptions, 'tone'> = {}): ToastRef {
    return this.show(message, { ...options, tone: 'warning' });
  }

  info(message: string, options: Omit<ToastOptions, 'tone'> = {}): ToastRef {
    return this.show(message, { ...options, tone: 'info' });
  }

  /** The action button of a toast was pressed (by the stack). */
  act(id: number): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    entry.action.next();
    this.close(id);
  }

  /** Closes a toast (its close button, or its time is up). */
  close(id: number): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    if (entry.timer) clearTimeout(entry.timer);
    this.entries.delete(id);
    entry.action.complete();
    this.publish();
  }

  /** Stops the time of a toast while the pointer or the focus is on it. */
  hold(id: number): void {
    const entry = this.entries.get(id);
    if (entry?.timer) {
      clearTimeout(entry.timer);
      entry.timer = null;
    }
  }

  /** Starts the time of a toast again, from the beginning. */
  release(id: number): void {
    const entry = this.entries.get(id);
    if (entry) this.startTimer(entry);
  }

  private refOf(entry: Entry): ToastRef {
    return { action: entry.action.asObservable(), dismiss: () => this.close(entry.toast.id) };
  }

  private startTimer(entry: Entry): void {
    if (entry.timer) clearTimeout(entry.timer);
    entry.timer = entry.duration === null ? null : setTimeout(() => this.close(entry.toast.id), entry.duration);
  }

  private publish(): void {
    this.shown.set([...this.entries.values()].map((e) => e.toast));
    if (this.entries.size) {
      if (this.disposal) clearTimeout(this.disposal);
      this.disposal = null;
      if (this.overlay) return;
      this.overlay = createOverlayRef(this.injector, {
        positionStrategy: createGlobalPositionStrategy(this.injector).centerHorizontally().bottom('0'),
        panelClass: 'cn-toaster-pane',
      });
      this.overlay.attach(new ComponentPortal(ToastStack, null, this.injector));
    } else if (this.overlay && !this.disposal) {
      // After the last toast has faded out.
      this.disposal = setTimeout(() => {
        this.disposal = null;
        this.overlay?.dispose();
        this.overlay = null;
      }, LEAVE_MS);
    }
  }
}
