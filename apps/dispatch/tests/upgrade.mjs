/** What the update test stores in the last release (`core/testing/upgrade.mjs`): the member's role, and the app's own data. */
export default {
  member: { role: 'Chief Editor', securityLevel: 3 },
  async seed({ image, send }) {
    const { items: [category] } = await send('GET', '/api/categories');
    await send('POST', '/api/member/articles', {
      title: 'Rally on Alba', summary: 'The rally starts soon.', body: `Come along. ![A star map](${image.url})`, releaseDate: '2026-12-01',
      location: '', categoryId: category.id, civilizationId: null, suggestedLevel: 0,
    });
  },
};
