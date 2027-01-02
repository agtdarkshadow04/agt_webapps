/** What the update test stores in the last release (`core/testing/upgrade.mjs`): the member's role, and the app's own data. */
export default {
  member: { role: 'Moderator' },
  async seed({ image, send }) {
    await send('POST', '/api/member/events', {
      name: 'Rally', type: 'Race', civilization: null, start: '2031-09-10T10:00:00.000Z', end: null, description: `Come along. ![A star map](${image.url})`,
      links: [], galaxy: 'Euclid', region: 'Oimudumu', system: 'Alba', planet: null, portalCode: '00FF07F0BBA4', coverImageId: null,
    });
  },
};
