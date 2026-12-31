# `@agt/markdown-editor`

The one editor for Markdown text, the same in every app and for every member: `MarkdownEditor`, with its action bar and
More menu, the contents pane, the preview, undo, the phone layout, inserting images and buttons, and asking before unsaved
text is closed.

An app gives it the text, what saves and closes it, the images' size limit, and whether the action bar is pinned. Without
`onSave` there is no Save button, for a text that is only sent, and with `maxImageBytes: null` the writer can't insert images. `previewText`
is for a writer who gets the images from another address, as the Admin does. It imports `ui/editor.css` in its stylesheet, and adds the strings of `lib/translations.ts` to its own.

It is a plain text area; `lib/format.ts` has what each button does to the text. Everything about the content but its text
(title, category, submitting) stays in the app's own `TitleBar`. `core/test/look.test.ts` refuses another editor package,
or formatting code in an app.
