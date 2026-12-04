import { HttpTestingController } from '@angular/common/http/testing';
import { news, renderPublishingPage, status, th18 } from './publishing-testing';

describe('Publication pages', () => {
  let httpMock: HttpTestingController;

  async function render(...args: Parameters<typeof renderPublishingPage>) {
    const rendered = await renderPublishingPage(...args);
    httpMock = rendered.httpMock;
    return rendered;
  }

  afterEach(() => httpMock.verify());

  it('the base proposals page shows the proposals only, without Telegram warnings', async () => {
    const { el } = await render('bases', { ...status, configured: false, chats: [] });
    expect(el.querySelector('h1')!.textContent).toContain('Basi proposte');
    expect(el.querySelector('crn-base-moderation')).not.toBeNull();
    expect(el.querySelector('crn-base-posts')).toBeNull();
    expect(el.textContent).not.toContain('Telegram non è collegato');
  });

  it('the Telegram page shows the channels, the posts of the bases and the bot details', async () => {
    const { el } = await render('channels');
    expect(el.querySelector('crn-telegram-bot')).not.toBeNull();
    expect(el.querySelector('crn-base-posts')).not.toBeNull();
    expect(el.querySelector('details')!.textContent).toContain('@CrociataNeraBot');
    expect(el.querySelector('crn-base-moderation')).toBeNull();
  });

  it('the Telegram page says once, in plain words, that the bot is off', async () => {
    const { el } = await render('channels', { ...status, configured: false, chats: [] });
    expect(el.textContent).toContain('Telegram non è collegato');
    expect(el.querySelectorAll('crn-alert')).toHaveLength(1);
    // Nothing goes to Telegram: no posts to show.
    expect(el.querySelector('crn-base-posts')).toBeNull();
  });

  it('the announcements page tells where they go, with a link to change it', async () => {
    const { el } = await render('announcements');
    const channel = el.querySelector('crn-announcement-channel')!;
    expect(channel.textContent).toContain('Gli annunci escono in');
    expect(channel.querySelector('a')!.getAttribute('href')).toBe(`https://t.me/${news.username}`);
    expect(channel.querySelector('a.channel__manage')!.getAttribute('href')).toBe(
      '/admin/telegram',
    );
    expect(channel.querySelector('crn-select')).toBeNull();
    expect(el.querySelector('crn-telegram-announcements')).not.toBeNull();
  });

  it('the announcements page warns when no channel gets them', async () => {
    const { el } = await render('announcements', { ...status, chats: [th18] });
    expect(el.querySelector('crn-announcement-channel')!.textContent).toContain(
      'Nessun canale riceve gli annunci',
    );
  });

  it('the announcements page says once that they cannot be published without Telegram', async () => {
    const { el } = await render('announcements', { ...status, configured: false, chats: [] });
    const channel = el.querySelector('crn-announcement-channel')!;
    expect(channel.textContent).toContain('puoi controllare le bozze, ma non pubblicarle');
    expect(channel.textContent).not.toContain('Nessun canale riceve gli annunci');
  });
});
