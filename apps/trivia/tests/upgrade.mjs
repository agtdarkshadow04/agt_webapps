/** What the update test stores in the last release (`core/testing/upgrade.mjs`): the member's role, and the app's own data. */
export default {
  member: { role: 'Moderator' },
  async seed({ image, send }) {
    const { category } = await send('POST', '/api/member/categories', {
      name: 'Lore', shortName: 'Lore', description: 'The story of the galaxy.', priority: 1, coverImageId: null, coverAlt: '',
    });
    await send('POST', '/api/member/questions', {
      categoryId: category.id, prompt: 'Which one is a star map?', type: 'choice', choices: [{ text: 'A', isCorrect: true }, { text: 'B', isCorrect: false }],
      isTrue: null, numeric: null, acceptedAnswers: [], items: [], pairs: [], explanation: 'B is a planet.', sourceUrl: '', imageId: image.id, imageAlt: 'A star map',
    });
  },
};
