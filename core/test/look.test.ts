import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

// Every app looks the same: the core holds the logo, the fonts and the shared styles, and an app only adds to them.

/** SHA-256 of the logo, the fonts and their licences, which are kept as their makers supplied them. */
const ASSETS: Record<string, string> = {
  'AgtOfficialLogo.webp': '8bed1e5481a7ca2fc47728d67cebaa7a0e86412499b886d5755ed99bc9456674',
  'NMSFuturaProBook_Kerned.ttf': '08ad168f7fe58780fcb11c9369c9762ab83f30356fe4192ed60050a216a9798b',
  'NMS-Glyphs-Mono-fixed2026.ttf': 'bd996c81bd0c4660adf10087335ab9fd1ce420c2036ed2346676c68e8ce387fc',
  'fonts/TwemojiCountryFlags.woff2': '9f04f14429bb6a9f415c7a4dd902a918d7e81a4f7526c415496fdb063954e3b8',
  'fonts/NMSFuturaProBook-OFL.txt': 'e77bd97ea16773878878adbf0ac357fe1b355bdf50ca2042580240e0e0eba68c',
  'fonts/TwemojiCountryFlags-LICENSE.md': 'f12e4dfd8d656f0134ae2d54ff9683a0fdb15dd9e7814352ff3cad80d1e28c3d',
};

const withoutComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const read = (file: string) => withoutComments(readFileSync(file, 'utf8'));
const classesIn = (css: string) => new Set([...css.matchAll(/\.(-?[a-z_][\w-]*)(?=[^{}]*\{)/gi)].map((match) => match[1]));

const base = read('ui/base.css');
const tokens = new Set([...base.matchAll(/^\s*(--[\w-]+)\s*:/gm)].map((match) => match[1]));
/** Names an app may use in its own selectors too. */
const general = new Set(['icon', 'is-open', 'button', 'button-primary', 'danger', 'field', 'field-help', 'error-note']);
/** The classes of the page, the frame, the dialogs, the actions, the messages, the chips, the reading page, the cards, the members, the images, the dashboard and the Markdown editor, without the general names. */
const frame = new Set([...classesIn(read('ui/page.css')), ...classesIn(read('ui/frame.css')), ...classesIn(read('ui/dialog.css')), ...classesIn(read('ui/actions.css')),
  ...classesIn(read('ui/messages.css')), ...classesIn(read('ui/article.css')), ...classesIn(read('ui/cards.css')), ...classesIn(read('ui/members.css')), ...classesIn(read('ui/images.css')), ...classesIn(read('ui/admin/admin.css')),
  ...classesIn(read('../libraries/markdown-editor/ui/editor.css'))]
  .filter((name) => !general.has(name)));

/** The folder of every app, and of the template, which new apps start from. */
const apps = ['../template', ...readdirSync('../apps').map((name) => path.join('../apps', name))].filter((app) => existsSync(path.join(app, 'src')));

const appStyles = apps.flatMap((app) => {
  const src = path.join(app, 'src');
  return readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.css')).map((name) => path.join(src, name));
});

describe('the shared look', () => {
  it('ships the logo, the fonts and their licences unchanged', () => {
    for (const [file, sha256] of Object.entries(ASSETS)) {
      assert.equal(createHash('sha256').update(readFileSync(path.join('public', file))).digest('hex'), sha256, file);
    }
    // NMS Alphabet's licence forbids hosting it as a web font.
    assert.equal(existsSync('public/nms-alphabet.ttf'), false);
  });

  it('is never redefined by an app: no token, no font, and nothing of the shared parts', () => {
    assert.ok(tokens.has('--agt-orange') && tokens.has('--footer-bg'), 'the tokens were read');
    assert.ok(frame.has('site-header') && frame.has('header-button') && frame.has('dialog-header'), 'the frame was read');
    assert.ok(appStyles.length > 0);
    for (const file of appStyles) {
      const css = read(file);
      assert.doesNotMatch(css, /@font-face/, `${file} declares a font`);
      if (path.basename(file) === 'brand.css') {
        assert.match(css.trim(), /^:root \{\s*(--agt-(orange|red-orange|red): #[0-9a-f]{6};\s*){3}\}$/, `${file} sets the three accents, and nothing else`);
        assert.match(readFileSync(path.join(path.dirname(file), '../deviations.json'), 'utf8'), /accent colours/, `${file} is a deviation to write down`);
        continue;
      }
      for (const [, name] of css.matchAll(/(--[\w-]+)\s*:/g)) assert.ok(!tokens.has(name), `${file} redefines ${name}`);
      for (const name of classesIn(css)) assert.ok(!frame.has(name), `${file} restyles .${name}, which is the core's`);
    }
  });

  it('styles its own parts: no class that a shared component uses is left to an app', () => {
    const own = new Set(appStyles.flatMap((file) => [...classesIn(readFileSync(file, 'utf8'))]));
    const folders = ['ui', ...readdirSync('../libraries').map((name) => path.join('../libraries', name, 'ui'))].filter((folder) => existsSync(folder));
    for (const folder of folders) {
      for (const name of readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.tsx'))) {
        const text = readFileSync(path.join(folder, name), 'utf8');
        for (const [, plain, computed] of text.matchAll(/className=(?:"([^"]*)"|\{[^}]*?[`']([^`']*)[`'])/g)) {
          for (const used of (plain ?? computed).split(/\s+/)) assert.ok(!own.has(used) || general.has(used), `${folder}/${name}: only an app styles .${used}`);
        }
      }
    }
  });

  it('comes first in every app', () => {
    for (const app of apps) {
      assert.match(readFileSync(path.join(app, 'src/styles.css'), 'utf8'),
        /^@import '@agt\/core\/ui\/styles\.css';\n/, app);
    }
  });

  it('is used for every dialog, menu, icon button, chip, title bar, rendered text, member account and image list: an app builds none of its own', () => {
    const files = apps.flatMap((app) => readdirSync(path.join(app, 'src'), { recursive: true, encoding: 'utf8' })
      .filter((name) => name.endsWith('.tsx')).map((name) => path.join(app, 'src', name)));
    assert.ok(files.length > 0);
    for (const file of files) {
      assert.doesNotMatch(readFileSync(file, 'utf8'), /aria-modal|useDialog|role="(alert)?dialog"|window\.(confirm|alert|prompt)\(/,
        `${file}: use Dialog or ConfirmDialog of @agt/core/ui/Dialog`);
      assert.doesNotMatch(readFileSync(file, 'utf8'), /role="menu(item)?"[\s>]|button-icon/,
        `${file}: use MenuButton, QuietButton or QuietLink of @agt/core/ui`);
      assert.doesNotMatch(readFileSync(file, 'utf8'), /className=[^>\n]*["'` ](chip(?!s)|notification|[\w-]+-(chip|pill))\b/,
        `${file}: use Chip or RemovableChip of @agt/core/ui/Chip, and usePageNotices for the page's messages`);
      assert.doesNotMatch(readFileSync(file, 'utf8'), /from '(react-markdown|remark-[\w-]+|rehype-[\w-]+)'|className="[^"]*\b(article-text|title-bar|contents-pane)\b/,
        `${file}: use Reader, TitleBar or Markdown of @agt/core/ui`);
      assert.doesNotMatch(readFileSync(file, 'utf8'), /'\/api\/(member\/(session|login|logout|password)|admin\/members)\b/,
        `${file}: members sign in, manage their account and are managed with the core's SignInPage, MemberAccount and Members tab`);
      assert.doesNotMatch(readFileSync(file, 'utf8'), /'\/api\/(member|admin)\/iam\b/,
        `${file}: AGT accounts sign in with the library @agt/agt-sign-in`);
      assert.doesNotMatch(readFileSync(file, 'utf8'), /execCommand|setRangeText|contentEditable|from '(@mdxeditor|lexical|@lexical|@tiptap|@codemirror|codemirror|prosemirror)/,
        `${file}: Markdown is written in the library @agt/markdown-editor`);
      assert.doesNotMatch(readFileSync(file, 'utf8'), /'\/api\/admin\/discord\b/,
        `${file}: the Discord tab is the library @agt/discord's`);
      assert.doesNotMatch(readFileSync(file, 'utf8'), /'\/api\/(member\/(uploads|images)|admin\/images)\b/,
        `${file}: images are uploaded and listed with the core's ImageDialog, MyImagesPage and Images tab`);
    }
  });

  it('is used for the whole Admin dashboard: an app adds only its own tabs', () => {
    for (const app of apps) {
      const admin = path.join(app, 'src/admin');
      assert.match(readFileSync(path.join(admin, 'main.tsx'), 'utf8'), /from '@agt\/core\/ui\/admin\/AdminApp'/, app);
      for (const name of readdirSync(admin, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.tsx'))) {
        const text = readFileSync(path.join(admin, name), 'utf8');
        assert.doesNotMatch(text, /role="tab(list|panel)?"|admin-(tabs?|badge|sign-in)\b|setting-row|log-table/,
          `${app}/${name}: the tabs, sign-in, settings, logs, backup and account are the core's`);
        assert.doesNotMatch(text, /'\/api\/(setup|admin\/(login|logout|session|password|settings|backup|restore|logs))\b/, `${app}/${name}: the core's dashboard calls it`);
      }
    }
  });
});
