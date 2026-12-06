import { LiveAnnouncer } from '@angular/cdk/a11y';
import { TestBed } from '@angular/core/testing';
import { MAX_TOASTS, Toaster } from './toaster';

describe('Toaster', () => {
  let toaster: Toaster;
  let announce: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    announce = vi.fn().mockResolvedValue(undefined);
    TestBed.configureTestingModule({ providers: [{ provide: LiveAnnouncer, useValue: { announce } }] });
    toaster = TestBed.inject(Toaster);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  const stack = () => document.querySelector('crn-toast-stack');
  const shown = () => [...document.querySelectorAll('crn-toast-stack .toast')];
  const render = () => TestBed.tick();

  it('shows a toast in the iron look with its tone, and announces it', () => {
    toaster.success('Salvato');
    render();
    expect(shown()).toHaveLength(1);
    expect(shown()[0]!.classList).toContain('toast--success');
    expect(shown()[0]!.classList).toContain('cn-card');
    expect(shown()[0]!.textContent).toContain('Salvato');
    expect(announce).toHaveBeenCalledWith('Salvato', 'polite');

    toaster.error('Errore');
    expect(announce).toHaveBeenLastCalledWith('Errore', 'assertive');
  });

  it('closes by itself after its time, and waits while it is held', () => {
    toaster.info('Ciao');
    vi.advanceTimersByTime(3999);
    expect(toaster.toasts()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(toaster.toasts()).toHaveLength(0);

    toaster.info('Ancora');
    const { id } = toaster.toasts()[0]!;
    toaster.hold(id);
    vi.advanceTimersByTime(60_000);
    expect(toaster.toasts()).toHaveLength(1);
    toaster.release(id);
    vi.advanceTimersByTime(4000);
    expect(toaster.toasts()).toHaveLength(0);
  });

  it('keeps a toast without duration until it is closed, and removes the stack after the last one', () => {
    const ref = toaster.info('Nuova versione', { duration: null });
    render();
    vi.advanceTimersByTime(3_600_000);
    expect(toaster.toasts()).toHaveLength(1);

    ref.dismiss();
    render();
    expect(toaster.toasts()).toHaveLength(0);
    vi.advanceTimersByTime(250);
    expect(stack()).toBeNull();
  });

  it('runs the action once and closes', () => {
    const acted = vi.fn();
    const completed = vi.fn();
    toaster
      .info('File pronto', { action: 'Condividi' })
      .action.subscribe({ next: acted, complete: completed });
    render();
    const button = shown()[0]!.querySelector<HTMLButtonElement>('.toast__action')!;
    expect(button.textContent).toContain('Condividi');
    button.click();
    expect(acted).toHaveBeenCalledTimes(1);
    expect(completed).toHaveBeenCalled();
    expect(toaster.toasts()).toHaveLength(0);
  });

  it('closes from its close button', () => {
    toaster.warning('Attenzione');
    render();
    const close = shown()[0]!.querySelector<HTMLButtonElement>('.toast__close')!;
    expect(close.getAttribute('aria-label')).toBe('Chiudi');
    close.click();
    expect(toaster.toasts()).toHaveLength(0);
  });

  it('does not repeat the same text, and keeps at most a few toasts', () => {
    toaster.warning('Troppe richieste');
    vi.advanceTimersByTime(5000);
    toaster.warning('Troppe richieste');
    expect(toaster.toasts()).toHaveLength(1);
    vi.advanceTimersByTime(5000);
    expect(toaster.toasts()).toHaveLength(1);

    for (let i = 0; i < MAX_TOASTS + 2; i++) toaster.info(`Avviso ${i}`);
    expect(toaster.toasts().map((t) => t.message)).toEqual(['Avviso 2', 'Avviso 3', 'Avviso 4']);
  });
});
