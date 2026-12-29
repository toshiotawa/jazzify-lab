import {
  balloonCopy,
  balloonDemoCtaHref,
  balloonDemoHeadline,
  balloonDemoShowsStory,
} from '../copy';

describe('balloon demo result copy', () => {
  it('uses the balloon count headline and keeps encouragement at zero', () => {
    const ja = balloonCopy('ja');
    expect(balloonDemoHeadline(ja, 8)).toBe('🎈 風船を8個ふくらませました！');
    expect(balloonDemoShowsStory(8)).toBe(true);
    expect(balloonDemoShowsStory(0)).toBe(false);
    expect(ja.resultNone).toBe('まずは青をひとつ！');
    expect(ja.demoBody1).toBe('その一音から、いつかアドリブが始まる。');
    expect(ja.demoCta).toBe('ジャズに挑戦する');
    expect(ja.demoShare).toBe('Xでシェア');
    expect(ja.micHelpTitle).toBe('マイク入力がうまく認識されない方へ');
    expect(ja.inputTouch).toBe('画面タッチ');
    expect(balloonCopy('en').micHelp1).toContain('microphone');
  });

  it('sends LP embeds to signup and other visits to the landing page', () => {
    expect(balloonDemoCtaHref('signup', 'https://jazzify.jp', 'https://jazzify.jp/')).toBe('/signup');
    expect(balloonDemoCtaHref(null, 'https://jazzify.jp', 'https://fallback.example/')).toBe(
      'https://jazzify.jp/?utm_source=balloon_demo&utm_medium=web&utm_campaign=balloon_long_tone',
    );
  });
});
