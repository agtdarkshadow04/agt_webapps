/** What the update test stores in the last release (`core/testing/upgrade.mjs`): the member's role, and the app's own data. */
export default {
  member: { role: 'Editor' },
  async seed({ image, send }) {
    await send('POST', '/api/member/notes', { title: 'Star map', body: `North of the core. ![A star map](${image.url})` });
  },
};
