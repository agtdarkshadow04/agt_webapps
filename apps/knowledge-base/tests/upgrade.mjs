/** What the update test stores in the last release (`core/testing/upgrade.mjs`): the member's role, and the app's own data. */
export default {
  member: { role: 'Moderator', securityLevel: 3 },
  async seed({ image, send }) {
    await send('POST', '/api/member/articles', {
      title: 'Portals', body: `How to open one. ![A star map](${image.url})`, securityLevel: 0, tagIds: [], thumbnailId: null,
    });
  },
};
