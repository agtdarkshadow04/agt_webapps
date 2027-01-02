/** What the update test stores in the last release (`core/testing/upgrade.mjs`): the member's role, and the app's own data. */
export default {
  member: { role: 'Manager' },
  async seed({ image, send }) {
    let { log } = await send('POST', '/api/member/logs', {
      title: 'The academy opens', body: 'The academy opened its doors to every Traveller of the Foundation.', startDate: '2026-06-20', endDate: '',
      significance: 'Low', eventType: 'Base', galaxy: 'Hyades', region: 'Oimudumu', system: '', planet: '', coordinates: '0245:007F:0BBA:040A',
      planetIndex: 3, reportingTraveller: 'Vega', mentionedTravellers: '', mentionedCivilizations: '', links: [],
      images: [{ url: image.url, caption: 'The academy', credit: '' }],
    });
    for (const step of ['submit', 'publish']) ({ log } = await send('POST', `/api/member/logs/${log.id}/${step}`, { version: log.version }));
  },
};
